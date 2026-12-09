using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Threading;

namespace WinPilot
{
    public static class InputEngine
    {
        private static readonly int InputSize = Marshal.SizeOf(typeof(NativeWin32.INPUT));
        private static int _curveSign = 1;
        private static long _lastSmartMoveTicks;
        private static readonly object _heldLock = new object();
        private static readonly Dictionary<ushort, bool> _heldScanCodes = new Dictionary<ushort, bool>();
        private static readonly HashSet<ushort> _heldVks = new HashSet<ushort>();
        private static uint _heldMouseUpMask;

        private static void EnsureSafe(bool checkEsc)
        {
            string reason = NativeWin32.CheckFailSafe(checkEsc);
            if (reason != null)
                throw new InvalidOperationException("ABORTED_BY_FAILSAFE: " + reason);
        }

        public static void MoveSmooth(int targetX, int targetY, int durationMs)
        {
            EnsureSafe(false);
            NativeWin32.POINT start;
            if (!NativeWin32.GetCursorPos(out start))
            {
                NativeWin32.SetCursorPos(targetX, targetY);
                return;
            }
            double dx = targetX - start.X;
            double dy = targetY - start.Y;
            double dist = Math.Sqrt(dx * dx + dy * dy);
            if (dist < 4.0)
            {
                NativeWin32.SetCursorPos(targetX, targetY);
                return;
            }

            int dur = durationMs > 0 ? durationMs : (int)Math.Max(85.0, Math.Min(215.0, dist * 0.12 + 68.0));
            int sign = Interlocked.Exchange(ref _curveSign, -_curveSign);
            double perpX = -dy / dist;
            double perpY = dx / dist;
            double arc = Math.Max(4.0, Math.Min(34.0, dist * 0.065)) * sign;

            double p0x = start.X, p0y = start.Y;
            double p1x = p0x + dx * 0.28 + perpX * arc;
            double p1y = p0y + dy * 0.28 + perpY * arc;
            double p2x = p0x + dx * 0.72 + perpX * (arc * 0.42);
            double p2y = p0y + dy * 0.72 + perpY * (arc * 0.42);
            double p3x = targetX, p3y = targetY;

            NativeWin32.timeBeginPeriod(1);
            try
            {
                System.Diagnostics.Stopwatch sw = System.Diagnostics.Stopwatch.StartNew();
                int frame = 0;
                int lastPx = start.X;
                int lastPy = start.Y;
                while (true)
                {
                    double elapsed = sw.Elapsed.TotalMilliseconds;
                    double t = elapsed / dur;
                    if (t >= 1.0) break;

                    if ((frame & 7) == 0) EnsureSafe(false);
                    frame++;

                    // Flash & Hogan Minimum-Jerk Neuromotor Law: u(t) = 10t^3 - 15t^4 + 6t^5
                    // Produces organic bell-shaped velocity with zero acceleration snap at start/end.
                    double t2 = t * t;
                    double t3 = t2 * t;
                    double u = t3 * (10.0 + t * (-15.0 + 6.0 * t));
                    double inv = 1.0 - u;

                    double bx = inv * inv * inv * p0x
                              + 3.0 * inv * inv * u * p1x
                              + 3.0 * inv * u * u * p2x
                              + u * u * u * p3x;
                    double by = inv * inv * inv * p0y
                              + 3.0 * inv * inv * u * p1y
                              + 3.0 * inv * u * u * p2y
                              + u * u * u * p3y;

                    int nx = (int)Math.Round(bx);
                    int ny = (int)Math.Round(by);
                    if (nx != lastPx || ny != lastPy)
                    {
                        NativeWin32.SetCursorPos(nx, ny);
                        lastPx = nx;
                        lastPy = ny;
                    }
                    MicroSleep(4);
                }
                NativeWin32.SetCursorPos(targetX, targetY);
            }
            finally
            {
                NativeWin32.timeEndPeriod(1);
            }
        }

        public static void MoveCursor(int x, int y)
        {
            MoveCursor(x, y, "smart", 0);
        }

        public static void MoveCursor(int x, int y, string cursorMode, int durationMs)
        {
            EnsureSafe(false);
            if (string.Equals(cursorMode, "turbo", StringComparison.OrdinalIgnoreCase))
            {
                NativeWin32.SetCursorPos(x, y);
            }
            else if (string.Equals(cursorMode, "snappy", StringComparison.OrdinalIgnoreCase) || string.Equals(cursorMode, "fast", StringComparison.OrdinalIgnoreCase))
            {
                int fastDur = durationMs;
                if (fastDur <= 0)
                {
                    NativeWin32.POINT cur;
                    double dist = 200.0;
                    if (NativeWin32.GetCursorPos(out cur))
                    {
                        double ddx = x - cur.X;
                        double ddy = y - cur.Y;
                        dist = Math.Sqrt(ddx * ddx + ddy * ddy);
                    }
                    // Pro-esports 250Hz Minimum-Jerk flick (14-30ms): crisp, instantaneous, zero dead lag
                    fastDur = (int)Math.Max(14.0, Math.Min(30.0, dist * 0.015 + 14.0));
                }
                MoveSmooth(x, y, fastDur);
            }
            else if (string.Equals(cursorMode, "smart", StringComparison.OrdinalIgnoreCase))
            {
                long now = DateTime.UtcNow.Ticks;
                long prev = Interlocked.Exchange(ref _lastSmartMoveTicks, now);
                double gapMs = new TimeSpan(now - prev).TotalMilliseconds;
                int smartDur = durationMs;
                if (smartDur <= 0)
                {
                    NativeWin32.POINT cur;
                    double dist = 240.0;
                    if (NativeWin32.GetCursorPos(out cur))
                    {
                        double ddx = x - cur.X;
                        double ddy = y - cur.Y;
                        dist = Math.Sqrt(ddx * ddx + ddy * ddy);
                    }
                    // Ultra-responsive 250Hz Fitts'-law glide (18-60ms): smooth to human eyes, ~2.5x faster!
                    smartDur = gapMs > 1500.0
                        ? (int)Math.Max(28.0, Math.Min(60.0, dist * 0.030 + 24.0))
                        : (int)Math.Max(18.0, Math.Min(40.0, dist * 0.020 + 16.0));
                }
                MoveSmooth(x, y, smartDur);
            }
            else
            {
                Interlocked.Exchange(ref _lastSmartMoveTicks, DateTime.UtcNow.Ticks);
                MoveSmooth(x, y, durationMs);
            }
        }

        public static void Click(int x, int y, string button, int clicks)
        {
            Click(x, y, button, clicks, "smart", 0);
        }

        public static void Click(int x, int y, string button, int clicks, string cursorMode, int moveMs)
        {
            EnsureSafe(false);
            MoveCursor(x, y, cursorMode, moveMs);
            // Guarantee pixel-exact virtual-desktop positioning + real WM_MOUSEMOVE hover event on multi-monitor / high-DPI apps
            SendAbsoluteMouse(x, y, 0);
            bool isTurbo = string.Equals(cursorMode, "turbo", StringComparison.OrdinalIgnoreCase);
            if (!isTurbo && PcConfig.Current.HudEnabled)
            {
                ShowClickRippleIfEnabled(x, y, button);
            }

            uint downFlag = NativeWin32.MOUSEEVENTF_LEFTDOWN;
            uint upFlag = NativeWin32.MOUSEEVENTF_LEFTUP;
            string b = (button ?? "left").ToLowerInvariant();
            if (b == "right")
            {
                downFlag = NativeWin32.MOUSEEVENTF_RIGHTDOWN;
                upFlag = NativeWin32.MOUSEEVENTF_RIGHTUP;
            }
            else if (b == "middle")
            {
                downFlag = NativeWin32.MOUSEEVENTF_MIDDLEDOWN;
                upFlag = NativeWin32.MOUSEEVENTF_MIDDLEUP;
            }

            if (clicks < 1) clicks = 1;
            // Separate DOWN and UP with clean OS-scheduled 6-8ms contact (zero 100% CPU spin-wait!)
            NativeWin32.INPUT[] downArr = new NativeWin32.INPUT[1];
            downArr[0].type = NativeWin32.INPUT_MOUSE;
            downArr[0].u.mi.dwFlags = downFlag;
            NativeWin32.INPUT[] upArr = new NativeWin32.INPUT[1];
            upArr[0].type = NativeWin32.INPUT_MOUSE;
            upArr[0].u.mi.dwFlags = upFlag;

            NativeWin32.timeBeginPeriod(1);
            try
            {
                Thread.Sleep(isTurbo ? 1 : 2);
                for (int c = 0; c < clicks; c++)
                {
                    SendInputChecked(1, downArr, true);
                    Thread.Sleep(6);
                    SendInputChecked(1, upArr, true);
                    if (c + 1 < clicks) Thread.Sleep(30);
                }
            }
            finally
            {
                NativeWin32.timeEndPeriod(1);
            }
        }

