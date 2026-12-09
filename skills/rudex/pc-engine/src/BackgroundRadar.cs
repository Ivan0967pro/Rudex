using System;
using System.Collections.Generic;
using System.Threading;

namespace WinPilot
{
    public class BackgroundRadar
    {
        private readonly Uia3Engine _uia;
        private readonly object _lock = new object();

        private List<WindowInfo> _cachedWindows;
        private DateTime _windowsUpdatedUtc = DateTime.MinValue;

        private sealed class CachedObserveEntry
        {
            public long Hwnd;
            public ObserveResult Obs;
            public DateTime Utc;
        }

        private const int MaxCachedObserveEntries = 32;
        private ObserveResult _cachedObserve;
        private long _cachedObserveHwnd;
        private string _cachedObserveKey;
        private DateTime _observeUpdatedUtc = DateTime.MinValue;
        private readonly Dictionary<long, ObserveResult> _extObserveCache = new Dictionary<long, ObserveResult>();
        private readonly Dictionary<long, DateTime> _extObserveUtc = new Dictionary<long, DateTime>();
        private readonly Dictionary<string, CachedObserveEntry> _extObserveByKey = new Dictionary<string, CachedObserveEntry>(StringComparer.Ordinal);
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
        }

        public void EndBusy()
        {
        }

        public void InvalidateObserve()
        {
            InvalidateObserve(0);
        }

        public void InvalidateObserve(long hwnd)
        {
            lock (_lock)
            {
                if (hwnd == 0)
                {
                    _cachedObserve = null;
                    _cachedObserveHwnd = 0;
                    _cachedObserveKey = null;
                    _observeUpdatedUtc = DateTime.MinValue;
                    _extObserveCache.Clear();
                    _extObserveUtc.Clear();
                    _extObserveByKey.Clear();
                }
                else
                {
                    if (_cachedObserveHwnd == hwnd)
                    {
                        _cachedObserve = null;
                        _cachedObserveHwnd = 0;
                        _cachedObserveKey = null;
                        _observeUpdatedUtc = DateTime.MinValue;
                    }
                    _extObserveCache.Remove(hwnd);
                    _extObserveUtc.Remove(hwnd);
                    if (_extObserveByKey.Count > 0)
                    {
                        List<string> dropKeys = null;
                        foreach (KeyValuePair<string, CachedObserveEntry> kv in _extObserveByKey)
                        {
                            if (kv.Value != null && kv.Value.Hwnd == hwnd)
                            {
                                if (dropKeys == null) dropKeys = new List<string>();
                                dropKeys.Add(kv.Key);
                            }
                        }
                        if (dropKeys != null)
                        {
                            for (int i = 0; i < dropKeys.Count; i++) _extObserveByKey.Remove(dropKeys[i]);
                        }
                    }
                }
            }
            _uia.InvalidateCache(hwnd);
            WinRtOcr.ClearResultCache(hwnd);
        }

        private static string BuildObserveKey(long hwnd, string mode, string engine, int maxElements)
        {
            string m = (mode ?? "").Trim().ToLowerInvariant();
            string e = (engine ?? "").Trim().ToLowerInvariant();
            return hwnd.ToString(System.Globalization.CultureInfo.InvariantCulture) + "|" + m + "|" +
                   maxElements.ToString(System.Globalization.CultureInfo.InvariantCulture) + "|" + e;
        }

