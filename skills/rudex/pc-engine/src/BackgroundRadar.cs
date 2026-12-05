using System;
using System.Collections.Generic;
using System.Threading;

namespace WinPilot
{
    public class BackgroundRadar
    {
        private readonly Uia3Engine _uia;
        private readonly object _lock = new object();
        private int _busyDepth;
        private int _forceReobserve;

        private List<WindowInfo> _cachedWindows;
        private DateTime _windowsUpdatedUtc = DateTime.MinValue;

        private ObserveResult _cachedObserve;
        private long _cachedObserveHwnd;
        private DateTime _observeUpdatedUtc = DateTime.MinValue;
        private readonly Dictionary<long, ObserveResult> _extObserveCache = new Dictionary<long, ObserveResult>();
        private readonly Dictionary<long, DateTime> _extObserveUtc = new Dictionary<long, DateTime>();
        private readonly Dictionary<long, byte[]> _extFrameHashes = new Dictionary<long, byte[]>();
        private readonly Dictionary<long, string> _extTitles = new Dictionary<long, string>();
        private long _cacheHits;
        private long _lastExternalHwnd;

        public BackgroundRadar(Uia3Engine uia)
        {
            _uia = uia;
        }

        public long CacheHits
        {
            get { return Interlocked.Read(ref _cacheHits); }
        }

        public long CachedObserveHwnd
        {
            get { lock (_lock) { return _cachedObserveHwnd; } }
        }

        public long LastExternalHwnd
        {
            get { return Interlocked.Read(ref _lastExternalHwnd); }
        }

        public void BeginBusy()
        {
            Interlocked.Increment(ref _busyDepth);
        }

        public void EndBusy()
        {
            Interlocked.Decrement(ref _busyDepth);
        }

        public void InvalidateObserve()
        {
            lock (_lock)
            {
                _observeUpdatedUtc = DateTime.MinValue;
                _extObserveUtc.Clear();
                _extFrameHashes.Clear();
            }
            _uia.InvalidateCache(0);
            Interlocked.Exchange(ref _forceReobserve, 1);
        }

        public void Start()
        {
            // On-demand architecture: NO 24/7 200ms background polling, NO idle COM/UIA/Clipboard/Chrome WakeAccessibility!
            // Caches populate lazily when an explicit PC tool call executes and stay 0% CPU when idle.
        }

        public void Stop()
        {
        }

        private static bool IsAntigravityWindow(WindowInfo w)
        {
            if (w == null) return false;
            string p = (w.ProcessName ?? "").ToLowerInvariant();
            if (NativeWin32.IsHostAntigravityProcess(w.Pid, p)) return true;
            if (p == "osk" || p == "tabtip" || p == "textinputhost") return true;
            if ((w.Right - w.Left) < 420 && (w.Bottom - w.Top) < 320) return true;
            if (p.Length == 0)
            {
                string t = (w.Title ?? "");
                return t.IndexOf("Antigravity", StringComparison.OrdinalIgnoreCase) >= 0;
            }
            return false;
        }

        public List<WindowInfo> GetFreshWindows(int maxAgeMs, out bool hit)
        {
            if (maxAgeMs > 0)
            {
                lock (_lock)
                {
                    if (_cachedWindows != null && (DateTime.UtcNow - _windowsUpdatedUtc).TotalMilliseconds <= maxAgeMs)
                    {
                        Interlocked.Increment(ref _cacheHits);
                        hit = true;
                        return _cachedWindows;
                    }
                }
            }
            hit = false;
            List<WindowInfo> fresh = NativeWin32.ListWindows();
            long fg = NativeWin32.GetForegroundWindow().ToInt64();
            for (int i = 0; i < fresh.Count; i++)
            {
                if (fresh[i].Hwnd == fg && !IsAntigravityWindow(fresh[i]))
                {
                    Interlocked.Exchange(ref _lastExternalHwnd, fresh[i].Hwnd);
                    break;
                }
            }
            if (Interlocked.Read(ref _lastExternalHwnd) == 0)
            {
                for (int i = 0; i < fresh.Count; i++)
                {
                    if (!fresh[i].IsMinimized && !IsAntigravityWindow(fresh[i]))
                    {
                        Interlocked.Exchange(ref _lastExternalHwnd, fresh[i].Hwnd);
                        break;
                    }
                }
            }
            lock (_lock)
            {
                _cachedWindows = fresh;
                _windowsUpdatedUtc = DateTime.UtcNow;
            }
            return fresh;
        }