        public static void ClickUiReliable(int x, int y)
        {
            EnsureSafe(true);
            NativeWin32.SetCursorPos(x, y);
            Thread.Sleep(32);
            NativeWin32.INPUT[] down = new NativeWin32.INPUT[1];
            down[0].type = NativeWin32.INPUT_MOUSE;
            down[0].u.mi.dwFlags = NativeWin32.MOUSEEVENTF_LEFTDOWN;
            SendInputChecked(1, down, true);
            Thread.Sleep(38);
            NativeWin32.INPUT[] up = new NativeWin32.INPUT[1];
            up[0].type = NativeWin32.INPUT_MOUSE;
            up[0].u.mi.dwFlags = NativeWin32.MOUSEEVENTF_LEFTUP;
            SendInputChecked(1, up, true);
            Thread.Sleep(28);
        }

        public static void ClickModalFast(int x, int y)
        {
            EnsureSafe(true);
            NativeWin32.SetCursorPos(x, y);
            Thread.Sleep(14);
            NativeWin32.INPUT[] down = new NativeWin32.INPUT[1];
            down[0].type = NativeWin32.INPUT_MOUSE;
            down[0].u.mi.dwFlags = NativeWin32.MOUSEEVENTF_LEFTDOWN;
            SendInputChecked(1, down, true);
            Thread.Sleep(18);
            NativeWin32.INPUT[] up = new NativeWin32.INPUT[1];
            up[0].type = NativeWin32.INPUT_MOUSE;
            up[0].u.mi.dwFlags = NativeWin32.MOUSEEVENTF_LEFTUP;
            SendInputChecked(1, up, true);
            Thread.Sleep(12);
        }

        public static void LookRelative(int totalDx, int totalDy, int durationMs)
        {
            EnsureSafe(false);
            if (totalDx == 0 && totalDy == 0) return;

            if (durationMs <= 8)
            {
                NativeWin32.INPUT[] single = new NativeWin32.INPUT[1];
                single[0].type = NativeWin32.INPUT_MOUSE;
                single[0].u.mi.dx = totalDx;
                single[0].u.mi.dy = totalDy;
                single[0].u.mi.dwFlags = NativeWin32.MOUSEEVENTF_MOVE;
                SendInputChecked(1, single, true);
                return;
            }

            int steps = Math.Max(2, Math.Min(120, durationMs / 8));
            int stepWait = Math.Max(1, durationMs / steps);
            double sentX = 0.0;
            double sentY = 0.0;

            NativeWin32.timeBeginPeriod(1);
            try
            {
                for (int i = 1; i <= steps; i++)
                {
                    if ((i & 3) == 0) EnsureSafe(true);
                    double t = (double)i / steps;
                    // Smooth ease-in-out curve so 3D camera rotation feels human and never snaps
                    double u = t * t * (3.0 - 2.0 * t);
                    double targetX = totalDx * u;
                    double targetY = totalDy * u;
                    int stepDx = (int)Math.Round(targetX - sentX);
                    int stepDy = (int)Math.Round(targetY - sentY);
                    sentX += stepDx;
                    sentY += stepDy;

                    if (stepDx != 0 || stepDy != 0)
                    {
                        NativeWin32.INPUT[] rel = new NativeWin32.INPUT[1];
                        rel[0].type = NativeWin32.INPUT_MOUSE;
                        rel[0].u.mi.dx = stepDx;
                        rel[0].u.mi.dy = stepDy;
                        rel[0].u.mi.dwFlags = NativeWin32.MOUSEEVENTF_MOVE;
                        SendInputChecked(1, rel, true);
                    }
                    if (i < steps) MicroSleep(stepWait);
                }
            }
            finally
            {
                NativeWin32.timeEndPeriod(1);
            }
        }

        public static void GameClick(string button, int holdMs, int repeat)
        {
            EnsureSafe(true);
            uint downFlag = NativeWin32.MOUSEEVENTF_LEFTDOWN;
            uint upFlag = NativeWin32.MOUSEEVENTF_LEFTUP;
            string b = (button ?? "left").ToLowerInvariant();
            if (b == "right" || b == "rmb" || b == "use")
            {
                downFlag = NativeWin32.MOUSEEVENTF_RIGHTDOWN;
                upFlag = NativeWin32.MOUSEEVENTF_RIGHTUP;
            }
            else if (b == "middle" || b == "mmb")
            {
                downFlag = NativeWin32.MOUSEEVENTF_MIDDLEDOWN;
                upFlag = NativeWin32.MOUSEEVENTF_MIDDLEUP;
            }

            if (repeat < 1) repeat = 1;
            int effHold = holdMs > 0 ? holdMs : 35;

            for (int r = 0; r < repeat; r++)
            {
                EnsureSafe(true);
                NativeWin32.INPUT[] downArr = new NativeWin32.INPUT[1];
                downArr[0].type = NativeWin32.INPUT_MOUSE;
                downArr[0].u.mi.dwFlags = downFlag;
                SendInputChecked(1, downArr, true);
                try
                {
                    int rem = effHold;
                    while (rem > 0)
                    {
                        int chunk = Math.Min(rem, 40);
                        Thread.Sleep(chunk);
                        rem -= chunk;
                        if (rem > 0) EnsureSafe(true);
                    }
                }
                finally
                {
                    NativeWin32.INPUT[] upArr = new NativeWin32.INPUT[1];
                    upArr[0].type = NativeWin32.INPUT_MOUSE;
                    upArr[0].u.mi.dwFlags = upFlag;
                    SendInputChecked(1, upArr, false);
                }
                if (r + 1 < repeat) Thread.Sleep(45);
            }
        }

        public static void HoldKeys(string[] keys, int durationMs)
        {
            EnsureSafe(true);
            if (keys == null || keys.Length == 0) return;
            if (durationMs < 20) durationMs = 20;
            if (durationMs > 30000) durationMs = 30000;

            List<ushort> scans = new List<ushort>(keys.Length);
            List<bool> extended = new List<bool>(keys.Length);
            List<ushort> vks = new List<ushort>(keys.Length);
            for (int i = 0; i < keys.Length; i++)
            {
                bool ext;
                ushort sc = ResolveHardwareScanCode(keys[i], out ext);
                ushort vk = ResolveVk(keys[i]);
                if (sc == 0 && vk == 0) throw new ArgumentException("Unknown key in hold: " + keys[i]);
                scans.Add(sc);
                extended.Add(ext);
                vks.Add(vk);
            }

            List<NativeWin32.INPUT> downInputs = new List<NativeWin32.INPUT>(scans.Count);
            for (int i = 0; i < scans.Count; i++)
            {
                downInputs.Add(BuildScanOrVkInput(vks[i], scans[i], extended[i], false));
            }
            SendInputChecked((uint)downInputs.Count, downInputs.ToArray(), true);

            try
            {
                System.Diagnostics.Stopwatch sw = System.Diagnostics.Stopwatch.StartNew();
                while (sw.ElapsedMilliseconds < durationMs)
                {
                    int left = durationMs - (int)sw.ElapsedMilliseconds;
                    if (left <= 0) break;
                    Thread.Sleep(Math.Min(35, left));
                    EnsureSafe(true);
                }
            }
            finally
            {
                List<NativeWin32.INPUT> upInputs = new List<NativeWin32.INPUT>(scans.Count);
                for (int i = scans.Count - 1; i >= 0; i--)
                {
                    upInputs.Add(BuildScanOrVkInput(vks[i], scans[i], extended[i], true));
                }
                SendInputChecked((uint)upInputs.Count, upInputs.ToArray(), false);
            }
        }

        public static void SetKeyState(string key, bool down)
        {
            if (down) EnsureSafe(true);
            bool ext;
            ushort sc = ResolveHardwareScanCode(key, out ext);
            ushort vk = ResolveVk(key);
            if (sc == 0 && vk == 0) throw new ArgumentException("Unknown key: " + key);

            NativeWin32.INPUT[] arr = new NativeWin32.INPUT[] { BuildScanOrVkInput(vk, sc, ext, !down) };
            SendInputChecked(1, arr, true);

            if (sc != 0)
            {
                ushort mapKey = (ushort)(sc | (ext ? 0xE000 : 0));
                lock (_heldLock)
                {
                    if (down) _heldScanCodes[mapKey] = ext;
                    else _heldScanCodes.Remove(mapKey);
                }
            }
            else if (vk != 0)
            {
                lock (_heldLock)
                {
                    if (down) _heldVks.Add(vk);
                    else _heldVks.Remove(vk);
                }
            }
        }