        private void PruneClosedObserveLocked()
        {
            if (_extObserveCache.Count > 0)
            {
                List<long> deadHwnds = null;
                foreach (long h in _extObserveCache.Keys)
                {
                    if (h == 0 || !NativeWin32.IsWindow(new IntPtr(h)))
                    {
                        if (deadHwnds == null) deadHwnds = new List<long>();
                        deadHwnds.Add(h);
                    }
                }
                if (deadHwnds != null)
                {
                    for (int i = 0; i < deadHwnds.Count; i++)
                    {
                        long dh = deadHwnds[i];
                        _extObserveCache.Remove(dh);
                        _extObserveUtc.Remove(dh);
                    }
                }
                while (_extObserveCache.Count > MaxCachedObserveEntries)
                {
                    long oldestH = 0;
                    DateTime oldestTs = DateTime.MaxValue;
                    foreach (long h in _extObserveCache.Keys)
                    {
                        DateTime ts;
                        if (!_extObserveUtc.TryGetValue(h, out ts)) ts = DateTime.MinValue;
                        if (ts <= oldestTs) { oldestTs = ts; oldestH = h; }
                    }
                    if (oldestH == 0) break;
                    _extObserveCache.Remove(oldestH);
                    _extObserveUtc.Remove(oldestH);
                }
            }

            if (_extObserveByKey.Count > 0)
            {
                List<string> deadKeys = null;
                foreach (KeyValuePair<string, CachedObserveEntry> kv in _extObserveByKey)
                {
                    if (kv.Value == null || kv.Value.Hwnd == 0 || !NativeWin32.IsWindow(new IntPtr(kv.Value.Hwnd)))
                    {
                        if (deadKeys == null) deadKeys = new List<string>();
                        deadKeys.Add(kv.Key);
                    }
                }
                if (deadKeys != null)
                {
                    for (int i = 0; i < deadKeys.Count; i++) _extObserveByKey.Remove(deadKeys[i]);
                }
                while (_extObserveByKey.Count > MaxCachedObserveEntries)
                {
                    string oldestKey = null;
                    DateTime oldestTs = DateTime.MaxValue;
                    foreach (KeyValuePair<string, CachedObserveEntry> kv in _extObserveByKey)
                    {
                        DateTime ts = kv.Value != null ? kv.Value.Utc : DateTime.MinValue;
                        if (ts <= oldestTs) { oldestTs = ts; oldestKey = kv.Key; }
                    }
                    if (oldestKey == null) break;
                    _extObserveByKey.Remove(oldestKey);
                }
            }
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
            long curExt = Interlocked.Read(ref _lastExternalHwnd);
            if (curExt == 0 || !NativeWin32.IsWindow(new IntPtr(curExt)))
            {
                long replacement = 0;
                for (int i = 0; i < fresh.Count; i++)
                {
                    if (!fresh[i].IsMinimized && !IsAntigravityWindow(fresh[i]))
                    {
                        replacement = fresh[i].Hwnd;
                        break;
                    }
                }
                Interlocked.Exchange(ref _lastExternalHwnd, replacement);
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
            if (hwnd != 0)
            {
                // O(1) direct lookup: check hot cached list first (no EnumWindows!), else query single HWND directly.
                if (maxAgeMs > 0)
                {
                    lock (_lock)
                    {
                        if (_cachedWindows != null && (DateTime.UtcNow - _windowsUpdatedUtc).TotalMilliseconds <= maxAgeMs)
                        {
                            for (int i = 0; i < _cachedWindows.Count; i++)
                            {
                                if (_cachedWindows[i].Hwnd == hwnd)
                                {
                                    Interlocked.Increment(ref _cacheHits);
                                    return _cachedWindows[i];
                                }
                            }
                        }
                    }
                }
                return NativeWin32.GetWindowInfoByHwnd(hwnd);
            }
            bool hit;
            List<WindowInfo> wins = GetFreshWindows(maxAgeMs, out hit);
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
            if (hwnd == 0 || !NativeWin32.IsWindow(new IntPtr(hwnd))) return null;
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
            return GetFreshObserve(win, mode, engine, filter, maxElements, maxAgeMs, false, false, out hit);
        }

        public ObserveResult GetFreshObserve(WindowInfo win, string mode, string engine, string filter, int maxElements, int maxAgeMs, bool autoOcrFallback, bool skipFullDsl, out bool hit)
        {
            string key = win != null ? BuildObserveKey(win.Hwnd, mode, engine, maxElements) : null;
            if (win != null && key != null && maxAgeMs > 0 &&
                (string.Equals(mode, "all", StringComparison.OrdinalIgnoreCase) || string.Equals(mode, "interactive_only", StringComparison.OrdinalIgnoreCase)))
            {
                lock (_lock)
                {
                    CachedObserveEntry entry;
                    ObserveResult found = null;
                    if (_extObserveByKey.TryGetValue(key, out entry) && entry != null && entry.Obs != null &&
                        (DateTime.UtcNow - entry.Utc).TotalMilliseconds <= maxAgeMs)
                    {
                        found = entry.Obs;
                    }
                    else if (_cachedObserve != null && _cachedObserveHwnd == win.Hwnd &&
                        string.Equals(_cachedObserveKey, key, StringComparison.Ordinal) &&
                        (DateTime.UtcNow - _observeUpdatedUtc).TotalMilliseconds <= maxAgeMs)
                    {
                        found = _cachedObserve;
                    }
                    if (found != null)
                    {
                        // If caller needs OCR fallback on sparse window and cached result didn't run it, miss cache only when interactive < 4
                        if (!autoOcrFallback || found.InteractiveCount >= 4 || found.UsedOcrFallback)
                        {
                            Interlocked.Increment(ref _cacheHits);
                            hit = true;
                            if (!string.IsNullOrEmpty(filter) && !skipFullDsl)
                            {
                                return Uia3Engine.CloneWithFilteredFullDsl(found, filter);
                            }
                            if (!skipFullDsl && found.TextDsl == null)
                            {
                                found.TextDsl = Uia3Engine.FormatFullDslPublic(found, null);
                            }
                            return found;
                        }
                    }
                }
            }
            hit = false;
            ObserveResult obs = _uia.Observe(win, mode, false, maxElements, autoOcrFallback, engine, filter, false, skipFullDsl);
            if (win != null && key != null)
            {
                // Always store canonical unfiltered entry in cache (Elements is already unfiltered!)
                ObserveResult toStore = string.IsNullOrEmpty(filter) ? obs : Uia3Engine.CloneWithoutDsl(obs);
                DateTime stamp = DateTime.UtcNow;
                CachedObserveEntry entry = new CachedObserveEntry();
                entry.Hwnd = win.Hwnd;
                entry.Obs = toStore;
                entry.Utc = stamp;
                lock (_lock)
                {
                    _cachedObserve = toStore;
                    _cachedObserveHwnd = win.Hwnd;
                    _cachedObserveKey = key;
                    _observeUpdatedUtc = stamp;
                    _extObserveByKey[key] = entry;
                    _extObserveCache[win.Hwnd] = toStore;
                    _extObserveUtc[win.Hwnd] = stamp;
                    if (_extObserveCache.Count > MaxCachedObserveEntries || _extObserveByKey.Count > MaxCachedObserveEntries)
                    {
                        PruneClosedObserveLocked();
                    }
                }
            }
            return obs;
        }
    }
}