        public WindowInfo FindWindowCached(long hwnd, string query, int maxAgeMs)
        {
            bool hit;
            List<WindowInfo> wins = GetFreshWindows(maxAgeMs, out hit);
            if (hwnd != 0)
            {
                for (int i = 0; i < wins.Count; i++)
                {
                    if (wins[i].Hwnd == hwnd) return wins[i];
                }
                if (NativeWin32.IsWindow(new IntPtr(hwnd)))
                {
                    IntPtr hPtr = new IntPtr(hwnd);
                    NativeWin32.RECT r = NativeWin32.GetAccurateWindowRect(hPtr);
                    System.Text.StringBuilder sb = new System.Text.StringBuilder(256);
                    NativeWin32.GetWindowText(hPtr, sb, 256);
                    System.Text.StringBuilder sbCls = new System.Text.StringBuilder(128);
                    NativeWin32.GetClassName(hPtr, sbCls, 128);
                    int pid;
                    NativeWin32.GetWindowThreadProcessId(hPtr, out pid);
                    WindowInfo wi = new WindowInfo();
                    wi.Hwnd = hwnd;
                    wi.Pid = pid;
                    wi.ProcessName = NativeWin32.FastGetProcessName(pid);
                    wi.ClassName = sbCls.ToString();
                    wi.Title = sb.ToString();
                    wi.Left = r.Left; wi.Top = r.Top; wi.Right = r.Right; wi.Bottom = r.Bottom;
                    wi.IsForeground = (NativeWin32.GetForegroundWindow().ToInt64() == hwnd);
                    wi.IsMinimized = NativeWin32.IsIconic(hPtr);
                    wi.IsMaximized = NativeWin32.IsZoomed(hPtr);
                    return wi;
                }
                return null;
            }
            if (!string.IsNullOrEmpty(query))
            {
                return NativeWin32.MatchWindowInList(wins, query);
            }
            IntPtr fg = NativeWin32.GetForegroundWindow();
            long fgId = fg.ToInt64();
            for (int i = 0; i < wins.Count; i++)
            {
                if (wins[i].Hwnd == fgId) return wins[i];
            }
            return wins.Count > 0 ? wins[0] : null;
        }

        public ObserveResult GetCachedObserveForHwnd(long hwnd, int maxAgeMs)
        {
            if (hwnd == 0) return null;
            lock (_lock)
            {
                ObserveResult obs;
                DateTime ts;
                if (_extObserveCache.TryGetValue(hwnd, out obs) && _extObserveUtc.TryGetValue(hwnd, out ts))
                {
                    if ((DateTime.UtcNow - ts).TotalMilliseconds <= maxAgeMs)
                        return obs;
                }
            }
            return null;
        }

        public ObserveResult GetFreshObserve(WindowInfo win, string mode, string engine, string filter, int maxElements, int maxAgeMs, out bool hit)
        {
            if (win != null && string.IsNullOrEmpty(filter) &&
                (string.Equals(mode, "all", StringComparison.OrdinalIgnoreCase) || string.Equals(mode, "interactive_only", StringComparison.OrdinalIgnoreCase)) &&
                string.Equals(engine, "auto", StringComparison.OrdinalIgnoreCase))
            {
                ObserveResult extHit = GetCachedObserveForHwnd(win.Hwnd, maxAgeMs);
                if (extHit != null)
                {
                    Interlocked.Increment(ref _cacheHits);
                    hit = true;
                    return extHit;
                }
                lock (_lock)
                {
                    if (_cachedObserve != null && _cachedObserveHwnd == win.Hwnd &&
                        (DateTime.UtcNow - _observeUpdatedUtc).TotalMilliseconds <= maxAgeMs)
                    {
                        Interlocked.Increment(ref _cacheHits);
                        hit = true;
                        return _cachedObserve;
                    }
                }
            }
            hit = false;
            ObserveResult obs = _uia.Observe(win, mode, false, maxElements, false, engine, filter);
            if (string.IsNullOrEmpty(filter) && win != null)
            {
                DateTime stamp = DateTime.UtcNow;
                lock (_lock)
                {
                    _cachedObserve = obs;
                    _cachedObserveHwnd = win.Hwnd;
                    _observeUpdatedUtc = stamp;
                    _extObserveCache[win.Hwnd] = obs;
                    _extObserveUtc[win.Hwnd] = stamp;
                }
            }
            return obs;
        }
    }
}