        public static void SetMouseButtonState(string button, bool down)
        {
            if (down) EnsureSafe(true);
            uint flag;
            uint releaseFlag;
            string b = (button ?? "left").ToLowerInvariant();
            if (b == "right" || b == "rmb")
            {
                flag = down ? NativeWin32.MOUSEEVENTF_RIGHTDOWN : NativeWin32.MOUSEEVENTF_RIGHTUP;
                releaseFlag = NativeWin32.MOUSEEVENTF_RIGHTUP;
            }
            else if (b == "middle" || b == "mmb")
            {
                flag = down ? NativeWin32.MOUSEEVENTF_MIDDLEDOWN : NativeWin32.MOUSEEVENTF_MIDDLEUP;
                releaseFlag = NativeWin32.MOUSEEVENTF_MIDDLEUP;
            }
            else
            {
                flag = down ? NativeWin32.MOUSEEVENTF_LEFTDOWN : NativeWin32.MOUSEEVENTF_LEFTUP;
                releaseFlag = NativeWin32.MOUSEEVENTF_LEFTUP;
            }

            NativeWin32.INPUT[] arr = new NativeWin32.INPUT[1];
            arr[0].type = NativeWin32.INPUT_MOUSE;
            arr[0].u.mi.dwFlags = flag;
            SendInputChecked(1, arr, true);

            lock (_heldLock)
            {
                if (down) _heldMouseUpMask |= releaseFlag;
                else _heldMouseUpMask &= ~releaseFlag;
            }
        }

        public static void ReleaseAllHeldKeys()
        {
            List<KeyValuePair<ushort, bool>> toRelease = null;
            List<ushort> toReleaseVks = null;
            uint mouseRelease = 0;
            lock (_heldLock)
            {
                if (_heldScanCodes.Count > 0)
                {
                    toRelease = new List<KeyValuePair<ushort, bool>>(_heldScanCodes);
                    _heldScanCodes.Clear();
                }
                if (_heldVks.Count > 0)
                {
                    toReleaseVks = new List<ushort>(_heldVks);
                    _heldVks.Clear();
                }
                mouseRelease = _heldMouseUpMask;
                _heldMouseUpMask = 0;
            }
            List<NativeWin32.INPUT> ups = new List<NativeWin32.INPUT>();
            if (toRelease != null)
            {
                for (int i = 0; i < toRelease.Count; i++)
                {
                    ushort sc = (ushort)(toRelease[i].Key & 0x0FFF);
                    bool ext = toRelease[i].Value;
                    ups.Add(BuildScanOrVkInput(0, sc, ext, true));
                }
            }
            if (toReleaseVks != null)
            {
                for (int i = 0; i < toReleaseVks.Count; i++)
                {
                    ushort vk = toReleaseVks[i];
                    ups.Add(BuildScanOrVkInput(vk, 0, IsExtendedVk(vk), true));
                }
            }
            if (mouseRelease != 0)
            {
                NativeWin32.INPUT mUp = new NativeWin32.INPUT();
                mUp.type = NativeWin32.INPUT_MOUSE;
                mUp.u.mi.dwFlags = mouseRelease;
                ups.Add(mUp);
            }
            if (ups.Count > 0)
                SendInputChecked((uint)ups.Count, ups.ToArray(), false);
        }

        [ThreadStatic]
        private static int _lastBgWin32Error;

        public static int LastBgWin32Error
        {
            get { return _lastBgWin32Error; }
        }

        public static string FormatBgFailure(string op)
        {
            int err = _lastBgWin32Error;
            if (err == 5)
                return "UIPI_ACCESS_DENIED: " + op + " blocked because target window is elevated (run as administrator)";
            if (err == 1816)
                return op + " failed: target window message queue quota exceeded (win32 err=1816)";
            if (err != 0)
                return op + " failed (win32 err=" + err + ")";
            return op + " failed";
        }

        private static uint SendInputChecked(uint count, NativeWin32.INPUT[] inputs, bool throwOnFail)
        {
            if (count == 0 || inputs == null || inputs.Length == 0) return 0;
            uint sent = NativeWin32.SendInput(count, inputs, InputSize);
            if (sent != count)
            {
                int err = Marshal.GetLastWin32Error();
                if (throwOnFail)
                {
                    if (err == 5)
                        throw new UnauthorizedAccessException("UIPI_ACCESS_DENIED: SendInput blocked by elevated target window (win32 err=5, run as administrator)");
                    throw new InvalidOperationException("SendInput injected " + sent + " of " + count + " events (win32 err=" + err + ")");
                }
            }
            return sent;
        }

        private static bool PostMessageChecked(IntPtr target, uint msg, IntPtr wParam, IntPtr lParam)
        {
            bool ok = NativeWin32.PostMessage(target, msg, wParam, lParam);
            if (!ok)
                _lastBgWin32Error = Marshal.GetLastWin32Error();
            return ok;
        }

        private static NativeWin32.INPUT BuildScanOrVkInput(ushort vk, ushort scan, bool isExtended, bool keyUp)
        {
            NativeWin32.INPUT inp = new NativeWin32.INPUT();
            inp.type = NativeWin32.INPUT_KEYBOARD;
            if (scan != 0)
            {
                inp.u.ki.wVk = 0;
                inp.u.ki.wScan = scan;
                uint flags = NativeWin32.KEYEVENTF_SCANCODE;
                if (keyUp) flags |= NativeWin32.KEYEVENTF_KEYUP;
                if (isExtended) flags |= NativeWin32.KEYEVENTF_EXTENDEDKEY;
                inp.u.ki.dwFlags = flags;
            }
            else
            {
                uint mapped = NativeWin32.MapVirtualKey(vk, NativeWin32.MAPVK_VK_TO_VSC);
                uint flags = keyUp ? NativeWin32.KEYEVENTF_KEYUP : 0;
                if (IsExtendedVk(vk)) flags |= NativeWin32.KEYEVENTF_EXTENDEDKEY;
                inp.u.ki.wVk = vk;
                inp.u.ki.wScan = (ushort)mapped;
                inp.u.ki.dwFlags = flags;
            }
            return inp;
        }

        public static ushort ResolveHardwareScanCode(string key, out bool isExtended)
        {
            isExtended = false;
            if (string.IsNullOrEmpty(key)) return 0;
            string k = key.Trim().ToUpperInvariant();
            switch (k)
            {
                // Layout-independent US QWERTY hardware scan codes (works identically on RU ЙЦУКЕН & EN QWERTY!)
                case "ESC": case "ESCAPE": return 0x01;
                case "1": return 0x02;
                case "2": return 0x03;
                case "3": return 0x04;
                case "4": return 0x05;
                case "5": return 0x06;
                case "6": return 0x07;
                case "7": return 0x08;
                case "8": return 0x09;
                case "9": return 0x0A;
                case "0": return 0x0B;
                case "-": case "MINUS": return 0x0C;
                case "=": case "EQUALS": case "+": case "PLUS": return 0x0D;
                case "BACK": case "BACKSPACE": return 0x0E;
                case "TAB": return 0x0F;
                case "Q": case "Й": return 0x10;
                case "W": case "Ц": return 0x11;
                case "E": case "У": return 0x12;
                case "R": case "К": return 0x13;
                case "T": case "Е": return 0x14;
                case "Y": case "Н": return 0x15;
                case "U": case "Г": return 0x16;
                case "I": case "Ш": return 0x17;
                case "O": case "Щ": return 0x18;
                case "P": case "З": return 0x19;
                case "ENTER": case "RETURN": return 0x1C;
                case "CTRL": case "CONTROL": case "LCTRL": return 0x1D;
                case "A": case "Ф": return 0x1E;
                case "S": case "Ы": return 0x1F;
                case "D": case "В": return 0x20;
                case "F": case "А": return 0x21;
                case "G": case "П": return 0x22;
                case "H": case "Р": return 0x23;
                case "J": case "О": return 0x24;
                case "K": case "Л": return 0x25;
                case "L": case "Д": return 0x26;
                case "SHIFT": case "LSHIFT": case "SNEAK": return 0x2A;
                case "Z": case "Я": return 0x2C;
                case "X": case "Ч": return 0x2D;
                case "C": case "С": return 0x2E;
                case "V": case "М": return 0x2F;
                case "B": case "И": return 0x30;
                case "N": case "Т": return 0x31;
                case "M": case "Ь": return 0x32;
                case "ALT": case "MENU": case "LALT": return 0x38;
                case "SPACE": case "JUMP": return 0x39;
                case "F1": return 0x3B;
                case "F2": return 0x3C;
                case "F3": return 0x3D;
                case "F4": return 0x3E;
                case "F5": return 0x3F;
                case "F6": return 0x40;
                case "F7": return 0x41;
                case "F8": return 0x42;
                case "F9": return 0x43;
                case "F10": return 0x44;
                case "F11": return 0x57;
                case "F12": return 0x58;
                case "UP": isExtended = true; return 0x48;
                case "LEFT": isExtended = true; return 0x4B;
                case "RIGHT": isExtended = true; return 0x4D;
                case "DOWN": isExtended = true; return 0x50;
                default:
                    ushort vk = ResolveVk(k);
                    if (vk != 0)
                    {
                        isExtended = IsExtendedVk(vk);
                        return (ushort)NativeWin32.MapVirtualKey(vk, NativeWin32.MAPVK_VK_TO_VSC);
                    }
                    return 0;
            }
        }

        public static void Drag(int x1, int y1, int x2, int y2, string button)
        {
            Drag(x1, y1, x2, y2, button, 4, 2, 2, 2);
        }

        private static void MicroSleep(int ms)
        {
            if (ms <= 0) return;
            if (ms >= 18)
            {
                Thread.Sleep(ms);
                return;
            }
            if (ms >= 2)
            {
                Thread.Sleep(ms - 1);
            }
            System.Diagnostics.Stopwatch sw = System.Diagnostics.Stopwatch.StartNew();
            int remMs = (ms >= 2) ? 1 : ms;
            while (sw.Elapsed.TotalMilliseconds < remMs)
            {
                Thread.SpinWait(60);
            }
        }

        private static readonly object _vsLock = new object();
        private static int _vsVx, _vsVy, _vsVw = -1, _vsVh = -1;
        private static long _vsCachedTicks;

        private static NativeWin32.INPUT BuildAbsoluteMouseInput(int x, int y, uint extraFlags)
        {
            int vx, vy, vw, vh;
            long nowTicks = DateTime.UtcNow.Ticks;
            lock (_vsLock)
            {
                if (_vsVw <= 1 || (nowTicks - _vsCachedTicks) > 20000000L)
                {
                    _vsVx = NativeWin32.GetSystemMetrics(NativeWin32.SM_XVIRTUALSCREEN);
                    _vsVy = NativeWin32.GetSystemMetrics(NativeWin32.SM_YVIRTUALSCREEN);
                    _vsVw = NativeWin32.GetSystemMetrics(NativeWin32.SM_CXVIRTUALSCREEN);
                    _vsVh = NativeWin32.GetSystemMetrics(NativeWin32.SM_CYVIRTUALSCREEN);
                    if (_vsVw <= 1) _vsVw = NativeWin32.GetSystemMetrics(NativeWin32.SM_CXSCREEN);
                    if (_vsVh <= 1) _vsVh = NativeWin32.GetSystemMetrics(NativeWin32.SM_CYSCREEN);
                    _vsCachedTicks = nowTicks;
                }
                vx = _vsVx; vy = _vsVy; vw = _vsVw; vh = _vsVh;
            }
            int ax = (int)Math.Round(((double)(x - vx) * 65535.0) / Math.Max(1, vw - 1));
            int ay = (int)Math.Round(((double)(y - vy) * 65535.0) / Math.Max(1, vh - 1));
            if (ax < 0) ax = 0; else if (ax > 65535) ax = 65535;
            if (ay < 0) ay = 0; else if (ay > 65535) ay = 65535;

            NativeWin32.INPUT inp = new NativeWin32.INPUT();
            inp.type = NativeWin32.INPUT_MOUSE;
            inp.u.mi.dx = ax;
            inp.u.mi.dy = ay;
            inp.u.mi.dwFlags = NativeWin32.MOUSEEVENTF_MOVE | NativeWin32.MOUSEEVENTF_ABSOLUTE | NativeWin32.MOUSEEVENTF_VIRTUALDESK | extraFlags;
            return inp;
        }

        private static void SendAbsoluteMouse(int x, int y, uint extraFlags, bool throwOnFail)
        {
            NativeWin32.INPUT[] inp = new NativeWin32.INPUT[1];
            inp[0] = BuildAbsoluteMouseInput(x, y, extraFlags);
            SendInputChecked(1, inp, throwOnFail);
        }

        private static void SendAbsoluteMouse(int x, int y, uint extraFlags)
        {
            SendAbsoluteMouse(x, y, extraFlags, true);
        }

        public static void Drag(int x1, int y1, int x2, int y2, string button, int steps, int stepDelayMs, int preDelayMs, int postDelayMs)
        {
            EnsureSafe(false);
            uint downFlag = NativeWin32.MOUSEEVENTF_LEFTDOWN;
            uint upFlag = NativeWin32.MOUSEEVENTF_LEFTUP;
            string btnNorm = (button ?? "left").ToLowerInvariant();
            if (btnNorm == "right")
            {
                downFlag = NativeWin32.MOUSEEVENTF_RIGHTDOWN;
                upFlag = NativeWin32.MOUSEEVENTF_RIGHTUP;
            }
            else if (btnNorm == "middle")
            {
                downFlag = NativeWin32.MOUSEEVENTF_MIDDLEDOWN;
                upFlag = NativeWin32.MOUSEEVENTF_MIDDLEUP;
            }
            if (steps < 1) steps = 1;
            if (stepDelayMs < 0) stepDelayMs = 0;
            if (preDelayMs < 0) preDelayMs = 0;
            if (postDelayMs < 0) postDelayMs = 0;

            NativeWin32.timeBeginPeriod(1);
            bool isDown = false;
            int lastX = x1;
            int lastY = y1;
            try
            {
                SendAbsoluteMouse(x1, y1, 0);
                MicroSleep(preDelayMs > 0 ? preDelayMs : 4);

                SendAbsoluteMouse(x1, y1, downFlag);
                isDown = true;
                if (stepDelayMs > 0) MicroSleep(stepDelayMs);

                for (int i = 1; i <= steps; i++)
                {
                    if ((i & 3) == 0) EnsureSafe(false);
                    int nx = x1 + ((x2 - x1) * i) / steps;
                    int ny = y1 + ((y2 - y1) * i) / steps;
                    SendAbsoluteMouse(nx, ny, 0);
                    lastX = nx;
                    lastY = ny;
                    if (stepDelayMs > 0) MicroSleep(stepDelayMs);
                }

                SendAbsoluteMouse(x2, y2, upFlag);
                isDown = false;
                MicroSleep(postDelayMs > 0 ? postDelayMs : 4);
            }
            finally
            {
                if (isDown)
                {
                    try { SendAbsoluteMouse(lastX, lastY, upFlag, false); } catch { }
                }
                NativeWin32.timeEndPeriod(1);
            }
        }

        public static void Polyline(List<int[]> points, string button, int stepDelayMs)
        {
            if (points == null || points.Count < 2) return;
            EnsureSafe(false);
            uint downFlag = NativeWin32.MOUSEEVENTF_LEFTDOWN;
            uint upFlag = NativeWin32.MOUSEEVENTF_LEFTUP;
            string btnNorm = (button ?? "left").ToLowerInvariant();
            if (btnNorm == "right")
            {
                downFlag = NativeWin32.MOUSEEVENTF_RIGHTDOWN;
                upFlag = NativeWin32.MOUSEEVENTF_RIGHTUP;
            }
            else if (btnNorm == "middle")
            {
                downFlag = NativeWin32.MOUSEEVENTF_MIDDLEDOWN;
                upFlag = NativeWin32.MOUSEEVENTF_MIDDLEUP;
            }
            if (stepDelayMs < 0) stepDelayMs = 0;

            NativeWin32.timeBeginPeriod(1);
            bool isDown = false;
            int lastX = points[0][0];
            int lastY = points[0][1];
            try
            {
                // Move cursor cleanly to start and flush before pressing down (prevents WinUI chord artifacts)
                SendAbsoluteMouse(points[0][0], points[0][1], 0);
                MicroSleep(8);

                SendAbsoluteMouse(points[0][0], points[0][1], downFlag);
                isDown = true;
                MicroSleep(Math.Max(4, stepDelayMs));

                int prevX = points[0][0];
                int prevY = points[0][1];
                for (int i = 1; i < points.Count; i++)
                {
                    if ((i & 3) == 0) EnsureSafe(false);
                    int tx = points[i][0];
                    int ty = points[i][1];
                    int dx = tx - prevX;
                    int dy = ty - prevY;
                    double segLen = Math.Sqrt(dx * dx + dy * dy);
                    // Subdivide long segments every ~8px so WinUI Paint never drops curve bends
                    int sub = (segLen > 10.0) ? (int)Math.Ceiling(segLen / 8.0) : 1;
                    for (int s = 1; s <= sub; s++)
                    {
                        int nx = prevX + (dx * s) / sub;
                        int ny = prevY + (dy * s) / sub;
                        SendAbsoluteMouse(nx, ny, 0);
                        lastX = nx;
                        lastY = ny;
                        if (stepDelayMs > 0) MicroSleep(stepDelayMs);
                    }
                    prevX = tx;
                    prevY = ty;
                }

                int lastIdx = points.Count - 1;
                SendAbsoluteMouse(points[lastIdx][0], points[lastIdx][1], upFlag);
                isDown = false;
                MicroSleep(10);
            }
            finally
            {
                if (isDown)
                {
                    try { SendAbsoluteMouse(lastX, lastY, upFlag, false); } catch { }
                }
                NativeWin32.timeEndPeriod(1);
            }
        }

        private static void WaitMicrosecondsQpc(int microseconds)
        {
            if (microseconds <= 0) return;
            long freq = System.Diagnostics.Stopwatch.Frequency;
            long targetTicks = (freq * microseconds) / 1000000L;
            if (targetTicks <= 0) targetTicks = 1;
            long start = System.Diagnostics.Stopwatch.GetTimestamp();
            while ((System.Diagnostics.Stopwatch.GetTimestamp() - start) < targetTicks)
            {
                Thread.SpinWait(32);
            }
        }

        public static int PaintStrokesBatch(List<List<int[]>> strokes, int subdividePx, int settleDownMs, int settleUpMs)
        {
            if (strokes == null || strokes.Count == 0) return 0;
            if (subdividePx < 3) subdividePx = 6;
            int hoverUs = Math.Max(1050, settleDownMs * 550);
            int downUs = 800;
            int upUs = Math.Max(1950, settleUpMs * 650);

            int drawn = 0;
            bool isDown = false;
            int lastX = 0, lastY = 0;

            NativeWin32.timeBeginPeriod(1);
            System.Diagnostics.Stopwatch yieldClock = System.Diagnostics.Stopwatch.StartNew();
            try
            {
                for (int sIdx = 0; sIdx < strokes.Count; sIdx++)
                {
                    if ((sIdx & 7) == 0) EnsureSafe(true);
                    List<int[]> pts = strokes[sIdx];
                    if (pts == null || pts.Count == 0) continue;

                    int x0 = pts[0][0];
                    int y0 = pts[0][1];
                    // Move with button UP and hold exact sub-ms QPC settle so WinUI 3 registers hover at (x0, y0) without bridging
                    SendAbsoluteMouse(x0, y0, 0);
                    WaitMicrosecondsQpc(hoverUs);

                    SendAbsoluteMouse(x0, y0, NativeWin32.MOUSEEVENTF_LEFTDOWN);
                    isDown = true;
                    lastX = x0;
                    lastY = y0;
                    WaitMicrosecondsQpc(downUs);

                    if (pts.Count == 1)
                    {
                        SendAbsoluteMouse(x0 + 1, y0, 0);
                        WaitMicrosecondsQpc(550);
                        lastX = x0 + 1;
                    }
                    else
                    {
                        int stepTick = 0;
                        int prevDx = 0, prevDy = 0;
                        NativeWin32.INPUT[] packet = new NativeWin32.INPUT[4];
                        for (int i = 1; i < pts.Count; i++)
                        {
                            if ((i & 15) == 0) EnsureSafe(true);
                            int tx = pts[i][0];
                            int ty = pts[i][1];
                            int dx = tx - lastX;
                            int dy = ty - lastY;
                            if (dx == 0 && dy == 0) continue;

                            // Hold 0.85ms at sharp corners (serpentine 90/180-deg turns) so WM_MOUSEMOVE coalescing never clips vertices
                            if (i > 1 && (prevDx != 0 || prevDy != 0))
                            {
                                long dot = (long)prevDx * dx + (long)prevDy * dy;
                                double lenProd = Math.Sqrt((double)prevDx * prevDx + (double)prevDy * prevDy)
                                               * Math.Sqrt((double)dx * dx + (double)dy * dy);
                                if (lenProd > 0.5 && dot < 0.55 * lenProd)
                                {
                                    WaitMicrosecondsQpc(850);
                                }
                            }

                            double segLen = Math.Sqrt(dx * dx + dy * dy);
                            int sub = (segLen > subdividePx) ? (int)Math.Ceiling(segLen / subdividePx) : 1;
                            int pktCount = 0;
                            for (int k = 1; k <= sub; k++)
                            {
                                int nx = lastX + (dx * k) / sub;
                                int ny = lastY + (dy * k) / sub;
                                packet[pktCount++] = BuildAbsoluteMouseInput(nx, ny, 0);
                                stepTick++;
                                if (pktCount == 4 || k == sub)
                                {
                                    SendInputChecked((uint)pktCount, packet, true);
                                    pktCount = 0;
                                    if ((stepTick & 3) == 0) WaitMicrosecondsQpc(230);
                                }
                            }
                            prevDx = dx;
                            prevDy = dy;
                            lastX = tx;
                            lastY = ty;
                        }
                        // Flush final endpoint before lifting button
                        WaitMicrosecondsQpc(550);
                    }

                    SendAbsoluteMouse(lastX, lastY, NativeWin32.MOUSEEVENTF_LEFTUP);
                    isDown = false;
                    WaitMicrosecondsQpc(upUs);

                    // Yield a real OS scheduler quantum ONLY while pen is safely UP every ~55ms (~18Hz frame sync for mspaint.exe!)
                    if (yieldClock.ElapsedMilliseconds >= 55)
                    {
                        Thread.Sleep(1);
                        yieldClock.Restart();
                    }
                    drawn++;
                }
            }
            finally
            {
                if (isDown)
                {
                    try { SendAbsoluteMouse(lastX, lastY, NativeWin32.MOUSEEVENTF_LEFTUP, false); } catch { }
                }
                NativeWin32.timeEndPeriod(1);
            }
            return drawn;
        }

        public static void Scroll(int x, int y, int deltaY, int deltaX)
        {
            EnsureSafe(false);
            if (x != int.MinValue && y != int.MinValue)
            {
                NativeWin32.SetCursorPos(x, y);
                Thread.Sleep(8);
            }
            List<NativeWin32.INPUT> list = new List<NativeWin32.INPUT>();
            if (deltaY != 0)
            {
                NativeWin32.INPUT inp = new NativeWin32.INPUT();
                inp.type = NativeWin32.INPUT_MOUSE;
                inp.u.mi.dwFlags = NativeWin32.MOUSEEVENTF_WHEEL;
                inp.u.mi.mouseData = deltaY * 120;
                list.Add(inp);
            }
            if (deltaX != 0)
            {
                NativeWin32.INPUT inp = new NativeWin32.INPUT();
                inp.type = NativeWin32.INPUT_MOUSE;
                inp.u.mi.dwFlags = NativeWin32.MOUSEEVENTF_HWHEEL;
                inp.u.mi.mouseData = deltaX * 120;
                list.Add(inp);
            }
            if (list.Count > 0)
                SendInputChecked((uint)list.Count, list.ToArray(), true);
        }

        public static void TypeText(string text, string mode, bool clearFirst, bool pressEnter)
        {
            EnsureSafe(false);
            if (clearFirst)
            {
                SendHotkey(new string[] { "Ctrl", "A" });
                Thread.Sleep(15);
                SendKey("Backspace", 1);
                Thread.Sleep(15);
            }

            if (!string.IsNullOrEmpty(text))
            {
                string m = (mode ?? "auto").ToLowerInvariant();
                bool hasNewline = text.IndexOf('\n') >= 0 || text.IndexOf('\r') >= 0;
                // Prefer non-destructive SendUnicodeBatched up to 256 chars, AND never clobber images/files on the user's clipboard in auto mode!
                bool hasRichClipboard = (m != "paste") && NativeWin32.HasNonTextClipboardData();
                bool usePaste = (m == "paste") || (m == "auto" && !hasRichClipboard && (text.Length > 256 || hasNewline));

                if (usePaste)
                {
                    string prev = NativeWin32.GetClipboardText();
                    if (NativeWin32.SetClipboardTextInternal(text))
                    {
                        try
                        {
                            Thread.Sleep(12);
                            SendHotkey(new string[] { "Ctrl", "V" });
                            Thread.Sleep(90);
                        }
                        finally
                        {
                            if (prev != null)
                            {
                                try { NativeWin32.SetClipboardTextInternal(prev); } catch { }
                            }
                        }
                    }
                    else
                    {
                        SendUnicodeBatched(text);
                    }
                }
                else if (m == "keys" || m == "physical")
                {
                    SendPhysicalKeySequence(text);
                }
                else
                {
                    SendUnicodeBatched(text);
                }
            }

            if (pressEnter)
            {
                Thread.Sleep(15);
                SendKey("Enter", 1);
            }
        }

        private static ushort MapCharToHardwareVk(char rawCh, out bool isCyrillic, out bool isLatin, out bool needShift)
        {
            isCyrillic = false;
            isLatin = false;
            needShift = false;
            char ch = char.ToLowerInvariant(rawCh);
            if (char.IsUpper(rawCh) && rawCh != ch) needShift = true;

            if (ch >= 'a' && ch <= 'z')
            {
                isLatin = true;
                return (ushort)char.ToUpperInvariant(ch);
            }
            if (ch >= '0' && ch <= '9') return (ushort)ch;
            if (ch == ' ') return 0x20;
            if (ch == '\n' || ch == '\r') return 0x0D;
            if (ch == '\t') return 0x09;

            switch (ch)
            {
                case 'й': isCyrillic = true; return 0x51; // Q
                case 'ц': isCyrillic = true; return 0x57; // W
                case 'у': isCyrillic = true; return 0x45; // E
                case 'к': isCyrillic = true; return 0x52; // R
                case 'е': isCyrillic = true; return 0x54; // T
                case 'н': isCyrillic = true; return 0x59; // Y
                case 'г': isCyrillic = true; return 0x55; // U
                case 'ш': isCyrillic = true; return 0x49; // I
                case 'щ': isCyrillic = true; return 0x4F; // O
                case 'з': isCyrillic = true; return 0x50; // P
                case 'х': isCyrillic = true; return 0xDB; // [
                case 'ъ': isCyrillic = true; return 0xDD; // ]
                case 'ф': isCyrillic = true; return 0x41; // A
                case 'ы': isCyrillic = true; return 0x53; // S
                case 'в': isCyrillic = true; return 0x44; // D
                case 'а': isCyrillic = true; return 0x46; // F
                case 'п': isCyrillic = true; return 0x47; // G
                case 'р': isCyrillic = true; return 0x48; // H
                case 'о': isCyrillic = true; return 0x4A; // J
                case 'л': isCyrillic = true; return 0x4B; // K
                case 'д': isCyrillic = true; return 0x4C; // L
                case 'ж': isCyrillic = true; return 0xBA; // ;
                case 'э': isCyrillic = true; return 0xDE; // '
                case 'я': isCyrillic = true; return 0x5A; // Z
                case 'ч': isCyrillic = true; return 0x58; // X
                case 'с': isCyrillic = true; return 0x43; // C
                case 'м': isCyrillic = true; return 0x56; // V
                case 'и': isCyrillic = true; return 0x42; // B
                case 'т': isCyrillic = true; return 0x4E; // N
                case 'ь': isCyrillic = true; return 0x4D; // M
                case 'б': isCyrillic = true; return 0xBC; // ,
                case 'ю': isCyrillic = true; return 0xBE; // .
                case 'ё': isCyrillic = true; return 0xC0; // `
                case '-': return 0xBD;
                case '=': return 0xBB;
                case '.': return 0xBE;
                case ',': return 0xBC;
                case '/': return 0xBF;
                default: return 0;
            }
        }

        private static void SendPhysicalKeySequence(string text)
        {
            if (string.IsNullOrEmpty(text)) return;
            bool hasCyr = false;
            bool hasLat = false;
            for (int i = 0; i < text.Length; i++)
            {
                bool cyr, lat, sh;
                MapCharToHardwareVk(text[i], out cyr, out lat, out sh);
                if (cyr) hasCyr = true;
                if (lat) hasLat = true;
            }
            IntPtr prevHkl = NativeWin32.GetForegroundKeyboardLayout();
            try
            {
                if (hasCyr && !hasLat) NativeWin32.EnsureForegroundKeyboardLayout(true);
                else if (hasLat && !hasCyr) NativeWin32.EnsureForegroundKeyboardLayout(false);

                for (int i = 0; i < text.Length; i++)
                {
                    char ch = text[i];
                    if (ch == '\r') continue;
                    // On Russian and other non-US layouts, OEM punctuation keys (. , / - =) produce letters (e.g. "12.34" -> "12ю34") via VK;
                    // always send punctuation via KEYEVENTF_UNICODE regardless of whether Cyrillic is present in the string.
                    if (ch == '.' || ch == ',' || ch == '/' || ch == '-' || ch == '=')
                    {
                        SendUnicodeBatched(ch.ToString());
                        if (i + 1 < text.Length) Thread.Sleep(4);
                        continue;
                    }
                    bool cyr, lat, needShift;
                    ushort vk = MapCharToHardwareVk(ch, out cyr, out lat, out needShift);
                    if (vk != 0)
                    {
                        if (cyr && hasLat) NativeWin32.EnsureForegroundKeyboardLayout(true);
                        else if (lat && hasCyr) NativeWin32.EnsureForegroundKeyboardLayout(false);

                        List<NativeWin32.INPUT> seq = new List<NativeWin32.INPUT>(4);
                        if (needShift) AddKeyVk(seq, 0x10, false);
                        AddKeyVk(seq, vk, false);
                        AddKeyVk(seq, vk, true);
                        if (needShift) AddKeyVk(seq, 0x10, true);
                        SendInputChecked((uint)seq.Count, seq.ToArray(), true);
                    }
                    else
                    {
                        SendUnicodeBatched(ch.ToString());
                    }
                    if (i + 1 < text.Length) Thread.Sleep(4);
                }
            }
            finally
            {
                if (hasCyr || hasLat) NativeWin32.RestoreForegroundKeyboardLayout(prevHkl);
            }
        }

        private static void SendUnicodeBatched(string text)
        {
            List<NativeWin32.INPUT> inputs = new List<NativeWin32.INPUT>(text.Length * 2);
            for (int i = 0; i < text.Length; i++)
            {
                char ch = text[i];
                if (ch == '\r') continue;
                if (ch == '\n')
                {
                    AddKeyVk(inputs, 0x0D, false);
                    AddKeyVk(inputs, 0x0D, true);
                    continue;
                }
                NativeWin32.INPUT down = new NativeWin32.INPUT();
                down.type = NativeWin32.INPUT_KEYBOARD;
                down.u.ki.wVk = 0;
                down.u.ki.wScan = (ushort)ch;
                down.u.ki.dwFlags = NativeWin32.KEYEVENTF_UNICODE;
                inputs.Add(down);

                NativeWin32.INPUT up = new NativeWin32.INPUT();
                up.type = NativeWin32.INPUT_KEYBOARD;
                up.u.ki.wVk = 0;
                up.u.ki.wScan = (ushort)ch;
                up.u.ki.dwFlags = NativeWin32.KEYEVENTF_UNICODE | NativeWin32.KEYEVENTF_KEYUP;
                inputs.Add(up);
            }
            if (inputs.Count > 0)
            {
                SendInputChecked((uint)inputs.Count, inputs.ToArray(), true);
            }
        }

        public static void SendKey(string key, int repeat)
        {
            EnsureSafe(false);
            if (repeat < 1) repeat = 1;
            ushort vk = ResolveVk(key);
            if (vk == 0) throw new ArgumentException("Unknown key: " + key);
            List<NativeWin32.INPUT> inputs = new List<NativeWin32.INPUT>(repeat * 2);
            for (int i = 0; i < repeat; i++)
            {
                AddKeyVk(inputs, vk, false);
                AddKeyVk(inputs, vk, true);
            }
            SendInputChecked((uint)inputs.Count, inputs.ToArray(), true);
        }

        public static void SendHotkey(string[] keys)
        {
            EnsureSafe(false);
            if (keys == null || keys.Length == 0) return;
            ushort[] vks = new ushort[keys.Length];
            for (int i = 0; i < keys.Length; i++)
            {
                vks[i] = ResolveVk(keys[i]);
                if (vks[i] == 0) throw new ArgumentException("Unknown key in hotkey: " + keys[i]);
            }
            List<NativeWin32.INPUT> inputs = new List<NativeWin32.INPUT>(vks.Length * 2);
            for (int i = 0; i < vks.Length; i++) AddKeyVk(inputs, vks[i], false);
            for (int i = vks.Length - 1; i >= 0; i--) AddKeyVk(inputs, vks[i], true);
            SendInputChecked((uint)inputs.Count, inputs.ToArray(), true);
        }

        private static void AddKeyVk(List<NativeWin32.INPUT> list, ushort vk, bool up)
        {
            uint scan = NativeWin32.MapVirtualKey(vk, NativeWin32.MAPVK_VK_TO_VSC);
            uint flags = up ? NativeWin32.KEYEVENTF_KEYUP : 0;
            if (IsExtendedVk(vk)) flags |= NativeWin32.KEYEVENTF_EXTENDEDKEY;
            NativeWin32.INPUT inp = new NativeWin32.INPUT();
            inp.type = NativeWin32.INPUT_KEYBOARD;
            inp.u.ki.wVk = vk;
            inp.u.ki.wScan = (ushort)scan;
            inp.u.ki.dwFlags = flags;
            list.Add(inp);
        }

        private static bool IsExtendedVk(ushort vk)
        {
            return vk == 0x21 || vk == 0x22 || vk == 0x23 || vk == 0x24 ||
                   vk == 0x25 || vk == 0x26 || vk == 0x27 || vk == 0x28 ||
                   vk == 0x2D || vk == 0x2E || vk == 0x5B || vk == 0x5C ||
                   vk == 0xA3 || vk == 0xA5;
        }

        public static ushort ResolveVk(string key)
        {
            if (string.IsNullOrEmpty(key)) return 0;
            string k = key.Trim().ToUpperInvariant();
            if (k.Length == 1)
            {
                char c = k[0];
                if (c >= 'A' && c <= 'Z') return (ushort)c;
                if (c >= '0' && c <= '9') return (ushort)c;
                bool cyr, lat, sh;
                ushort mappedVk = MapCharToHardwareVk(c, out cyr, out lat, out sh);
                if (mappedVk != 0)
                {
                    return mappedVk;
                }
            }
            switch (k)
            {
                case "CTRL": case "CONTROL": case "LCTRL": return 0x11;
                case "RCTRL": return 0xA3;
                case "ALT": case "MENU": case "LALT": return 0x12;
                case "RALT": return 0xA5;
                case "SHIFT": case "LSHIFT": return 0x10;
                case "RSHIFT": return 0xA1;
                case "WIN": case "LWIN": case "META": return 0x5B;
                case "RWIN": return 0x5C;
                case "ENTER": case "RETURN": return 0x0D;
                case "TAB": return 0x09;
                case "ESC": case "ESCAPE": return 0x1B;
                case "BACK": case "BACKSPACE": return 0x08;
                case "DEL": case "DELETE": return 0x2E;
                case "INS": case "INSERT": return 0x2D;
                case "SPACE": return 0x20;
                case "LEFT": return 0x25;
                case "UP": return 0x26;
                case "RIGHT": return 0x27;
                case "DOWN": return 0x28;
                case "HOME": return 0x24;
                case "END": return 0x23;
                case "PGUP": case "PAGEUP": return 0x21;
                case "PGDN": case "PAGEDOWN": return 0x22;
                case "CAPSLOCK": return 0x14;
                case "PRINTSCREEN": return 0x2C;
                case "F1": return 0x70;
                case "F2": return 0x71;
                case "F3": return 0x72;
                case "F4": return 0x73;
                case "F5": return 0x74;
                case "F6": return 0x75;
                case "F7": return 0x76;
                case "F8": return 0x77;
                case "F9": return 0x78;
                case "F10": return 0x79;
                case "F11": return 0x7A;
                case "F12": return 0x7B;
                case "+": case "PLUS": return 0xBB;
                case "-": case "MINUS": return 0xBD;
                case "=": case "EQUALS": return 0xBB;
                case "/": case "SLASH": return 0xBF;
                case ".": case "PERIOD": return 0xBE;
                case ",": case "COMMA": return 0xBC;
                default: return 0;
            }
        }

        // === Background Zero-Hijack Window Input (PostMessage directly to HWND — NEVER moves user's physical mouse!) ===
        private static long _lastBgRootHwnd;
        private static IntPtr _lastBgTargetHwnd = IntPtr.Zero;
        [ThreadStatic]
        private static string _lastBgTargetClass;
        private const uint EM_SETSEL = 0x00B1;
        private const uint WM_CLEAR = 0x0303;

        public static string LastBgTargetClass
        {
            get { return _lastBgTargetClass ?? ""; }
        }

        private static string ReadWindowClassShort(IntPtr h)
        {
            if (h == IntPtr.Zero) return "";
            try
            {
                System.Text.StringBuilder sb = new System.Text.StringBuilder(96);
                NativeWin32.GetClassName(h, sb, sb.Capacity);
                return sb.ToString();
            }
            catch { return ""; }
        }

        public static string GetBgInputHint(long rootHwnd, string targetCls)
        {
            string cls = targetCls ?? "";
            if (cls.Length == 0 && rootHwnd != 0)
            {
                cls = ReadWindowClassShort(new IntPtr(rootHwnd));
            }
            string proc = "";
            if (rootHwnd != 0)
            {
                try
                {
                    int pid;
                    NativeWin32.GetWindowThreadProcessId(new IntPtr(rootHwnd), out pid);
                    proc = (NativeWin32.FastGetProcessName(pid) ?? "").ToLowerInvariant();
                }
                catch { }
            }
            if (proc == "scrcpy" || cls.Equals("SDL_app", StringComparison.OrdinalIgnoreCase))
                return "Target uses SDL/scrcpy (often ignores background PostMessage). Prefer rudex_phone ADB or pass background:false.";
            if (proc == "phoneexperiencehost" || proc == "yourphone" ||
                cls.IndexOf("InputSiteWindowClass", StringComparison.OrdinalIgnoreCase) >= 0 ||
                cls.IndexOf("ApplicationFrameInputSink", StringComparison.OrdinalIgnoreCase) >= 0 ||
                cls.IndexOf("Windows.UI.Core.CoreWindow", StringComparison.OrdinalIgnoreCase) >= 0)
                return "Target uses WinUI/UWP pointer input (may ignore background PostMessage). Prefer UIA3 @eN patterns or pass background:false if unchanged.";
            if (cls.IndexOf("Chrome_WidgetWin", StringComparison.OrdinalIgnoreCase) >= 0 &&
                (proc == "chrome" || proc == "msedge" || proc == "browser" || proc == "brave" || proc == "opera" || proc == "vivaldi" || proc == "discord" || proc == "code" || proc == "obsidian" || proc == "slack"))
                return "Unfocused Chromium/Electron canvas can drop raw PostMessage; prefer chrome-devtools MCP (Chrome), UIA3 @eN patterns, or background:false if unchanged.";
            return null;
        }

        [System.Runtime.CompilerServices.MethodImpl(System.Runtime.CompilerServices.MethodImplOptions.NoInlining)]
        private static void ShowClickRippleIfEnabled(int x, int y, string button)
        {
            LiveHudOverlay.ShowClickRipple(x, y, button);
        }
        public static void SetBgKeyboardTarget(long rootHwnd, IntPtr targetHwnd)
        {
            _lastBgRootHwnd = rootHwnd;
            _lastBgTargetHwnd = targetHwnd;
        }

        private static IntPtr ResolveBgKeyboardTarget(long hwnd)
        {
            IntPtr root = new IntPtr(hwnd);
            if (_lastBgRootHwnd == hwnd && NativeWin32.IsSameOrDescendantWindow(root, _lastBgTargetHwnd))
            {
                return _lastBgTargetHwnd;
            }
            NativeWin32.RECT wr = NativeWin32.GetAccurateWindowRect(root);
            int midX = (wr.Left + wr.Right) / 2;
            int midY = (wr.Top + wr.Bottom) / 2;
            int cx, cy;
            IntPtr child = NativeWin32.ResolveDeepChildAtScreenPoint(root, midX, midY, out cx, out cy);
            return child != IntPtr.Zero ? child : root;
        }

        public static bool BgClick(long hwnd, int screenX, int screenY, string button, int clicks)
        {
            if (hwnd == 0) return false;
            IntPtr root = new IntPtr(hwnd);
            if (!NativeWin32.IsWindow(root)) return false;
            if (NativeWin32.IsIconic(root))
            {
                IntPtr prevFg = NativeWin32.GetForegroundWindow();
                NativeWin32.ShowWindowNoActivateSafe(root);
                if (prevFg != IntPtr.Zero && prevFg != root && NativeWin32.IsWindow(prevFg))
                    NativeWin32.TuckWindowBehindUser(root, prevFg, false);
                Thread.Sleep(60);
            }
            int cx, cy;
            IntPtr target = NativeWin32.ResolveDeepChildAtScreenPoint(root, screenX, screenY, out cx, out cy);
            _lastBgRootHwnd = hwnd;
            _lastBgTargetHwnd = target != IntPtr.Zero ? target : root;
            _lastBgTargetClass = ReadWindowClassShort(_lastBgTargetHwnd);
            IntPtr lParam = NativeWin32.MakeLParam(cx, cy);
            string b = (button ?? "left").ToLowerInvariant();
            uint downMsg = NativeWin32.WM_LBUTTONDOWN;
            uint upMsg = NativeWin32.WM_LBUTTONUP;
            uint mk = NativeWin32.MK_LBUTTON;
            if (b == "right")
            {
                downMsg = NativeWin32.WM_RBUTTONDOWN;
                upMsg = NativeWin32.WM_RBUTTONUP;
                mk = NativeWin32.MK_RBUTTON;
            }
            else if (b == "middle")
            {
                downMsg = NativeWin32.WM_MBUTTONDOWN;
                upMsg = NativeWin32.WM_MBUTTONUP;
                mk = NativeWin32.MK_MBUTTON;
            }
            if (clicks < 1) clicks = 1;
            _lastBgWin32Error = 0;
            NativeWin32.timeBeginPeriod(1);
            try
            {
                if (!PostMessageChecked(target, NativeWin32.WM_MOUSEMOVE, IntPtr.Zero, lParam))
                    return false;
                Thread.Sleep(6);
                for (int c = 0; c < clicks; c++)
                {
                    bool downOk;
                    if (c == 1 && b == "left")
                    {
                        downOk = PostMessageChecked(target, NativeWin32.WM_LBUTTONDBLCLK, new IntPtr(mk), lParam);
                    }
                    else
                    {
                        downOk = PostMessageChecked(target, downMsg, new IntPtr(mk), lParam);
                    }
                    if (!downOk) return false;
                    Thread.Sleep(10);
                    if (!PostMessageChecked(target, upMsg, IntPtr.Zero, lParam))
                        return false;
                    if (c + 1 < clicks) Thread.Sleep(24);
                }
            }
            finally
            {
                NativeWin32.timeEndPeriod(1);
            }
            return true;
        }

        public static bool BgScroll(long hwnd, int screenX, int screenY, int deltaY)
        {
            return BgScroll(hwnd, screenX, screenY, deltaY, 0);
        }

        public static bool BgScroll(long hwnd, int screenX, int screenY, int deltaY, int deltaX)
        {
            if (hwnd == 0 || (deltaY == 0 && deltaX == 0)) return false;
            IntPtr root = new IntPtr(hwnd);
            if (!NativeWin32.IsWindow(root)) return false;
            int cx, cy;
            IntPtr target = NativeWin32.ResolveDeepChildAtScreenPoint(root, screenX, screenY, out cx, out cy);
            IntPtr lParam = NativeWin32.MakeLParam(screenX, screenY);
            _lastBgWin32Error = 0;
            if (deltaY != 0)
            {
                int clampedY = Math.Max(-270, Math.Min(270, deltaY));
                int wheelDelta = clampedY * 120;
                IntPtr wParam = NativeWin32.MakeLParam(0, wheelDelta);
                if (!PostMessageChecked(target, NativeWin32.WM_MOUSEWHEEL, wParam, lParam))
                    return false;
            }
            if (deltaX != 0)
            {
                int clampedX = Math.Max(-270, Math.Min(270, deltaX));
                int hWheelDelta = clampedX * 120;
                IntPtr hwParam = NativeWin32.MakeLParam(0, hWheelDelta);
                if (!PostMessageChecked(target, NativeWin32.WM_MOUSEHWHEEL, hwParam, lParam))
                    return false;
            }
            return true;
        }

        public static bool BgSendKey(long hwnd, string key, int repeat)
        {
            if (hwnd == 0) return false;
            IntPtr root = new IntPtr(hwnd);
            if (!NativeWin32.IsWindow(root)) return false;
            ushort vk = ResolveVk(key);
            if (vk == 0) return false;
            if (repeat < 1) repeat = 1;
            IntPtr target = ResolveBgKeyboardTarget(hwnd);
            uint scan = NativeWin32.MapVirtualKey(vk, NativeWin32.MAPVK_VK_TO_VSC);
            uint extBit = IsExtendedVk(vk) ? (1u << 24) : 0u;
            ulong downBits = 1UL | ((ulong)scan << 16) | extBit;
            ulong upBits = downBits | 0xC0000000UL;
            IntPtr lDown = new IntPtr(unchecked((long)downBits));
            IntPtr lUp = new IntPtr(unchecked((long)upBits));
            _lastBgWin32Error = 0;
            NativeWin32.timeBeginPeriod(1);
            try
            {
                for (int i = 0; i < repeat; i++)
                {
                    if (!PostMessageChecked(target, NativeWin32.WM_KEYDOWN, new IntPtr(vk), lDown))
                        return false;
                    Thread.Sleep(8);
                    if (!PostMessageChecked(target, NativeWin32.WM_KEYUP, new IntPtr(vk), lUp))
                        return false;
                    if (i + 1 < repeat) Thread.Sleep(16);
                }
            }
            finally
            {
                NativeWin32.timeEndPeriod(1);
            }
            return true;
        }

        public static bool BgTypeText(long hwnd, string text, bool pressEnter)
        {
            return BgTypeText(hwnd, text, false, pressEnter);
        }

        public static bool BgTypeText(long hwnd, string text, bool clearFirst, bool pressEnter)
        {
            if (hwnd == 0) return false;
            IntPtr root = new IntPtr(hwnd);
            if (!NativeWin32.IsWindow(root)) return false;
            IntPtr target = ResolveBgKeyboardTarget(hwnd);
            NativeWin32.timeBeginPeriod(1);
            try
            {
                if (clearFirst)
                {
                    IntPtr smRes;
                    NativeWin32.SendMessageTimeout(target, EM_SETSEL, IntPtr.Zero, new IntPtr(-1), NativeWin32.SMTO_ABORTIFHUNG, 1000, out smRes);
                    NativeWin32.SendMessageTimeout(target, WM_CLEAR, IntPtr.Zero, IntPtr.Zero, NativeWin32.SMTO_ABORTIFHUNG, 1000, out smRes);
                    Thread.Sleep(8);
                }
                _lastBgWin32Error = 0;
                if (!string.IsNullOrEmpty(text))
                {
                    if (text.Length > 8000)
                        throw new ArgumentException("BgTypeText exceeds safe message queue limit (8000 chars); split input or use UIA ValuePattern");
                    int posted = 0;
                    for (int i = 0; i < text.Length; i++)
                    {
                        char ch = text[i];
                        if (ch == '\r') continue;
                        if (ch == '\n')
                        {
                            if (!PostMessageChecked(target, NativeWin32.WM_KEYDOWN, new IntPtr(0x0D), new IntPtr(0x001C0001L)))
                                return false;
                            if (!PostMessageChecked(target, NativeWin32.WM_KEYUP, new IntPtr(0x0D), new IntPtr(unchecked((long)0xC01C0001UL))))
                                return false;
                            posted += 2;
                        }
                        else
                        {
                            if (!PostMessageChecked(target, NativeWin32.WM_CHAR, new IntPtr((int)ch), new IntPtr(1L)))
                                return false;
                            posted++;
                        }
                        if ((posted & 255) == 0) Thread.Sleep(2);
                    }
                }
                if (pressEnter)
                {
                    Thread.Sleep(10);
                    if (!PostMessageChecked(target, NativeWin32.WM_KEYDOWN, new IntPtr(0x0D), new IntPtr(0x001C0001L)))
                        return false;
                    Thread.Sleep(8);
                    if (!PostMessageChecked(target, NativeWin32.WM_KEYUP, new IntPtr(0x0D), new IntPtr(unchecked((long)0xC01C0001UL))))
                        return false;
                }
            }
            finally
            {
                NativeWin32.timeEndPeriod(1);
            }
            return true;
        }
    }
}
