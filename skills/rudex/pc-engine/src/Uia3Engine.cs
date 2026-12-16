using System;
using System.Collections.Generic;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Text;
using UIAutomationClient;

namespace WinPilot
{
    public class ElementInfo
    {
        public string Id;
        public string Ref;
        public long NativeHwnd;
        public int ControlTypeId;
        public string ShortType;
        public string Name;
        public string RawName;
        public string AutomationId;
        public string RawAutomationId;
        public string Value;
        public bool IsPassword;
        public int ToggleState;
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
        public int Cx;
        public int Cy;
        public int[] RuntimeId;
        public bool IsInteractive;
        public bool CanInvoke;
        public bool CanValue;
        public bool CanRangeValue;
        public bool CanToggle;
        public bool CanSelect;
        public bool CanExpand;
        public bool CanScrollItem;
        public string PatternsTag;
        public string BgHex;
        public string Signature;
    }

    public class ObserveResult
    {
        public long Hwnd;
        public string WindowTitle;
        public string ProcessName;
        public string EngineUsed;
        public int WinLeft;
        public int WinTop;
        public int WinWidth;
        public int WinHeight;
        public int TotalElements;
        public int InteractiveCount;
        public bool UsedOcrFallback;
        public bool IsDiff;
        public string TextDsl;
        public List<ElementInfo> Elements;
        public List<OcrItem> OcrItems;
    }

    public class Uia3Engine
    {
        private const int UIA_RuntimeIdPropertyId = 30000;
        private const int UIA_BoundingRectanglePropertyId = 30001;
        private const int UIA_ProcessIdPropertyId = 30002;
        private const int UIA_ControlTypePropertyId = 30003;
        private const int UIA_NamePropertyId = 30005;
        private const int UIA_IsEnabledPropertyId = 30010;
        private const int UIA_AutomationIdPropertyId = 30011;
        private const int UIA_ClassNamePropertyId = 30012;
        private const int UIA_IsPasswordPropertyId = 30019;
        private const int UIA_NativeWindowHandlePropertyId = 30020;
        private const int UIA_IsOffscreenPropertyId = 30022;
        private const int UIA_IsExpandCollapsePatternAvailablePropertyId = 30028;
        private const int UIA_IsInvokePatternAvailablePropertyId = 30031;
        private const int UIA_IsRangeValuePatternAvailablePropertyId = 30033;
        private const int UIA_IsScrollItemPatternAvailablePropertyId = 30035;
        private const int UIA_IsSelectionItemPatternAvailablePropertyId = 30036;
        private const int UIA_IsTogglePatternAvailablePropertyId = 30041;
        private const int UIA_IsValuePatternAvailablePropertyId = 30043;
        private const int UIA_ValueValuePropertyId = 30045;
        private const int UIA_ToggleToggleStatePropertyId = 30086;

        private const int UIA_InvokePatternId = 10000;
        private const int UIA_ValuePatternId = 10002;
        private const int UIA_RangeValuePatternId = 10003;
        private const int UIA_ScrollPatternId = 10004;
        private const int UIA_ExpandCollapsePatternId = 10005;
        private const int UIA_SelectionItemPatternId = 10010;
        private const int UIA_TextPatternId = 10014;
        private const int UIA_TogglePatternId = 10015;
        private const int UIA_ScrollItemPatternId = 10017;
        private const int UIA_LegacyIAccessiblePatternId = 10018;

        private readonly object _sync = new object();
        private IUIAutomation _uia;
        private IUIAutomationCacheRequest _cacheReq;
        private IUIAutomationCacheRequest _chromeWalkCacheReq;
        private IUIAutomationCacheRequest _liveHitCacheReq;
        private IUIAutomationCacheRequest _docUrlCacheReq;
        private IUIAutomationCacheRequest _countOnlyCacheReq;
        private IUIAutomationCacheRequest _textOnlyCacheReq;
        private IUIAutomationCondition _interactiveCond;
        private IUIAutomationCondition _allUsefulCond;
        private IUIAutomationCondition _docCond;

        private readonly Dictionary<long, List<ElementInfo>> _lastByHwnd = new Dictionary<long, List<ElementInfo>>();
        private readonly Dictionary<long, DateTime> _lastByHwndUtc = new Dictionary<long, DateTime>();
        private readonly Dictionary<long, Dictionary<string, ElementInfo>> _refsByHwnd = new Dictionary<long, Dictionary<string, ElementInfo>>();
        private readonly Dictionary<string, ElementInfo> _idIndex = new Dictionary<string, ElementInfo>(StringComparer.OrdinalIgnoreCase);
        private long _lastObservedHwnd;

        private static readonly int[] InteractiveControlTypes = new int[]
        {
            50000, // Button
            50002, // CheckBox
            50003, // ComboBox
            50004, // Edit
            50005, // Hyperlink
            50007, // ListItem
            50011, // MenuItem
            50013, // RadioButton
            50015, // Slider
            50016, // Spinner
            50019, // TabItem
            50024, // TreeItem
            50029, // DataItem
            50030, // Document
            50031  // SplitButton
        };

        private void EnsureInit()
        {
            if (_uia != null) return;

            CUIAutomation8Class cls = new CUIAutomation8Class();
            IUIAutomation uia = (IUIAutomation)cls;
            IUIAutomation2 uia2 = uia as IUIAutomation2;
            if (uia2 != null)
            {
                try
                {
                    uia2.ConnectionTimeout = 1500;
                    uia2.TransactionTimeout = 2500;
                }
                catch { }
            }

            IUIAutomationCacheRequest cacheReq = uia.CreateCacheRequest();
            cacheReq.AutomationElementMode = AutomationElementMode.AutomationElementMode_None;
            cacheReq.TreeScope = TreeScope.TreeScope_Element;
            cacheReq.AddProperty(UIA_RuntimeIdPropertyId);
            cacheReq.AddProperty(UIA_BoundingRectanglePropertyId);
            cacheReq.AddProperty(UIA_ControlTypePropertyId);
            cacheReq.AddProperty(UIA_NamePropertyId);
            cacheReq.AddProperty(UIA_AutomationIdPropertyId);
            cacheReq.AddProperty(UIA_IsPasswordPropertyId);
            cacheReq.AddProperty(UIA_NativeWindowHandlePropertyId);
            cacheReq.AddProperty(UIA_IsExpandCollapsePatternAvailablePropertyId);
            cacheReq.AddProperty(UIA_IsInvokePatternAvailablePropertyId);
            cacheReq.AddProperty(UIA_IsRangeValuePatternAvailablePropertyId);
            cacheReq.AddProperty(UIA_IsScrollItemPatternAvailablePropertyId);
            cacheReq.AddProperty(UIA_IsSelectionItemPatternAvailablePropertyId);
            cacheReq.AddProperty(UIA_IsTogglePatternAvailablePropertyId);
            cacheReq.AddProperty(UIA_IsValuePatternAvailablePropertyId);
            cacheReq.AddProperty(UIA_ValueValuePropertyId);
            cacheReq.AddProperty(UIA_ToggleToggleStatePropertyId);

            // Minimal 4-property cache request for shallow browser-chrome BFS walker (eliminates 5-7 IPCs per node!)
            IUIAutomationCacheRequest chromeWalkCacheReq = uia.CreateCacheRequest();
            chromeWalkCacheReq.AutomationElementMode = AutomationElementMode.AutomationElementMode_Full;
            chromeWalkCacheReq.TreeScope = TreeScope.TreeScope_Element;
            chromeWalkCacheReq.AddProperty(UIA_ControlTypePropertyId);
            chromeWalkCacheReq.AddProperty(UIA_BoundingRectanglePropertyId);
            chromeWalkCacheReq.AddProperty(UIA_IsOffscreenPropertyId);
            chromeWalkCacheReq.AddProperty(UIA_IsEnabledPropertyId);

            // Single-IPC cache request for live element resolution (retains Full live reference for pattern invocation)
            IUIAutomationCacheRequest liveHitCacheReq = uia.CreateCacheRequest();
            liveHitCacheReq.AutomationElementMode = AutomationElementMode.AutomationElementMode_Full;
            liveHitCacheReq.TreeScope = TreeScope.TreeScope_Element;
            liveHitCacheReq.AddProperty(UIA_RuntimeIdPropertyId);
            liveHitCacheReq.AddProperty(UIA_AutomationIdPropertyId);
            liveHitCacheReq.AddProperty(UIA_ControlTypePropertyId);
            liveHitCacheReq.AddProperty(UIA_ProcessIdPropertyId);
            liveHitCacheReq.AddProperty(UIA_NamePropertyId);
            liveHitCacheReq.AddProperty(UIA_BoundingRectanglePropertyId);

            IUIAutomationCacheRequest docUrlCacheReq = uia.CreateCacheRequest();
            docUrlCacheReq.AutomationElementMode = AutomationElementMode.AutomationElementMode_Full;
            docUrlCacheReq.TreeScope = TreeScope.TreeScope_Element;
            docUrlCacheReq.AddProperty(UIA_ValueValuePropertyId);

            IUIAutomationCacheRequest countOnlyCacheReq = uia.CreateCacheRequest();
            countOnlyCacheReq.AutomationElementMode = AutomationElementMode.AutomationElementMode_None;
            countOnlyCacheReq.TreeScope = TreeScope.TreeScope_Element;

            // Lightweight 4-property cache request for ReadElementText (avoids transferring 12 unused patterns/rects per node)
            IUIAutomationCacheRequest textOnlyCacheReq = uia.CreateCacheRequest();
            textOnlyCacheReq.AutomationElementMode = AutomationElementMode.AutomationElementMode_None;
            textOnlyCacheReq.TreeScope = TreeScope.TreeScope_Element;
            textOnlyCacheReq.AddProperty(UIA_NamePropertyId);
            textOnlyCacheReq.AddProperty(UIA_AutomationIdPropertyId);
            textOnlyCacheReq.AddProperty(UIA_IsPasswordPropertyId);
            textOnlyCacheReq.AddProperty(UIA_ValueValuePropertyId);

            IUIAutomationCondition notOffscreen = null;
            IUIAutomationCondition enabled = null;
            List<IUIAutomationCondition> typeConds = new List<IUIAutomationCondition>();
            IUIAutomationCondition textTypeCond = null;
            IUIAutomationCondition anyInteractive = null;
            IUIAutomationCondition anyUseful = null;
            IUIAutomationCondition interactiveCond;
            IUIAutomationCondition allUsefulCond;
            IUIAutomationCondition docCond;
            try
            {
                notOffscreen = uia.CreatePropertyCondition(UIA_IsOffscreenPropertyId, false);
                enabled = uia.CreatePropertyCondition(UIA_IsEnabledPropertyId, true);

                for (int i = 0; i < InteractiveControlTypes.Length; i++)
                {
                    typeConds.Add(uia.CreatePropertyCondition(UIA_ControlTypePropertyId, InteractiveControlTypes[i]));
                }
                anyInteractive = uia.CreateOrConditionFromArray(typeConds.ToArray());
                interactiveCond = uia.CreateAndConditionFromArray(new IUIAutomationCondition[] { notOffscreen, enabled, anyInteractive });

                List<IUIAutomationCondition> allTypeConds = new List<IUIAutomationCondition>(typeConds);
                textTypeCond = uia.CreatePropertyCondition(UIA_ControlTypePropertyId, 50020); // Text
                allTypeConds.Add(textTypeCond);
                anyUseful = uia.CreateOrConditionFromArray(allTypeConds.ToArray());
                allUsefulCond = uia.CreateAndConditionFromArray(new IUIAutomationCondition[] { notOffscreen, enabled, anyUseful });

                docCond = uia.CreatePropertyCondition(UIA_ControlTypePropertyId, 50030); // Document
            }
            finally
            {
                ReleaseComSafe(anyUseful);
                ReleaseComSafe(anyInteractive);
                ReleaseComSafe(textTypeCond);
                for (int i = 0; i < typeConds.Count; i++) ReleaseComSafe(typeConds[i]);
                ReleaseComSafe(enabled);
                ReleaseComSafe(notOffscreen);
            }

            // Assign atomically at the end so partial initialization never leaves _uia non-null with null conditions
            _cacheReq = cacheReq;
            _chromeWalkCacheReq = chromeWalkCacheReq;
            _liveHitCacheReq = liveHitCacheReq;
            _docUrlCacheReq = docUrlCacheReq;
            _countOnlyCacheReq = countOnlyCacheReq;
            _textOnlyCacheReq = textOnlyCacheReq;
            _interactiveCond = interactiveCond;
            _allUsefulCond = allUsefulCond;
            _docCond = docCond;
            _uia = uia;
        }

        private const int MaxCachedHwnds = 32;

        private void PruneClosedHwndsLocked()
        {
            if (_lastByHwnd.Count == 0 && _refsByHwnd.Count == 0) return;
            HashSet<long> dead = null;
            foreach (long h in _lastByHwnd.Keys)
            {
                if (h == 0 || !NativeWin32.IsWindow(new IntPtr(h)))
                {
                    if (dead == null) dead = new HashSet<long>();
                    dead.Add(h);
                }
            }
            foreach (long h in _refsByHwnd.Keys)
            {
                if (h == 0 || !NativeWin32.IsWindow(new IntPtr(h)))
                {
                    if (dead == null) dead = new HashSet<long>();
                    dead.Add(h);
                }
            }
            if (dead != null)
            {
                foreach (long dh in dead)
                {
                    _lastByHwnd.Remove(dh);
                    _lastByHwndUtc.Remove(dh);
                    _refsByHwnd.Remove(dh);
                }
            }
            while (_lastByHwnd.Count > MaxCachedHwnds || _refsByHwnd.Count > MaxCachedHwnds)
            {
                ICollection<long> sourceKeys = _refsByHwnd.Count >= _lastByHwnd.Count
                    ? (ICollection<long>)_refsByHwnd.Keys
                    : (ICollection<long>)_lastByHwnd.Keys;
                long oldestH = 0;
                DateTime oldestTs = DateTime.MaxValue;
                foreach (long h in sourceKeys)
                {
                    DateTime ts;
                    if (!_lastByHwndUtc.TryGetValue(h, out ts)) ts = DateTime.MinValue;
                    if (ts <= oldestTs) { oldestTs = ts; oldestH = h; }
                }
                if (oldestH == 0) break;
                _lastByHwnd.Remove(oldestH);
                _lastByHwndUtc.Remove(oldestH);
                _refsByHwnd.Remove(oldestH);
            }
        }

        public void InvalidateCache(long hwnd)
        {
            lock (_sync)
            {
                if (hwnd != 0)
                {
                    _lastByHwndUtc.Remove(hwnd);
                    if (!NativeWin32.IsWindow(new IntPtr(hwnd)))
                    {
                        _lastByHwnd.Remove(hwnd);
                        _refsByHwnd.Remove(hwnd);
                    }
                }
                else
                {
                    _lastByHwndUtc.Clear();
                    PruneClosedHwndsLocked();
                }
            }
        }

        private static void ReleaseComSafe(object comObj)
        {
            if (comObj != null && Marshal.IsComObject(comObj))
            {
                try { Marshal.ReleaseComObject(comObj); } catch { }
            }
        }

        public bool ProbeBrowserPageReady(long hwnd, string expectedHost, out int docInteractiveCount)
        {
            docInteractiveCount = 0;
            if (hwnd == 0) return false;
            lock (_sync)
            {
                IUIAutomationElement root = null;
                IUIAutomationElement docRoot = null;
                IUIAutomationElementArray arr = null;
                try
                {
                    EnsureInit();
                    root = _uia.ElementFromHandle(new IntPtr(hwnd));
                    if (root == null) return false;
                    try { docRoot = root.FindFirstBuildCache(TreeScope.TreeScope_Descendants, _docCond, _docUrlCacheReq); }
                    catch { docRoot = root.FindFirst(TreeScope.TreeScope_Descendants, _docCond); }
                    if (docRoot == null) return false;

                    if (!string.IsNullOrEmpty(expectedHost))
                    {
                        string docUrl = GetCachedString(docRoot, UIA_ValueValuePropertyId);
                        if (string.IsNullOrEmpty(docUrl))
                        {
                            try
                            {
                                object v = docRoot.GetCurrentPropertyValue(UIA_ValueValuePropertyId);
                                docUrl = v as string ?? "";
                            }
                            catch { }
                        }
                        if (!string.IsNullOrEmpty(docUrl))
                        {
                            string lowUrl = docUrl.ToLowerInvariant();
                            if (lowUrl.StartsWith("chrome://", StringComparison.Ordinal) ||
                                lowUrl.StartsWith("edge://", StringComparison.Ordinal) ||
                                lowUrl.StartsWith("about:", StringComparison.Ordinal))
                                return false;
                            if (lowUrl.IndexOf(expectedHost, StringComparison.OrdinalIgnoreCase) < 0)
                                return false;
                        }
                    }

                    try { arr = docRoot.FindAllBuildCache(TreeScope.TreeScope_Subtree, _interactiveCond, _countOnlyCacheReq); }
                    catch { arr = docRoot.FindAll(TreeScope.TreeScope_Subtree, _interactiveCond); }
                    docInteractiveCount = arr != null ? arr.Length : 0;
                    return docInteractiveCount >= 6;
                }
                catch
                {
                    return false;
                }
                finally
                {
                    ReleaseComSafe(arr);
                    ReleaseComSafe(docRoot);
                    ReleaseComSafe(root);
                }
            }
        }

        public List<ElementInfo> GetFreshCachedElements(long hwnd, int maxAgeMs)
        {
            lock (_sync)
            {
                long key = hwnd != 0 ? hwnd : _lastObservedHwnd;
                if (key == 0) return null;
                DateTime ts;
                if (!_lastByHwndUtc.TryGetValue(key, out ts)) return null;
                if ((DateTime.UtcNow - ts).TotalMilliseconds > maxAgeMs) return null;
                List<ElementInfo> list;
                return _lastByHwnd.TryGetValue(key, out list) ? list : null;
            }
        }

        public List<ElementInfo> GetStrictCachedElements(long hwnd, int maxAgeMs)
        {
            if (hwnd == 0) return null;
            lock (_sync)
            {
                DateTime ts;
                if (maxAgeMs > 0)
                {
                    if (!_lastByHwndUtc.TryGetValue(hwnd, out ts)) return null;
                    if ((DateTime.UtcNow - ts).TotalMilliseconds > maxAgeMs) return null;
                }
                List<ElementInfo> list;
                return _lastByHwnd.TryGetValue(hwnd, out list) ? list : null;
            }
        }

        public List<ElementInfo> GetCachedElements(long hwnd)
        {
            lock (_sync)
            {
                List<ElementInfo> list;
                if (hwnd != 0)
                    return _lastByHwnd.TryGetValue(hwnd, out list) ? list : null;
                if (_lastObservedHwnd != 0 && _lastByHwnd.TryGetValue(_lastObservedHwnd, out list)) return list;
                return null;
            }
        }

        public static string NormalizeElementRef(string raw)
        {
            if (string.IsNullOrEmpty(raw)) return "";
            return raw.Trim().TrimStart('@', '[', '#').TrimEnd(']').Trim();
        }

        public static bool IsExplicitElementRefToken(string tok)
        {
            if (string.IsNullOrEmpty(tok)) return false;
            string s = tok.Trim();
            if (s.Length < 2) return false;
            if (s[0] == '@')
            {
                string rest = s.Substring(1);
                if (rest.Length >= 2 && (rest[0] == 'e' || rest[0] == 'E' || rest[0] == 'o' || rest[0] == 'O'))
                {
                    int dummy;
                    return int.TryParse(rest.Substring(1), NumberStyles.None, CultureInfo.InvariantCulture, out dummy) && dummy > 0;
                }
                int nOnly;
                return int.TryParse(rest, NumberStyles.None, CultureInfo.InvariantCulture, out nOnly) && nOnly > 0;
            }
            if ((s[0] == 'e' || s[0] == 'E') && s.Length >= 2 && char.IsDigit(s[1]))
            {
                int n;
                return int.TryParse(s.Substring(1), NumberStyles.None, CultureInfo.InvariantCulture, out n) && n > 0;
            }
            return false;
        }

        public ElementInfo ResolveCachedId(string id)
        {
            return ResolveCachedRef(0, id);
        }

        public ElementInfo ResolveCachedRef(long hwnd, string rawId)
        {
            string key = NormalizeElementRef(rawId);
            if (key.Length == 0) return null;
            string altKey = (key.Length >= 2 && (key[0] == 'e' || key[0] == 'E') && char.IsDigit(key[1]))
                ? key.Substring(1)
                : (char.IsDigit(key[0]) ? ("e" + key) : null);
            lock (_sync)
            {
                Dictionary<string, ElementInfo> hMap;
                ElementInfo el;
                if (hwnd != 0)
                {
                    // Strict per-HWND isolation: never fall back to global _idIndex when a target hwnd is specified
                    // (prevents clicking a stale element from a completely different window!).
                    if (_refsByHwnd.TryGetValue(hwnd, out hMap) && hMap != null)
                    {
                        if (hMap.TryGetValue(key, out el)) return el;
                        if (altKey != null && hMap.TryGetValue(altKey, out el)) return el;
                    }
                    return null;
                }
                if (_idIndex.TryGetValue(key, out el)) return el;
                if (altKey != null && _idIndex.TryGetValue(altKey, out el)) return el;
                if (_lastObservedHwnd != 0 && _refsByHwnd.TryGetValue(_lastObservedHwnd, out hMap) && hMap != null)
                {
                    if (hMap.TryGetValue(key, out el)) return el;
                    if (altKey != null && hMap.TryGetValue(altKey, out el)) return el;
                }
                return null;
            }
        }

        private static void RemoveStaleOcrKeys(Dictionary<string, ElementInfo> map)
        {
            if (map == null || map.Count == 0) return;
            List<string> staleOcr = new List<string>();
            foreach (string k in map.Keys)
            {
                if (k.Length >= 2 && (k[0] == 'O' || k[0] == 'o') && char.IsDigit(k[1]))
                    staleOcr.Add(k);
            }
            for (int s = 0; s < staleOcr.Count; s++) map.Remove(staleOcr[s]);
        }

        public List<ElementInfo> RegisterOcrElements(long hwnd, List<OcrItem> ocrItems)
        {
            List<ElementInfo> created = new List<ElementInfo>(ocrItems != null ? ocrItems.Count : 0);
            if (ocrItems == null || ocrItems.Count == 0) return created;
            lock (_sync)
            {
                Dictionary<string, ElementInfo> hMap = null;
                if (hwnd != 0)
                {
                    PruneClosedHwndsLocked();
                    if (!_refsByHwnd.TryGetValue(hwnd, out hMap) || hMap == null)
                    {
                        hMap = new Dictionary<string, ElementInfo>(StringComparer.OrdinalIgnoreCase);
                        _refsByHwnd[hwnd] = hMap;
                    }
                    RemoveStaleOcrKeys(hMap);
                    _lastByHwndUtc[hwnd] = DateTime.UtcNow;
                }

                bool updateGlobal = (hwnd == 0 || hwnd == _lastObservedHwnd || _lastObservedHwnd == 0);
                if (updateGlobal)
                {
                    RemoveStaleOcrKeys(_idIndex);
                    if (hwnd != 0) _lastObservedHwnd = hwnd;
                }

                for (int i = 0; i < ocrItems.Count; i++)
                {
                    OcrItem o = ocrItems[i];
                    ElementInfo el = new ElementInfo();
                    el.Id = "O" + o.Index.ToString(CultureInfo.InvariantCulture);
                    el.Ref = el.Id;
                    el.ControlTypeId = 50020;
                    el.ShortType = "OCR";
                    el.Name = o.Text;
                    el.Left = o.Left;
                    el.Top = o.Top;
                    el.Right = o.Right;
                    el.Bottom = o.Bottom;
                    el.Cx = o.Cx;
                    el.Cy = o.Cy;
                    el.IsInteractive = true;
                    if (hMap != null) hMap[el.Id] = el;
                    if (updateGlobal) _idIndex[el.Id] = el;
                    created.Add(el);
                }
            }
            return created;
        }

        public ObserveResult Observe(WindowInfo win, string mode, bool diff, int maxElements, bool autoOcrFallback, string engine)
        {
            return Observe(win, mode, diff, maxElements, autoOcrFallback, engine, null);
        }

        public ObserveResult Observe(WindowInfo win, string mode, bool diff, int maxElements, bool autoOcrFallback, string engine, string filter)
        {
            return Observe(win, mode, diff, maxElements, autoOcrFallback, engine, filter, false);
        }

        public ObserveResult Observe(WindowInfo win, string mode, bool diff, int maxElements, bool autoOcrFallback, string engine, string filter, bool sampleColors)
        {
            return Observe(win, mode, diff, maxElements, autoOcrFallback, engine, filter, sampleColors, false);
        }

        public ObserveResult Observe(WindowInfo win, string mode, bool diff, int maxElements, bool autoOcrFallback, string engine, string filter, bool sampleColors, bool skipFullDsl)
        {
            if (win == null) throw new InvalidOperationException("No target window found");
            if (maxElements <= 0) maxElements = 180;
            string eng = (engine ?? "auto").ToLowerInvariant();

            List<ElementInfo> collected = null;
            int interactiveCount = 0;
            string usedEngine = "UIA3";

            // Run 0.5ms Win32Fast scan BEFORE acquiring UIA COM lock so native Win32 windows never stall on background COM calls!
            if (eng != "uia3")
            {
                int w32Inter;
                List<ElementInfo> w32List = NativeWin32.TryWin32FastObserve(win, maxElements, out w32Inter);
                if (w32Inter >= 4 || eng == "win32")
                {
                    collected = w32List;
                    interactiveCount = w32Inter;
                    usedEngine = "Win32Fast";
                }
            }

            lock (_sync)
            {
                if (collected == null)
                {
                    collected = new List<ElementInfo>();
                    EnsureInit();
                    IUIAutomationElement root = _uia.ElementFromHandle(new IntPtr(win.Hwnd));
                    if (root == null) throw new InvalidOperationException("ElementFromHandle returned null");
                    List<IUIAutomationElement> orderedRaw = new List<IUIAutomationElement>(Math.Min(maxElements * 2 + 16, 640));
                    IUIAutomationElement docRoot = null;
                    IUIAutomationElementArray docArr = null;
                    IUIAutomationElementArray arr = null;
                    try
                    {
                    bool interactiveOnly = string.Equals(mode, "interactive_only", StringComparison.OrdinalIgnoreCase) ||
                                           string.Equals(mode, "document_only", StringComparison.OrdinalIgnoreCase);
                    bool documentOnly = string.Equals(mode, "document_only", StringComparison.OrdinalIgnoreCase);
                    IUIAutomationCondition cond = interactiveOnly ? _interactiveCond : _allUsefulCond;

                    string lowProc = (win.ProcessName ?? "").ToLowerInvariant();
                    bool isWebBrowser = lowProc.Contains("chrome") || lowProc.Contains("msedge") ||
                                        lowProc == "browser" ||
                                        lowProc.Contains("brave") || lowProc.Contains("opera") ||
                                        lowProc.Contains("vivaldi") || lowProc.Contains("firefox");
                    bool isBrowserOrElectron = isWebBrowser ||
                                               lowProc.Contains("telegram") || lowProc.Contains("ayugram") ||
                                               lowProc.Contains("discord") || lowProc.Contains("vesktop") ||
                                               lowProc.Contains("code") || lowProc.Contains("antigravity") ||
                                               lowProc.Contains("obsidian") || lowProc.Contains("notion") ||
                                               lowProc.Contains("slack") || lowProc.Contains("spotify");

                    // Single-Walk Document-First strategy for Chromium/Firefox browsers (eliminates redundant 2x full-DOM COM walk!):
                    bool walkedDocument = false;
                    if (isWebBrowser)
                    {
                        try
                        {
                            docRoot = root.FindFirst(TreeScope.TreeScope_Descendants, _docCond);
                            if (docRoot == null)
                            {
                                NativeWin32.WakeAccessibility(new IntPtr(win.Hwnd));
                                System.Threading.Thread.Sleep(10);
                                docRoot = root.FindFirst(TreeScope.TreeScope_Descendants, _docCond);
                            }
                            if (docRoot != null)
                            {
                                docArr = docRoot.FindAllBuildCache(TreeScope.TreeScope_Subtree, cond, _cacheReq);
                                int docLen = docArr != null ? docArr.Length : 0;
                                if (docLen < 4)
                                {
                                    if (docArr != null && Marshal.IsComObject(docArr)) { try { Marshal.ReleaseComObject(docArr); } catch { } docArr = null; }
                                    NativeWin32.WakeAccessibility(new IntPtr(win.Hwnd));
                                    docArr = docRoot.FindAllBuildCache(TreeScope.TreeScope_Subtree, cond, _cacheReq);
                                    docLen = docArr != null ? docArr.Length : 0;
                                }
                                if (docLen >= 4)
                                {
                                    walkedDocument = true;
                                    if (!documentOnly)
                                    {
                                        try
                                        {
                                            // Bounded chrome-only BFS skipping Document (50030) subtrees so we NEVER walk the browser DOM twice!
                                            double dpiScale = NativeWin32.GetWindowDpiSafe(new IntPtr(win.Hwnd)) / 96.0;
                                            int chromeMaxY = win.Top + (int)Math.Round(135.0 * dpiScale);
                                            CollectBrowserChromeSkippingDocument(root, chromeMaxY, 8, orderedRaw);
                                        }
                                        catch { }
                                    }
                                    for (int d = 0; d < docLen && orderedRaw.Count < maxElements * 3; d++)
                                    {
                                        IUIAutomationElement de = docArr.GetElement(d);
                                        if (de != null) orderedRaw.Add(de);
                                    }
                                }
                            }
                        }
                        catch { }
                    }

                    if (!walkedDocument)
                    {
                        arr = root.FindAllBuildCache(TreeScope.TreeScope_Subtree, cond, _cacheReq);
                        int len = arr != null ? arr.Length : 0;
                        if (isBrowserOrElectron && len < 6)
                        {
                            if (arr != null && Marshal.IsComObject(arr)) { try { Marshal.ReleaseComObject(arr); } catch { } arr = null; }
                            NativeWin32.WakeAccessibility(new IntPtr(win.Hwnd));
                            arr = root.FindAllBuildCache(TreeScope.TreeScope_Subtree, cond, _cacheReq);
                            len = arr != null ? arr.Length : 0;
                        }
                        for (int i = 0; i < len && orderedRaw.Count < maxElements * 3; i++)
                        {
                            IUIAutomationElement el0 = arr.GetElement(i);
                            if (el0 != null) orderedRaw.Add(el0);
                        }
                    }

                    // Also inspect visible same-PID popup HWNDs (context menus, ComboLBox, WinUI Xaml_WindowedPopupClass, PopupHost)
                    List<IntPtr> popupHwnds = new List<IntPtr>();
                    if (win.Pid > 0)
                    {
                        NativeWin32.EnumWindows(delegate (IntPtr ph, IntPtr lp)
                        {
                            if (popupHwnds.Count >= 4) return false;
                            if (ph.ToInt64() == win.Hwnd || !NativeWin32.IsWindowVisible(ph)) return true;
                            int ppid;
                            NativeWin32.GetWindowThreadProcessId(ph, out ppid);
                            if (ppid != win.Pid) return true;
                            StringBuilder sbCls = new StringBuilder(96);
                            NativeWin32.GetClassName(ph, sbCls, sbCls.Capacity);
                            string pCls = sbCls.ToString();
                            if (pCls == "#32768" || pCls == "ComboLBox" ||
                                pCls.IndexOf("Popup", StringComparison.OrdinalIgnoreCase) >= 0 ||
                                pCls.IndexOf("DropDown", StringComparison.OrdinalIgnoreCase) >= 0)
                            {
                                popupHwnds.Add(ph);
                            }
                            return true;
                        }, IntPtr.Zero);
                    }
                    bool hasPopups = popupHwnds.Count > 0;
                    for (int pIdx = 0; pIdx < popupHwnds.Count && orderedRaw.Count < maxElements * 3; pIdx++)
                    {
                        IUIAutomationElement pRoot = null;
                        IUIAutomationElementArray pArr = null;
                        try
                        {
                            pRoot = _uia.ElementFromHandle(popupHwnds[pIdx]);
                            if (pRoot != null)
                            {
                                pArr = pRoot.FindAllBuildCache(TreeScope.TreeScope_Subtree, cond, _cacheReq);
                                int pLen = pArr != null ? pArr.Length : 0;
                                for (int k = 0; k < pLen && orderedRaw.Count < maxElements * 3; k++)
                                {
                                    IUIAutomationElement pel = pArr.GetElement(k);
                                    if (pel != null) orderedRaw.Add(pel);
                                }
                            }
                        }
                        catch { }
                        finally
                        {
                            if (pArr != null && Marshal.IsComObject(pArr)) { try { Marshal.ReleaseComObject(pArr); } catch { } }
                            if (pRoot != null && Marshal.IsComObject(pRoot)) { try { Marshal.ReleaseComObject(pRoot); } catch { } }
                        }
                    }

                    // Prioritize interactive controls ahead of static Txt labels when capping at maxElements
                    List<ElementInfo> interBucket = new List<ElementInfo>();
                    List<ElementInfo> txtBucket = new List<ElementInfo>();
                    HashSet<string> dedup = new HashSet<string>(StringComparer.Ordinal);
                    HashSet<string> webNearDedup = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                    for (int i = 0; i < orderedRaw.Count && interBucket.Count < maxElements; i++)
                    {
                        IUIAutomationElement el = orderedRaw[i];
                        if (el == null) continue;

                        int ct = el.CachedControlType;
                        bool isTxt = (ct == 50020);
                        bool isLink = (ct == 50005);
                        bool isPwd = GetCachedBool(el, UIA_IsPasswordPropertyId);
                        string rawNameFull = el.CachedName ?? "";
                        string rawAutoIdFull = el.CachedAutomationId ?? "";
                        string name = SanitizeText(rawNameFull, 80);
                        string autoId = SanitizeText(rawAutoIdFull, 48);

                        if (isTxt && string.IsNullOrEmpty(name))
                            continue;

                        tagRECT rc = el.CachedBoundingRectangle;
                        int w = rc.right - rc.left;
                        int h = rc.bottom - rc.top;
                        if (w <= 1 || h <= 1) continue;
                        if (!hasPopups && (rc.right < win.Left - 10 || rc.bottom < win.Top - 10 ||
                            rc.left > win.Right + 10 || rc.top > win.Bottom + 10))
                            continue;

                        bool canInv = GetCachedBool(el, UIA_IsInvokePatternAvailablePropertyId);
                        bool canVal = !isTxt && !isLink && GetCachedBool(el, UIA_IsValuePatternAvailablePropertyId);
                        bool canRng = !isTxt && !isLink && GetCachedBool(el, UIA_IsRangeValuePatternAvailablePropertyId);
                        bool canTog = !isTxt && !isLink && GetCachedBool(el, UIA_IsTogglePatternAvailablePropertyId);
                        bool canSel = !isTxt && !isLink && GetCachedBool(el, UIA_IsSelectionItemPatternAvailablePropertyId);
                        bool canExp = !isTxt && !isLink && GetCachedBool(el, UIA_IsExpandCollapsePatternAvailablePropertyId);
                        bool canScrItem = GetCachedBool(el, UIA_IsScrollItemPatternAvailablePropertyId);
                        string val = isPwd ? "[REDACTED]" : (canVal ? SanitizeText(GetCachedString(el, UIA_ValueValuePropertyId), 64) : "");

                        if (!isTxt && string.IsNullOrEmpty(name) && string.IsNullOrEmpty(autoId) && string.IsNullOrEmpty(val) && !canInv && !canVal && !canRng && !canTog)
                            continue;

                        int cx = (rc.left + rc.right) / 2;
                        int cy = (rc.top + rc.bottom) / 2;
                        if (isWebBrowser && !string.IsNullOrEmpty(name))
                        {
                            // Collapse nested <a><span>Label</span></a> wrappers at the exact same screen spot
                            string nearKey = name + "@" + (cx / 8).ToString(CultureInfo.InvariantCulture) + "," + (cy / 8).ToString(CultureInfo.InvariantCulture);
                            if (!webNearDedup.Add(nearKey)) continue;
                        }

                        ElementInfo info = new ElementInfo();
                        try { info.NativeHwnd = el.CachedNativeWindowHandle.ToInt64(); } catch { info.NativeHwnd = 0; }
                        info.ControlTypeId = ct;
                        info.ShortType = ShortTypeName(ct);
                        info.Name = name;
                        info.RawName = rawNameFull;
                        info.AutomationId = autoId;
                        info.RawAutomationId = rawAutoIdFull;
                        info.Value = val;
                        info.IsPassword = isPwd;
                        info.ToggleState = canTog ? GetCachedInt(el, UIA_ToggleToggleStatePropertyId, -1) : -1;
                        info.Left = rc.left;
                        info.Top = rc.top;
                        info.Right = rc.right;
                        info.Bottom = rc.bottom;
                        info.Cx = cx;
                        info.Cy = cy;
                        info.RuntimeId = GetCachedIntArray(el, UIA_RuntimeIdPropertyId);
                        info.IsInteractive = !isTxt;
                        info.CanInvoke = canInv;
                        info.CanValue = canVal;
                        info.CanRangeValue = canRng;
                        info.CanToggle = canTog;
                        info.CanSelect = canSel;
                        info.CanExpand = canExp;
                        info.CanScrollItem = canScrItem;
                        info.PatternsTag = BuildPatternTag(info);
                        info.Signature = info.ShortType + "|" + info.Name + "|" + info.AutomationId + "|" + info.Value + "|" + info.ToggleState + "|" + info.Cx + "," + info.Cy;
                        if (!dedup.Add(info.Signature)) continue;

                        if (info.IsInteractive) interBucket.Add(info);
                        else if (txtBucket.Count < maxElements) txtBucket.Add(info);
                    }

                    int seq = 1;
                    for (int i = 0; i < interBucket.Count && collected.Count < maxElements; i++)
                    {
                        interBucket[i].Id = (seq++).ToString(CultureInfo.InvariantCulture);
                        interactiveCount++;
                        collected.Add(interBucket[i]);
                    }
                    for (int i = 0; i < txtBucket.Count && collected.Count < maxElements; i++)
                    {
                        txtBucket[i].Id = (seq++).ToString(CultureInfo.InvariantCulture);
                        collected.Add(txtBucket[i]);
                    }
                    }
                    finally
                    {
                        for (int r = 0; r < orderedRaw.Count; r++)
                        {
                            if (orderedRaw[r] != null && Marshal.IsComObject(orderedRaw[r])) { try { Marshal.ReleaseComObject(orderedRaw[r]); } catch { } }
                        }
                        if (arr != null && Marshal.IsComObject(arr)) { try { Marshal.ReleaseComObject(arr); } catch { } }
                        if (docArr != null && Marshal.IsComObject(docArr)) { try { Marshal.ReleaseComObject(docArr); } catch { } }
                        if (docRoot != null && Marshal.IsComObject(docRoot)) { try { Marshal.ReleaseComObject(docRoot); } catch { } }
                        if (root != null && Marshal.IsComObject(root)) { try { Marshal.ReleaseComObject(root); } catch { } }
                    }
                }

                if (sampleColors && collected != null && collected.Count > 0)
                {
                    try { SampleElementColors(win.Hwnd, collected); }
                    catch { }
                }

                // Update ID lookup cache with fresh timestamp
                List<ElementInfo> prevList;
                _lastByHwnd.TryGetValue(win.Hwnd, out prevList);
                _lastByHwnd[win.Hwnd] = collected;
                _lastByHwndUtc[win.Hwnd] = DateTime.UtcNow;
                _lastObservedHwnd = win.Hwnd;
                // Ensure every element has a sequential Ref ("e1", "e2", ...) and update per-HWND bounded ref cache
                Dictionary<string, ElementInfo> hwndRefs = new Dictionary<string, ElementInfo>(StringComparer.OrdinalIgnoreCase);
                _idIndex.Clear();
                for (int i = 0; i < collected.Count; i++)
                {
                    ElementInfo ce = collected[i];
                    if (string.IsNullOrEmpty(ce.Id)) ce.Id = (i + 1).ToString(CultureInfo.InvariantCulture);
                    if (string.IsNullOrEmpty(ce.Ref))
                        ce.Ref = char.IsDigit(ce.Id[0]) ? ("e" + ce.Id) : ce.Id;
                    _idIndex[ce.Id] = ce;
                    _idIndex[ce.Ref] = ce;
                    hwndRefs[ce.Id] = ce;
                    hwndRefs[ce.Ref] = ce;
                }
                _refsByHwnd[win.Hwnd] = hwndRefs;
                if (_lastByHwnd.Count > MaxCachedHwnds) PruneClosedHwndsLocked();

                ObserveResult res = new ObserveResult();
                res.Hwnd = win.Hwnd;
                res.WindowTitle = win.Title;
                res.ProcessName = win.ProcessName;
                res.EngineUsed = usedEngine;
                res.WinLeft = win.Left;
                res.WinTop = win.Top;
                res.WinWidth = win.Right - win.Left;
                res.WinHeight = win.Bottom - win.Top;
                res.TotalElements = collected.Count;
                res.InteractiveCount = interactiveCount;
                res.Elements = collected;

                if (autoOcrFallback && interactiveCount < 4)
                {
                    int ox, oy;
                    using (System.Drawing.Bitmap bmp = ScreenCapture.CaptureWindowOrRegion(win.Hwnd, out ox, out oy))
                    {
                        string usedLang;
                        bool dummyOcrHit;
                        List<OcrItem> ocrItems = WinRtOcr.RecognizeBitmapCached(bmp, win.Hwnd, ox, oy, "ru", out usedLang, out dummyOcrHit);
                        if (ocrItems.Count > 0)
                        {
                            res.UsedOcrFallback = true;
                            res.OcrItems = ocrItems;
                            RegisterOcrElements(win.Hwnd, ocrItems);
                        }
                    }
                }

                if (diff && prevList != null)
                {
                    res.IsDiff = true;
                    res.TextDsl = FormatDiffDsl(res, prevList, filter);
                }
                else
                {
                    res.IsDiff = false;
                    res.TextDsl = skipFullDsl ? null : FormatFullDsl(res, filter);
                }
                return res;
            }
        }

        private static unsafe void SampleElementColors(long hwnd, List<ElementInfo> collected)
        {
            int ox, oy;
            using (System.Drawing.Bitmap bmp = ScreenCapture.CaptureWindowOrRegion(hwnd, out ox, out oy))
            {
                int bw = bmp.Width;
                int bh = bmp.Height;
                System.Drawing.Imaging.PixelFormat pf = bmp.PixelFormat;
                int bpp;
                System.Drawing.Imaging.PixelFormat lockFmt;
                if (pf == System.Drawing.Imaging.PixelFormat.Format24bppRgb)
                {
                    lockFmt = pf; bpp = 3;
                }
                else if (pf == System.Drawing.Imaging.PixelFormat.Format32bppArgb ||
                         pf == System.Drawing.Imaging.PixelFormat.Format32bppPArgb ||
                         pf == System.Drawing.Imaging.PixelFormat.Format32bppRgb)
                {
                    lockFmt = pf; bpp = 4;
                }
                else
                {
                    lockFmt = System.Drawing.Imaging.PixelFormat.Format32bppArgb; bpp = 4;
                }
                System.Drawing.Imaging.BitmapData bd = bmp.LockBits(
                    new System.Drawing.Rectangle(0, 0, bw, bh),
                    System.Drawing.Imaging.ImageLockMode.ReadOnly,
                    lockFmt);
                try
                {
                    byte* basePtr = (byte*)bd.Scan0.ToPointer();
                    int stride = bd.Stride;
                    for (int i = 0; i < collected.Count; i++)
                    {
                        ElementInfo ei = collected[i];
                        int ew = Math.Max(1, ei.Right - ei.Left);
                        int eh = Math.Max(1, ei.Bottom - ei.Top);
                        int dy = Math.Min(8, Math.Max(4, eh / 7));
                        int dx = Math.Min(10, Math.Max(4, ew / 6));
                        int p0x = ei.Cx - ox, p0y = (ei.Top + dy) - oy;
                        int p1x = ei.Cx - ox, p1y = (ei.Bottom - dy) - oy;
                        int p2x = (ei.Left + dx) - ox, p2y = ei.Cy - oy;
                        bool hasColor = false;
                        int bestR = 0, bestG = 0, bestB = 0;
                        int bestScore = -1;
                        for (int p = 0; p < 3; p++)
                        {
                            int px = (p == 0) ? p0x : ((p == 1) ? p1x : p2x);
                            int py = (p == 0) ? p0y : ((p == 1) ? p1y : p2y);
                            if (px < 0 || px >= bw || py < 0 || py >= bh) continue;
                            byte* ptr = basePtr + py * stride + px * bpp;
                            int b = ptr[0];
                            int g = ptr[1];
                            int r = ptr[2];
                            int maxC = r > g ? (r > b ? r : b) : (g > b ? g : b);
                            int minC = r < g ? (r < b ? r : b) : (g < b ? g : b);
                            int lum = (r * 77 + g * 150 + b * 29) >> 8;
                            int score = (maxC - minC) * 3 + (255 - lum);
                            if (!hasColor || score > bestScore)
                            {
                                hasColor = true;
                                bestR = r; bestG = g; bestB = b;
                                bestScore = score;
                            }
                        }
                        if (hasColor)
                        {
                            string cname = ClassifySimpleColor(bestR, bestG, bestB);
                            ei.BgHex = cname;
                            ei.Signature = ei.Signature + "|" + cname;
                        }
                    }
                }
                finally
                {
                    bmp.UnlockBits(bd);
                }
            }
        }

        public static string FormatFullDslPublic(ObserveResult res, string filter)
        {
            return FormatFullDsl(res, filter);
        }

        public static ObserveResult CloneWithoutDsl(ObserveResult src)
        {
            if (src == null) return null;
            ObserveResult copy = new ObserveResult();
            copy.Hwnd = src.Hwnd;
            copy.WindowTitle = src.WindowTitle;
            copy.ProcessName = src.ProcessName;
            copy.EngineUsed = src.EngineUsed;
            copy.WinLeft = src.WinLeft;
            copy.WinTop = src.WinTop;
            copy.WinWidth = src.WinWidth;
            copy.WinHeight = src.WinHeight;
            copy.TotalElements = src.TotalElements;
            copy.InteractiveCount = src.InteractiveCount;
            copy.UsedOcrFallback = src.UsedOcrFallback;
            copy.IsDiff = false;
            copy.TextDsl = null;
            copy.Elements = src.Elements;
            copy.OcrItems = src.OcrItems;
            return copy;
        }

        public static ObserveResult CloneWithFilteredFullDsl(ObserveResult src, string filter)
        {
            ObserveResult copy = CloneWithoutDsl(src);
            if (copy != null) copy.TextDsl = FormatFullDsl(copy, filter);
            return copy;
        }

        private static readonly string[][] UiSynonymPairs = new string[][]
        {
            new string[] { "поиск", "search", "найти", "find" },
            new string[] { "закрыть", "close" },
            new string[] { "открыть", "open" },
            new string[] { "сохранить как", "save as" },
            new string[] { "сохранить", "save" },
            new string[] { "отмена", "отменить", "cancel" },
            new string[] { "принять", "согласен", "принять все", "accept", "accept all", "agree" },
            new string[] { "далее", "продолжить", "next", "continue" },
            new string[] { "назад", "back" },
            new string[] { "готово", "done", "finish" },
            new string[] { "настройки", "параметры", "settings", "options", "preferences" },
            new string[] { "файл", "file" },
            new string[] { "правка", "изменить", "edit" },
            new string[] { "вид", "view" },
            new string[] { "вставить", "paste" },
            new string[] { "копировать", "copy" },
            new string[] { "вырезать", "cut" },
            new string[] { "удалить", "delete", "remove" },
            new string[] { "отправить", "send", "submit" },
            new string[] { "войти", "вход", "sign in", "log in", "login" },
            new string[] { "воспроизвести", "играть", "в игру", "play" },
            new string[] { "одиночная игра", "одиночная", "singleplayer", "single player" },
            new string[] { "сетевая игра", "мультиплеер", "multiplayer" },
            new string[] { "создать новый мир", "создать мир", "create new world", "create world" },
            new string[] { "играть в выбранном мире", "запустить мир", "play selected world" },
            new string[] { "вернуться к игре", "продолжить игру", "back to game", "resume" },
            new string[] { "пауза", "приостановить", "pause" },
            new string[] { "пропустить", "skip" },
            new string[] { "разрешить", "allow" },
            new string[] { "ок", "ok", "okay" },
            new string[] { "да", "yes" },
            new string[] { "нет", "no" },
            new string[] { "создать", "новый", "новая вкладка", "new", "new tab" },
            new string[] { "добавить", "add" },
            new string[] { "обновить", "refresh", "reload" },
            new string[] { "загрузки", "downloads" },
            new string[] { "рабочий стол", "desktop" },
            new string[] { "документы", "documents" },
            new string[] { "кисти", "brushes", "brush" },
            new string[] { "размер", "толщина", "size", "thickness" },
            new string[] { "черный", "чёрный", "black" },
            new string[] { "белый", "white" },
            new string[] { "плюс", "сложение", "plus", "add" },
            new string[] { "минус", "вычитание", "minus", "subtract" },
            new string[] { "равно", "equals", "=" },
            new string[] { "умножить на", "умножение", "multiply by" },
            new string[] { "разделить на", "деление", "divide by" },
            new string[] { "очистить", "сброс", "clear", "reset" },
            new string[] { "нравится", "лайк", "like" },
            new string[] { "подписаться", "оформить подписку", "subscribe" },
            new string[] { "комментарии", "комментарий", "comments", "comment" },
            new string[] { "поделиться", "share" },
            new string[] { "написать", "сообщение", "message" },
            new string[] { "отклонить", "отказаться", "reject", "decline" },
            new string[] { "выход", "выйти", "log out", "sign out", "logout", "exit" },
            new string[] { "полноэкранный", "во весь экран", "fullscreen", "full screen" },
            new string[] { "отключить звук", "без звука", "mute" },
            new string[] { "включить звук", "unmute" },
            new string[] { "следующее", "следующий", "next" },
            new string[] { "предыдущее", "предыдущий", "previous", "prev" },
            new string[] { "скачать", "загрузить", "download" },
            new string[] { "прикрепить", "attach" },
            new string[] { "ответить", "reply" },
            new string[] { "переслать", "forward" }
        };

        public static List<string> ExpandUiSynonyms(string query)
        {
            List<string> variants = new List<string>();
            if (string.IsNullOrEmpty(query)) return variants;
            string[] rawParts = query.Split(new char[] { '|' }, StringSplitOptions.RemoveEmptyEntries);
            for (int p = 0; p < rawParts.Length; p++)
            {
                string q = rawParts[p].Trim().ToLowerInvariant();
                if (q.Length == 0) continue;
                if (!variants.Contains(q)) variants.Add(q);
                string qYo = q.Replace('ё', 'е');
                if (qYo != q && !variants.Contains(qYo)) variants.Add(qYo);

                for (int i = 0; i < UiSynonymPairs.Length; i++)
                {
                    string[] grp = UiSynonymPairs[i];
                    bool hit = false;
                    for (int j = 0; j < grp.Length; j++)
                    {
                        if (grp[j] == q || grp[j] == qYo) { hit = true; break; }
                    }
                    if (hit)
                    {
                        for (int j = 0; j < grp.Length; j++)
                        {
                            if (!variants.Contains(grp[j])) variants.Add(grp[j]);
                        }
                    }
                }
            }
            return variants;
        }

        private static bool StringHasLatin(string s)
        {
            if (string.IsNullOrEmpty(s)) return false;
            for (int j = 0; j < s.Length; j++)
            {
                char c = s[j];
                if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z')) return true;
            }
            return false;
        }

        private static bool StringHasCyrillic(string s)
        {
            if (string.IsNullOrEmpty(s)) return false;
            for (int j = 0; j < s.Length; j++)
            {
                char c = s[j];
                if ((c >= '\u0400' && c <= '\u04FF') || c == 'ё' || c == 'Ё') return true;
            }
            return false;
        }

        private static bool ContainsLatinLetters(List<string> queries)
        {
            if (queries == null) return false;
            for (int i = 0; i < queries.Count; i++)
            {
                if (StringHasLatin(queries[i])) return true;
            }
            return false;
        }

        private static bool ContainsCyrillicLetters(List<string> queries)
        {
            if (queries == null) return false;
            for (int i = 0; i < queries.Count; i++)
            {
                if (StringHasCyrillic(queries[i])) return true;
            }
            return false;
        }

        public ElementInfo FindByLiveOcr(WindowInfo win, string query, bool expandSynonyms)
        {
            return FindByLiveOcr(win, query, expandSynonyms, false);
        }

        public ElementInfo FindByLiveOcr(WindowInfo win, string query, bool expandSynonyms, bool isWaitPoll)
        {
            if (string.IsNullOrEmpty(query)) return null;
            List<string> queries = expandSynonyms
                ? ExpandUiSynonyms(query)
                : new List<string>(query.ToLowerInvariant().Split(new char[] { '|' }, StringSplitOptions.RemoveEmptyEntries));
            for (int i = 0; i < queries.Count; i++) queries[i] = queries[i].Trim();

            bool rawLat = StringHasLatin(query);
            bool rawCyr = StringHasCyrillic(query);
            // Script-aware priority: pure-Latin queries run en-US first (avoids 108ms wasted RU OCR pass!)
            string primaryLang = (rawLat && !rawCyr) ? "en-US" : "ru";
            string secondaryLang = (primaryLang == "en-US") ? "ru" : "en-US";
            bool allowSecondary = (primaryLang == "en-US")
                ? (isWaitPoll ? rawCyr : ContainsCyrillicLetters(queries))
                : (isWaitPoll ? rawLat : ContainsLatinLetters(queries));

            long targetHwnd = win != null ? win.Hwnd : 0;
            int ox, oy;
            using (System.Drawing.Bitmap bmp = ScreenCapture.CaptureWindowOrRegion(targetHwnd, out ox, out oy))
            {
                string usedLang;
                bool dummyHit1;
                // RecognizeBitmapCached hashes the exact full-frame 128-bit pixel content, so it is 100% safe during wait polling
                // (skips ~100ms WinRT OCR when the frame hasn't changed, runs fresh OCR on even a 1px change).
                List<OcrItem> ocrItems = WinRtOcr.RecognizeBitmapCached(bmp, targetHwnd, ox, oy, primaryLang, out usedLang, out dummyHit1);
                if (ocrItems != null && ocrItems.Count > 0)
                {
                    List<ElementInfo> ocrEls = RegisterOcrElements(targetHwnd, ocrItems);
                    ElementInfo firstHit = MatchByQueries(ocrEls, queries, false);
                    if (firstHit != null) return firstHit;
                }

                // Bilingual fallback (reuses same Bitmap + exact 128-bit pixel hash cache)
                if (allowSecondary && !string.Equals(usedLang, secondaryLang, StringComparison.OrdinalIgnoreCase))
                {
                    string secLangUsed;
                    bool dummyHit2;
                    List<OcrItem> secItems = WinRtOcr.RecognizeBitmapCached(bmp, targetHwnd, ox, oy, secondaryLang, out secLangUsed, out dummyHit2);
                    if (secItems != null && secItems.Count > 0)
                    {
                        List<ElementInfo> secEls = RegisterOcrElements(targetHwnd, secItems);
                        return MatchByQueries(secEls, queries, false);
                    }
                }
                return null;
            }
        }

        public ElementInfo FindCachedOrObserveByName(WindowInfo win, string nameQuery)
        {
            string stage;
            return FindSelfHealingByName(win, nameQuery, true, out stage);
        }

        public ElementInfo FindSelfHealingByName(WindowInfo win, string nameQuery, bool allowOcrFallback, out string healStage)
        {
            healStage = "none";
            if (string.IsNullOrEmpty(nameQuery)) return null;
            PcConfigState cfg = PcConfig.Current;
            List<string> queries = cfg.SelfHealSynonyms
                ? ExpandUiSynonyms(nameQuery)
                : new List<string>(new string[] { nameQuery.Trim().ToLowerInvariant() });
            if (queries.Count == 0 || string.IsNullOrEmpty(queries[0])) return null;
            string primary = queries[0];

            // 1. Fresh RAM cache check (0.1ms, strictly <= 1500ms TTL so we NEVER click stale coordinates!)
            List<ElementInfo> cached = GetFreshCachedElements(win != null ? win.Hwnd : 0, 1500);
            ElementInfo hit = MatchByQueries(cached, queries, true);
            if (hit != null)
            {
                healStage = string.Equals(hit.Name ?? "", primary, StringComparison.OrdinalIgnoreCase) ? "cache" : "cache_synonym";
                return hit;
            }

            if (win == null) return null;

            // 2. Live Win32Fast / UIA3 check + ranked RU<->EN synonym matching
            ObserveResult obs = Observe(win, "all", false, 220, false, "auto", null);
            hit = MatchByQueries(obs.Elements, queries, false);
            if (hit != null)
            {
                bool usedSyn = !(hit.Name ?? "").ToLowerInvariant().Replace('ё', 'е').Contains(primary) &&
                               !(hit.AutomationId ?? "").ToLowerInvariant().Contains(primary);
                healStage = usedSyn ? "uia_synonym" : "uia_live";
                return hit;
            }

            // 3. Self-healing bilingual WinRT OCR fallback (~55ms) for custom Canvas / Web / Unlabeled UI
            if (allowOcrFallback && cfg.SelfHealOcr)
            {
                try
                {
                    ElementInfo ocrHit = FindByLiveOcr(win, nameQuery, cfg.SelfHealSynonyms);
                    if (ocrHit != null)
                    {
                        healStage = "winrt_ocr";
                        return ocrHit;
                    }
                }
                catch { }
            }

            return null;
        }

        private static bool IsWordBoundaryMatch(string text, string query)
        {
            int idx = text.IndexOf(query, StringComparison.Ordinal);
            if (idx < 0) return false;
            bool leftOk = (idx == 0) || !char.IsLetterOrDigit(text[idx - 1]);
            int end = idx + query.Length;
            bool rightOk = (end >= text.Length) || !char.IsLetterOrDigit(text[end]);
            return leftOk && rightOk;
        }

        private static ElementInfo MatchByQueries(List<ElementInfo> list, List<string> queries, bool exactPrimaryFirst)
        {
            if (list == null || list.Count == 0 || queries == null || queries.Count == 0) return null;

            ElementInfo bestEl = null;
            int bestScore = 0;

            for (int i = 0; i < list.Count; i++)
            {
                ElementInfo el = list[i];
                if (el == null) continue;
                string rawName = (el.Name ?? "").Trim();
                string nm = rawName.ToLowerInvariant().Replace('ё', 'е');
                string aid = (el.AutomationId ?? "").Trim().ToLowerInvariant();
                if (nm.Length == 0 && aid.Length == 0) continue;

                int ew = el.Right - el.Left;
                int eh = el.Bottom - el.Top;
                bool isTiny = (ew < 6 || eh < 6);
                bool isRootDoc = (el.ShortType == "Doc" && ew > 500 && eh > 350);
                int interactiveBonus = (el.IsInteractive && !isRootDoc) ? 380 : (isRootDoc ? -450 : 0);
                int sizePenalty = isTiny ? -320 : 0;

                int elBest = 0;
                for (int qIdx = 0; qIdx < queries.Count; qIdx++)
                {
                    if (exactPrimaryFirst && qIdx > 0 && bestScore >= 1100) break;
                    string q = queries[qIdx];
                    if (string.IsNullOrEmpty(q)) continue;
                    string qNorm = q.Replace('ё', 'е');
                    int primaryBonus = (qIdx == 0) ? 35 : 0;
                    int score = 0;

                    if (nm.Length > 0 && nm == qNorm)
                    {
                        score = 1000 + interactiveBonus + primaryBonus + sizePenalty;
                    }
                    else if (aid.Length > 0 && aid == qNorm)
                    {
                        score = 680 + interactiveBonus + primaryBonus + sizePenalty;
                    }
                    else if (!exactPrimaryFirst || qIdx == 0)
                    {
                        if (nm.Length > 0 && nm.StartsWith(qNorm, StringComparison.Ordinal))
                        {
                            int extra = Math.Min(120, (nm.Length - qNorm.Length) * 2);
                            score = 520 - extra + interactiveBonus + primaryBonus + sizePenalty;
                        }
                        else if (nm.Length > 0 && IsWordBoundaryMatch(nm, qNorm))
                        {
                            int extra = Math.Min(140, (nm.Length - qNorm.Length) * 2);
                            score = 420 - extra + interactiveBonus + primaryBonus + sizePenalty;
                        }
                        else if (nm.Length > 0 && nm.Contains(qNorm))
                        {
                            int extra = Math.Min(150, (nm.Length - qNorm.Length) * 2);
                            score = 310 - extra + interactiveBonus + primaryBonus + sizePenalty;
                        }
                        else if (aid.Length > 0 && aid.Contains(qNorm))
                        {
                            int extra = Math.Min(90, (aid.Length - qNorm.Length) * 2);
                            score = 240 - extra + interactiveBonus + primaryBonus + sizePenalty;
                        }
                        else if (qNorm.IndexOf(' ') > 0 && nm.Length > 0)
                        {
                            // Multi-word token match (e.g. query "создать мир" matches "Создать новый мир")
                            string[] tokens = qNorm.Split(new char[] { ' ' }, StringSplitOptions.RemoveEmptyEntries);
                            if (tokens.Length >= 2)
                            {
                                bool allIn = true;
                                for (int t = 0; t < tokens.Length; t++)
                                {
                                    if (!nm.Contains(tokens[t]) && !aid.Contains(tokens[t])) { allIn = false; break; }
                                }
                                if (allIn)
                                {
                                    int extra = Math.Min(120, Math.Max(0, nm.Length - qNorm.Length));
                                    score = 270 - extra + interactiveBonus + primaryBonus + sizePenalty;
                                }
                            }
                        }
                    }

                    if (score > elBest) elBest = score;
                }

                if (elBest > bestScore)
                {
                    bestScore = elBest;
                    bestEl = el;
                }
            }

            return bestScore > 0 ? bestEl : null;
        }

        public string ReadFocusedSelectionText(long hwndHint)
        {
            lock (_sync)
            {
                IUIAutomationElement focused = null;
                object patObj = null;
                IUIAutomationTextRangeArray sel = null;
                try
                {
                    EnsureInit();
                    focused = _uia.GetFocusedElement();
                    if (focused != null)
                    {
                        try
                        {
                            if (focused.CurrentIsPassword != 0) return "[REDACTED]";
                        }
                        catch { }
                        patObj = focused.GetCurrentPattern(UIA_TextPatternId);
                        IUIAutomationTextPattern tp = patObj as IUIAutomationTextPattern;
                        if (tp != null)
                        {
                            sel = tp.GetSelection();
                            if (sel != null && sel.Length > 0)
                            {
                                StringBuilder sb = new StringBuilder();
                                for (int i = 0; i < sel.Length && i < 4; i++)
                                {
                                    IUIAutomationTextRange r = sel.GetElement(i);
                                    if (r != null)
                                    {
                                        try
                                        {
                                            string t = r.GetText(1200);
                                            if (!string.IsNullOrEmpty(t))
                                            {
                                                if (sb.Length > 0) sb.Append('\n');
                                                sb.Append(t);
                                            }
                                        }
                                        finally
                                        {
                                            ReleaseComSafe(r);
                                        }
                                    }
                                }
                                if (sb.Length > 0) return sb.ToString();
                            }
                        }
                    }
                }
                catch { }
                finally
                {
                    ReleaseComSafe(sel);
                    ReleaseComSafe(patObj);
                    ReleaseComSafe(focused);
                }
            }
            return "";
        }

        private static bool IsPhysicalClickPreferredWindow(long hwnd)
        {
            if (hwnd == 0) return false;
            try
            {
                int pid;
                NativeWin32.GetWindowThreadProcessId(new IntPtr(hwnd), out pid);
                string p = (NativeWin32.FastGetProcessName(pid) ?? "").ToLowerInvariant();
                if (p.Length == 0) return false;
                return p.Contains("chrome") || p.Contains("msedge") || p == "browser" ||
                       p.Contains("brave") || p.Contains("opera") || p.Contains("vivaldi") ||
                       p.Contains("firefox") || p.Contains("telegram") || p.Contains("ayugram") ||
                       p.Contains("discord") || p.Contains("vesktop") || p.Contains("code") ||
                       p.Contains("antigravity") || p.Contains("obsidian") || p.Contains("notion") ||
                       p.Contains("electron") || p.Contains("slack") || p.Contains("spotify") ||
                       p.Contains("steam") || p.Contains("scrcpy") || p.Contains("phoneexperiencehost");
            }
            catch { return false; }
        }

        public bool GhostAct(long hwnd, ElementInfo el, string action, string value, out string methodUsed)
        {
            return GhostAct(hwnd, el, action, value, out methodUsed, false);
        }

        public bool GhostAct(long hwnd, ElementInfo el, string action, string value, out string methodUsed, bool preferBackground)
        {
            methodUsed = "";
            if (el == null) return false;
            string act = (action ?? "invoke").ToLowerInvariant();

            // When NOT in background-first mode, Chromium/Electron/Qt apps prefer physical SendInput clicks.
            // In background-first mode (preferBackground=true), try UIA3 Invoke/Value/Toggle/Select FIRST so user's mouse is NEVER hijacked!
            if (!preferBackground && (act == "click" || act == "invoke" || act == "toggle") && IsPhysicalClickPreferredWindow(hwnd))
            {
                return false;
            }

            // Fast Path A: Native Win32 HWND direct messaging ONLY for verified classic Win32 Edit/Button controls
            if (el.NativeHwnd != 0 && NativeWin32.IsWindow(new IntPtr(el.NativeHwnd)))
            {
                IntPtr ch = new IntPtr(el.NativeHwnd);
                StringBuilder clsSb = new StringBuilder(64);
                NativeWin32.GetClassName(ch, clsSb, clsSb.Capacity);
                string cls = clsSb.ToString().Trim();
                bool isClassicEdit = cls.Equals("Edit", StringComparison.OrdinalIgnoreCase) ||
                                     cls.IndexOf("RichEdit", StringComparison.OrdinalIgnoreCase) >= 0;
                bool isClassicBtn = cls.Equals("Button", StringComparison.OrdinalIgnoreCase);
                if (act == "set_value" && isClassicEdit)
                {
                    IntPtr smRes;
                    if (NativeWin32.SendMessageTimeout(ch, NativeWin32.WM_SETTEXT, IntPtr.Zero, value ?? "", NativeWin32.SMTO_ABORTIFHUNG, 1200, out smRes) != IntPtr.Zero)
                    {
                        methodUsed = "Win32.WM_SETTEXT";
                        return true;
                    }
                }
                if ((act == "click" || act == "invoke" || act == "toggle") && isClassicBtn &&
                    (el.ShortType == "Btn" || el.ShortType == "Chk" || el.ShortType == "Radio"))
                {
                    if (NativeWin32.PostMessage(ch, NativeWin32.BM_CLICK, IntPtr.Zero, IntPtr.Zero))
                    {
                        methodUsed = "Win32.PostMessage(BM_CLICK)";
                        return true;
                    }
                }
            }

            lock (_sync)
            {
                EnsureInit();
                IUIAutomationElement live = ResolveLiveElement(hwnd, el);
                if (live == null) return false;

                object patToRelease = null;
                try
                {
                    if (act == "set_value")
                    {
                        // Fast Path for Sliders / Spinners (e.g. Win11 Paint Brush Size / Opacity / Zoom): RangeValuePattern (~1-2ms!)
                        double numVal;
                        if (double.TryParse((value ?? "").Trim(), NumberStyles.Float, CultureInfo.InvariantCulture, out numVal) &&
                            !double.IsNaN(numVal) && !double.IsInfinity(numVal))
                        {
                            object rObj = null;
                            try
                            {
                                rObj = live.GetCurrentPattern(UIA_RangeValuePatternId);
                                IUIAutomationRangeValuePattern rvp = rObj as IUIAutomationRangeValuePattern;
                                if (rvp != null)
                                {
                                    double min = rvp.CurrentMinimum;
                                    double max = rvp.CurrentMaximum;
                                    if (numVal < min) numVal = min;
                                    if (numVal > max) numVal = max;
                                    rvp.SetValue(numVal);
                                    methodUsed = "UIA3.RangeValuePattern.SetValue";
                                    return true;
                                }
                            }
                            catch { }
                            finally { ReleaseComSafe(rObj); }
                        }
                        if (el.CanValue)
                        {
                            patToRelease = live.GetCurrentPattern(UIA_ValuePatternId);
                            IUIAutomationValuePattern vp = patToRelease as IUIAutomationValuePattern;
                            if (vp != null)
                            {
                                vp.SetValue(value ?? "");
                                methodUsed = "UIA3.ValuePattern.SetValue";
                                return true;
                            }
                        }
                    }
                    else if ((act == "click" || act == "invoke" || act == "toggle" || act == "select"))
                    {
                        if (act == "select" && el.CanSelect)
                        {
                            patToRelease = live.GetCurrentPattern(UIA_SelectionItemPatternId);
                            IUIAutomationSelectionItemPattern selFirst = patToRelease as IUIAutomationSelectionItemPattern;
                            if (selFirst != null)
                            {
                                selFirst.Select();
                                methodUsed = "UIA3.SelectionItemPattern.Select";
                                return true;
                            }
                            ReleaseComSafe(patToRelease); patToRelease = null;
                        }
                        // Standard UIA3 patterns FIRST so Electron/WinUI controls execute cleanly instead of LegacyIAccessible no-op!
                        if (el.CanInvoke && act != "toggle" && act != "select")
                        {
                            patToRelease = live.GetCurrentPattern(UIA_InvokePatternId);
                            IUIAutomationInvokePattern inv = patToRelease as IUIAutomationInvokePattern;
                            if (inv != null)
                            {
                                inv.Invoke();
                                methodUsed = "UIA3.InvokePattern.Invoke";
                                return true;
                            }
                            ReleaseComSafe(patToRelease); patToRelease = null;
                        }
                        if (el.CanToggle)
                        {
                            patToRelease = live.GetCurrentPattern(UIA_TogglePatternId);
                            IUIAutomationTogglePattern tog = patToRelease as IUIAutomationTogglePattern;
                            if (tog != null)
                            {
                                tog.Toggle();
                                methodUsed = "UIA3.TogglePattern.Toggle";
                                return true;
                            }
                            ReleaseComSafe(patToRelease); patToRelease = null;
                        }
                        if (el.CanSelect)
                        {
                            patToRelease = live.GetCurrentPattern(UIA_SelectionItemPatternId);
                            IUIAutomationSelectionItemPattern sel = patToRelease as IUIAutomationSelectionItemPattern;
                            if (sel != null)
                            {
                                sel.Select();
                                methodUsed = "UIA3.SelectionItemPattern.Select";
                                return true;
                            }
                            ReleaseComSafe(patToRelease); patToRelease = null;
                        }
                        if (el.CanExpand)
                        {
                            patToRelease = live.GetCurrentPattern(UIA_ExpandCollapsePatternId);
                            IUIAutomationExpandCollapsePattern exp = patToRelease as IUIAutomationExpandCollapsePattern;
                            if (exp != null)
                            {
                                if (exp.CurrentExpandCollapseState == ExpandCollapseState.ExpandCollapseState_Expanded)
                                    exp.Collapse();
                                else
                                    exp.Expand();
                                methodUsed = "UIA3.ExpandCollapsePattern";
                                return true;
                            }
                            ReleaseComSafe(patToRelease); patToRelease = null;
                        }
                        // Fallback: LegacyIAccessible.DoDefaultAction (ONLY when non-empty real default action exists!)
                        object legObj = null;
                        try
                        {
                            legObj = live.GetCurrentPattern(UIA_LegacyIAccessiblePatternId);
                            IUIAutomationLegacyIAccessiblePattern leg = legObj as IUIAutomationLegacyIAccessiblePattern;
                            if (leg != null)
                            {
                                string defAct = "";
                                try { defAct = (leg.CurrentDefaultAction ?? "").Trim(); } catch { defAct = ""; }
                                if (defAct.Length > 0 && !defAct.Equals("focus", StringComparison.OrdinalIgnoreCase))
                                {
                                    leg.DoDefaultAction();
                                    methodUsed = "UIA3.LegacyIAccessible.DoDefaultAction";
                                    return true;
                                }
                            }
                        }
                        catch { }
                        finally { ReleaseComSafe(legObj); }
                    }
                    else if (act == "focus")
                    {
                        live.SetFocus();
                        methodUsed = "UIA3.SetFocus";
                        return true;
                    }
                    else if (act == "scroll_into_view")
                    {
                        patToRelease = live.GetCurrentPattern(UIA_ScrollItemPatternId);
                        IUIAutomationScrollItemPattern sip = patToRelease as IUIAutomationScrollItemPattern;
                        if (sip != null) { sip.ScrollIntoView(); methodUsed = "UIA3.ScrollItemPattern.ScrollIntoView"; return true; }
                    }
                    else if (act == "expand" && el.CanExpand)
                    {
                        patToRelease = live.GetCurrentPattern(UIA_ExpandCollapsePatternId);
                        IUIAutomationExpandCollapsePattern exp = patToRelease as IUIAutomationExpandCollapsePattern;
                        if (exp != null) { exp.Expand(); methodUsed = "UIA3.Expand"; return true; }
                    }
                    else if (act == "collapse" && el.CanExpand)
                    {
                        patToRelease = live.GetCurrentPattern(UIA_ExpandCollapsePatternId);
                        IUIAutomationExpandCollapsePattern exp = patToRelease as IUIAutomationExpandCollapsePattern;
                        if (exp != null) { exp.Collapse(); methodUsed = "UIA3.Collapse"; return true; }
                    }
                }
                catch
                {
                    return false;
                }
                finally
                {
                    ReleaseComSafe(patToRelease);
                    ReleaseComSafe(live);
                }
            }
            return false;
        }

        private const int MaxReadElementTextChars = 65536;
        private const int MaxReadElementTextNodes = 2000;
        private const int ES_PASSWORD = 0x0020;

        private static bool IsWin32PasswordControl(IntPtr hCtrl)
        {
            if (hCtrl == IntPtr.Zero || !NativeWin32.IsWindow(hCtrl)) return false;
            try
            {
                int style = NativeWin32.GetWindowStyle(hCtrl);
                return (style & ES_PASSWORD) != 0;
            }
            catch { return false; }
        }

        private void CollectBrowserChromeSkippingDocument(IUIAutomationElement root, int chromeMaxY, int maxKeep, List<IUIAutomationElement> dest)
        {
            if (_uia == null || root == null || maxKeep <= 0) return;
            IUIAutomationTreeWalker walker = null;
            Queue<KeyValuePair<IUIAutomationElement, int>> queue = new Queue<KeyValuePair<IUIAutomationElement, int>>();
            try
            {
                walker = _uia.ControlViewWalker;
                if (walker == null) return;
                IUIAutomationElement first = walker.GetFirstChildElementBuildCache(root, _chromeWalkCacheReq);
                while (first != null && queue.Count < 64)
                {
                    queue.Enqueue(new KeyValuePair<IUIAutomationElement, int>(first, 1));
                    first = walker.GetNextSiblingElementBuildCache(first, _chromeWalkCacheReq);
                }
                if (first != null) ReleaseComSafe(first);

                int visited = 0;
                int kept = 0;
                const int maxVisited = 220;
                const int maxDepth = 10;

                while (queue.Count > 0 && visited < maxVisited && kept < maxKeep)
                {
                    KeyValuePair<IUIAutomationElement, int> item = queue.Dequeue();
                    IUIAutomationElement cur = item.Key;
                    int depth = item.Value;
                    visited++;
                    try
                    {
                        int ct = cur.CachedControlType;
                        if (ct == 50030) // Document — skip entire web DOM subtree!
                            continue;
                        tagRECT rc = cur.CachedBoundingRectangle;
                        if (rc.top > chromeMaxY + 8)
                            continue;
                        if ((ct == 50019 || ct == 50004) && rc.bottom <= chromeMaxY && rc.right > rc.left)
                        {
                            bool offscreen = GetCachedBool(cur, UIA_IsOffscreenPropertyId, false);
                            bool enabled = GetCachedBool(cur, UIA_IsEnabledPropertyId, true);
                            if (!offscreen && enabled)
                            {
                                IUIAutomationElement cached = cur.BuildUpdatedCache(_cacheReq);
                                if (cached != null)
                                {
                                    dest.Add(cached);
                                    kept++;
                                }
                            }
                            continue;
                        }
                        if (depth < maxDepth)
                        {
                            IUIAutomationElement child = walker.GetFirstChildElementBuildCache(cur, _chromeWalkCacheReq);
                            int childrenQueued = 0;
                            while (child != null && childrenQueued < 40 && (visited + queue.Count) < maxVisited)
                            {
                                queue.Enqueue(new KeyValuePair<IUIAutomationElement, int>(child, depth + 1));
                                childrenQueued++;
                                child = walker.GetNextSiblingElementBuildCache(child, _chromeWalkCacheReq);
                            }
                            if (child != null) ReleaseComSafe(child);
                        }
                    }
                    catch { }
                    finally
                    {
                        ReleaseComSafe(cur);
                    }
                }
            }
            finally
            {
                while (queue.Count > 0)
                {
                    ReleaseComSafe(queue.Dequeue().Key);
                }
                ReleaseComSafe(walker);
            }
        }

        public string ReadElementText(long hwnd, string query)
        {
            string q = string.IsNullOrEmpty(query) ? null : query.ToLowerInvariant();
            WindowInfo wi = NativeWin32.FindWindow(hwnd, null);
            if (wi != null)
            {
                int inter;
                List<ElementInfo> w32 = NativeWin32.TryWin32FastObserve(wi, 180, out inter);
                if (inter >= 4)
                {
                    StringBuilder sbW = new StringBuilder();
                    for (int i = 0; i < w32.Count; i++)
                    {
                        ElementInfo el = w32[i];
                        bool isPwdW = el.IsPassword || (el.ControlTypeId == 50004 && el.NativeHwnd != 0 && IsWin32PasswordControl(new IntPtr(el.NativeHwnd)));
                        string safeVal = isPwdW ? "[REDACTED]" : el.Value;
                        string piece = !string.IsNullOrEmpty(safeVal) ? safeVal : el.Name;
                        if (string.IsNullOrEmpty(piece)) continue;
                        if (q != null)
                        {
                            if (!(el.Name ?? "").ToLowerInvariant().Contains(q) &&
                                !(safeVal ?? "").ToLowerInvariant().Contains(q))
                                continue;
                        }
                        if (sbW.Length + piece.Length + 1 > MaxReadElementTextChars)
                        {
                            int rem = MaxReadElementTextChars - sbW.Length - 1;
                            if (rem > 0)
                            {
                                if (sbW.Length > 0) sbW.Append('\n');
                                sbW.Append(piece, 0, Math.Min(rem, piece.Length));
                            }
                            sbW.Append("\n...[truncated]");
                            break;
                        }
                        if (sbW.Length > 0) sbW.Append('\n');
                        sbW.Append(piece);
                    }
                    if (sbW.Length > 0 || q == null) return sbW.ToString();
                }
            }

            lock (_sync)
            {
                EnsureInit();
                IUIAutomationElement root = null;
                IUIAutomationElementArray arr = null;
                try
                {
                    root = _uia.ElementFromHandle(new IntPtr(hwnd));
                    if (root == null) return "";
                    arr = root.FindAllBuildCache(TreeScope.TreeScope_Subtree, _allUsefulCond, _textOnlyCacheReq ?? _cacheReq);
                    int len = arr != null ? Math.Min(arr.Length, MaxReadElementTextNodes) : 0;
                    StringBuilder sb = new StringBuilder();
                    bool truncated = (arr != null && arr.Length > MaxReadElementTextNodes);
                    for (int i = 0; i < len; i++)
                    {
                        IUIAutomationElement el = arr.GetElement(i);
                        if (el == null) continue;
                        try
                        {
                            bool isPwd = GetCachedBool(el, UIA_IsPasswordPropertyId);
                            string name = el.CachedName ?? "";
                            string autoId = el.CachedAutomationId ?? "";
                            string val = isPwd ? "[REDACTED]" : GetCachedString(el, UIA_ValueValuePropertyId);
                            if (q != null)
                            {
                                if (!name.ToLowerInvariant().Contains(q) && !autoId.ToLowerInvariant().Contains(q) && !val.ToLowerInvariant().Contains(q))
                                    continue;
                            }
                            string piece = !string.IsNullOrEmpty(val) ? val : name;
                            if (!string.IsNullOrEmpty(piece))
                            {
                                if (sb.Length + piece.Length + 1 > MaxReadElementTextChars)
                                {
                                    int rem = MaxReadElementTextChars - sb.Length - 1;
                                    if (rem > 0)
                                    {
                                        if (sb.Length > 0) sb.Append('\n');
                                        sb.Append(piece, 0, Math.Min(rem, piece.Length));
                                    }
                                    truncated = true;
                                    break;
                                }
                                if (sb.Length > 0) sb.Append('\n');
                                sb.Append(piece);
                            }
                        }
                        finally
                        {
                            ReleaseComSafe(el);
                        }
                    }
                    if (truncated) sb.Append("\n...[truncated]");
                    return sb.ToString();
                }
                finally
                {
                    ReleaseComSafe(arr);
                    ReleaseComSafe(root);
                }
            }
        }

        private IUIAutomationElement ResolveLiveElement(long hwnd, ElementInfo el)
        {
            int targetPid = 0;
            if (hwnd != 0)
            {
                try { NativeWin32.GetWindowThreadProcessId(new IntPtr(hwnd), out targetPid); } catch { targetPid = 0; }
            }
            string matchName = !string.IsNullOrEmpty(el.RawName) ? el.RawName : el.Name;
            string matchAutoId = !string.IsNullOrEmpty(el.RawAutomationId) ? el.RawAutomationId : el.AutomationId;

            // Fast Strategy 0 (strict occlusion-safe O(1) ~1ms): when WindowFromPoint(Cx, Cy) belongs strictly to target hwnd
            // (never a sibling top-level window of the same PID!), verify identity via single-IPC ElementFromPointBuildCache
            // BEFORE scanning the entire DOM with FindFirst(Subtree).
            bool hasExpectedRid = (el.RuntimeId != null && el.RuntimeId.Length > 0);
            bool hasExpectedAutoId = !string.IsNullOrEmpty(matchAutoId);
            bool hasExpectedName = !string.IsNullOrEmpty(matchName);
            if (el.Right > el.Left && el.Bottom > el.Top && (hasExpectedRid || hasExpectedAutoId || hasExpectedName))
            {
                bool pointUnoccluded = (hwnd == 0);
                if (!pointUnoccluded)
                {
                    try
                    {
                        NativeWin32.POINT wpt;
                        wpt.X = el.Cx;
                        wpt.Y = el.Cy;
                        IntPtr hitW = NativeWin32.WindowFromPoint(wpt);
                        if (hitW != IntPtr.Zero)
                        {
                            IntPtr hitRoot = NativeWin32.GetAncestor(hitW, NativeWin32.GA_ROOT);
                            if (hitRoot == IntPtr.Zero) hitRoot = hitW;
                            pointUnoccluded = (hitRoot.ToInt64() == hwnd);
                        }
                    }
                    catch { pointUnoccluded = false; }
                }
                if (pointUnoccluded)
                {
                    IUIAutomationElement hit = null;
                    bool matchedHit = false;
                    try
                    {
                        tagPOINT pt;
                        pt.x = el.Cx;
                        pt.y = el.Cy;
                        bool usedCache = false;
                        try
                        {
                            hit = _uia.ElementFromPointBuildCache(pt, _liveHitCacheReq);
                            usedCache = (hit != null);
                        }
                        catch
                        {
                            hit = _uia.ElementFromPoint(pt);
                        }
                        if (hit != null)
                        {
                            int hitCt = usedCache ? hit.CachedControlType : hit.CurrentControlType;
                            if (hitCt == el.ControlTypeId)
                            {
                                int hitPid = usedCache ? hit.CachedProcessId : hit.CurrentProcessId;
                                bool pidOk = (targetPid == 0) || (hitPid == targetPid);
                                if (pidOk)
                                {
                                    bool identityOk = false;
                                    if (hasExpectedRid)
                                    {
                                        int[] hitRid = usedCache
                                            ? GetCachedIntArray(hit, UIA_RuntimeIdPropertyId)
                                            : GetCurrentIntArray(hit, UIA_RuntimeIdPropertyId);
                                        identityOk = RuntimeIdsEqual(hitRid, el.RuntimeId);
                                    }
                                    else
                                    {
                                        string hitAutoId = usedCache
                                            ? GetCachedString(hit, UIA_AutomationIdPropertyId)
                                            : (hit.CurrentAutomationId ?? "");
                                        string hitName = usedCache ? (hit.CachedName ?? "") : (hit.CurrentName ?? "");
                                        bool autoOk = !hasExpectedAutoId || string.Equals(hitAutoId, matchAutoId, StringComparison.Ordinal);
                                        bool nameOk = !hasExpectedName || string.Equals(hitName, matchName, StringComparison.Ordinal);
                                        identityOk = autoOk && nameOk && (hasExpectedAutoId || hasExpectedName);
                                    }
                                    if (identityOk)
                                    {
                                        matchedHit = true;
                                        return hit;
                                    }
                                }
                            }
                        }
                    }
                    catch { }
                    finally
                    {
                        if (!matchedHit) ReleaseComSafe(hit);
                    }
                }
            }

            IUIAutomationElement root = null;
            if (hwnd != 0 && ((el.RuntimeId != null && el.RuntimeId.Length > 0) || !string.IsNullOrEmpty(matchAutoId) || !string.IsNullOrEmpty(matchName)))
            {
                try { root = _uia.ElementFromHandle(new IntPtr(hwnd)); }
                catch { root = null; }
            }
            if (root == null) return null;

            try
            {
                // Strategy 1: Exact RuntimeId lookup inside target window (100% occlusion-proof even behind other windows!)
                if (el.RuntimeId != null && el.RuntimeId.Length > 0)
                {
                    IUIAutomationCondition ridCond = null;
                    try
                    {
                        ridCond = _uia.CreatePropertyCondition(UIA_RuntimeIdPropertyId, el.RuntimeId);
                        IUIAutomationElement exact = root.FindFirst(TreeScope.TreeScope_Subtree, ridCond);
                        if (exact != null) return exact;
                    }
                    catch { }
                    finally
                    {
                        ReleaseComSafe(ridCond);
                    }
                }

                // Strategy 2: AutomationId + ControlType inside target window
                if (!string.IsNullOrEmpty(matchAutoId))
                {
                    IUIAutomationCondition c1 = null;
                    IUIAutomationCondition c2 = null;
                    IUIAutomationCondition both = null;
                    try
                    {
                        c1 = _uia.CreatePropertyCondition(UIA_AutomationIdPropertyId, matchAutoId);
                        c2 = _uia.CreatePropertyCondition(UIA_ControlTypePropertyId, el.ControlTypeId);
                        both = _uia.CreateAndCondition(c1, c2);
                        IUIAutomationElement found = root.FindFirst(TreeScope.TreeScope_Subtree, both);
                        if (found != null) return found;
                    }
                    catch { }
                    finally
                    {
                        ReleaseComSafe(both);
                        ReleaseComSafe(c2);
                        ReleaseComSafe(c1);
                    }
                }

                // Strategy 3: Name + ControlType inside target window — pick match NEAREST to cached (Cx, Cy) to avoid clicking wrong duplicate!
                if (!string.IsNullOrEmpty(matchName))
                {
                    IUIAutomationCondition c1 = null;
                    IUIAutomationCondition c2 = null;
                    IUIAutomationCondition both = null;
                    IUIAutomationElementArray arr = null;
                    try
                    {
                        c1 = _uia.CreatePropertyCondition(UIA_NamePropertyId, matchName);
                        c2 = _uia.CreatePropertyCondition(UIA_ControlTypePropertyId, el.ControlTypeId);
                        both = _uia.CreateAndCondition(c1, c2);
                        bool usedArrCache = false;
                        try
                        {
                            arr = root.FindAllBuildCache(TreeScope.TreeScope_Subtree, both, _liveHitCacheReq);
                            usedArrCache = (arr != null);
                        }
                        catch
                        {
                            arr = root.FindAll(TreeScope.TreeScope_Subtree, both);
                        }
                        int len = arr != null ? arr.Length : 0;
                        IUIAutomationElement nearest = null;
                        int bestDist = int.MaxValue;
                        try
                        {
                            for (int i = 0; i < len && i < 24; i++)
                            {
                                IUIAutomationElement cand = null;
                                bool keepCand = false;
                                try
                                {
                                    cand = arr.GetElement(i);
                                    if (cand == null) continue;
                                    tagRECT rc = usedArrCache ? cand.CachedBoundingRectangle : cand.CurrentBoundingRectangle;
                                    int cx = (rc.left + rc.right) / 2;
                                    int cy = (rc.top + rc.bottom) / 2;
                                    int dist = Math.Abs(cx - el.Cx) + Math.Abs(cy - el.Cy);
                                    if (dist < bestDist)
                                    {
                                        ReleaseComSafe(nearest);
                                        bestDist = dist;
                                        nearest = cand;
                                        keepCand = true;
                                    }
                                }
                                catch { }
                                finally
                                {
                                    if (!keepCand) ReleaseComSafe(cand);
                                }
                            }
                            if (nearest != null)
                            {
                                IUIAutomationElement resultEl = nearest;
                                nearest = null;
                                return resultEl;
                            }
                        }
                        finally
                        {
                            ReleaseComSafe(nearest);
                        }
                    }
                    catch { }
                    finally
                    {
                        ReleaseComSafe(arr);
                        ReleaseComSafe(both);
                        ReleaseComSafe(c2);
                        ReleaseComSafe(c1);
                    }
                }
            }
            finally
            {
                ReleaseComSafe(root);
            }

            return null;
        }

        public static string CompactRoleName(int controlTypeId, string fallbackShort)
        {
            switch (controlTypeId)
            {
                case 50000: return "button";
                case 50002: return "checkbox";
                case 50003: return "combobox";
                case 50004: return "textbox";
                case 50005: return "link";
                case 50007: return "listitem";
                case 50011: return "menuitem";
                case 50013: return "radio";
                case 50015: return "slider";
                case 50016: return "spinner";
                case 50019: return "tab";
                case 50020: return "text";
                case 50024: return "treeitem";
                case 50029: return "dataitem";
                case 50030: return "document";
                case 50031: return "splitbutton";
                default: return string.IsNullOrEmpty(fallbackShort) ? "control" : fallbackShort.ToLowerInvariant();
            }
        }

        private static string EscapeCompact(string s, int maxLen)
        {
            if (string.IsNullOrEmpty(s)) return "";
            string t = s.Length > maxLen ? s.Substring(0, maxLen) : s;
            return t.Replace('\\', '/').Replace('"', '\'').Trim();
        }

        public static string FormatCompactDsl(ObserveResult res, string filter)
        {
            if (res == null) return "";
            string fl = string.IsNullOrEmpty(filter) ? null : filter.ToLowerInvariant();
            StringBuilder sb = new StringBuilder(Math.Max(256, res.Elements.Count * 28));
            int shown = 0;
            for (int i = 0; i < res.Elements.Count; i++)
            {
                ElementInfo el = res.Elements[i];
                if (!MatchesFilter(el, fl)) continue;
                string refTag = !string.IsNullOrEmpty(el.Ref) ? el.Ref : ("e" + el.Id);
                string role = !string.IsNullOrEmpty(el.ShortType) ? el.ShortType : ShortTypeName(el.ControlTypeId);
                sb.Append(refTag).Append(' ').Append(role);
                if (!string.IsNullOrEmpty(el.Name))
                {
                    string disp = el.Name;
                    if (el.ShortType == "Tab")
                    {
                        int memIdx = disp.IndexOf(" использует ", StringComparison.OrdinalIgnoreCase);
                        if (memIdx > 4) disp = disp.Substring(0, memIdx);
                        if (disp.Length > 36) disp = disp.Substring(0, 36);
                    }
                    sb.Append(' ').Append(EscapeCompact(disp, 48));
                }
                else if (!string.IsNullOrEmpty(el.AutomationId))
                {
                    sb.Append(" #").Append(EscapeCompact(el.AutomationId, 32));
                }
                if (!string.IsNullOrEmpty(el.Value) && el.ShortType != "Link" &&
                    !string.Equals(el.Value, el.Name, StringComparison.Ordinal))
                {
                    sb.Append(" =").Append(EscapeCompact(el.Value, 36));
                }
                if (el.ToggleState >= 0)
                    sb.Append(el.ToggleState == 1 ? " ON" : " OFF");
                sb.Append(' ').Append(el.Cx.ToString(CultureInfo.InvariantCulture))
                  .Append(',').Append(el.Cy.ToString(CultureInfo.InvariantCulture)).Append('\n');
                shown++;
            }
            if (fl != null && shown == 0) sb.Append("(no matches)\n");
            if (fl == null && res.UsedOcrFallback && res.OcrItems != null && res.OcrItems.Count > 0)
            {
                for (int i = 0; i < res.OcrItems.Count; i++)
                {
                    OcrItem o = res.OcrItems[i];
                    sb.Append('O').Append(o.Index.ToString(CultureInfo.InvariantCulture))
                      .Append(" OCR ").Append(EscapeCompact(o.Text, 56))
                      .Append(' ').Append(o.Cx.ToString(CultureInfo.InvariantCulture))
                      .Append(',').Append(o.Cy.ToString(CultureInfo.InvariantCulture)).Append('\n');
                }
            }
            return sb.ToString().TrimEnd('\r', '\n');
        }

        public string ReadSingleElementText(long hwnd, ElementInfo el)
        {
            if (el == null) return "";
            if (el.IsPassword) return "[REDACTED]";
            if (el.NativeHwnd != 0 && NativeWin32.IsWindow(new IntPtr(el.NativeHwnd)))
            {
                if (el.ControlTypeId == 50004 && IsWin32PasswordControl(new IntPtr(el.NativeHwnd)))
                    return "[REDACTED]";
                string txt = NativeWin32.GetControlText(new IntPtr(el.NativeHwnd));
                if (!string.IsNullOrEmpty(txt)) return txt;
            }
            lock (_sync)
            {
                try
                {
                    EnsureInit();
                    IUIAutomationElement live = ResolveLiveElement(hwnd, el);
                    if (live != null)
                    {
                        try
                        {
                            try
                            {
                                object pwdObj = live.GetCurrentPropertyValue(UIA_IsPasswordPropertyId);
                                if (pwdObj is bool && (bool)pwdObj)
                                    return "[REDACTED]";
                            }
                            catch { }

                            object vpObj = null;
                            try
                            {
                                vpObj = live.GetCurrentPattern(UIA_ValuePatternId);
                                IUIAutomationValuePattern vp = vpObj as IUIAutomationValuePattern;
                                if (vp != null && !string.IsNullOrEmpty(vp.CurrentValue))
                                    return vp.CurrentValue;
                            }
                            catch { }
                            finally { ReleaseComSafe(vpObj); }

                            object tpObj = null;
                            IUIAutomationTextRange docRange = null;
                            try
                            {
                                tpObj = live.GetCurrentPattern(UIA_TextPatternId);
                                IUIAutomationTextPattern tp = tpObj as IUIAutomationTextPattern;
                                if (tp != null)
                                {
                                    docRange = tp.DocumentRange;
                                    if (docRange != null)
                                    {
                                        string t = docRange.GetText(4096);
                                        if (!string.IsNullOrEmpty(t)) return t;
                                    }
                                }
                            }
                            catch { }
                            finally
                            {
                                ReleaseComSafe(docRange);
                                ReleaseComSafe(tpObj);
                            }

                            string liveName = live.CurrentName;
                            if (!string.IsNullOrEmpty(liveName)) return liveName;
                        }
                        finally { ReleaseComSafe(live); }
                    }
                }
                catch { }
            }
            return !string.IsNullOrEmpty(el.Value) ? el.Value : (el.RawName ?? el.Name ?? "");
        }

        private static int ComputeFuzzyScore(string queryLow, string candLow)
        {
            if (string.IsNullOrEmpty(queryLow) || string.IsNullOrEmpty(candLow)) return 0;
            if (candLow == queryLow) return 100;
            if (candLow.StartsWith(queryLow, StringComparison.Ordinal)) return 92;
            if (candLow.Contains(queryLow)) return 82;
            if (queryLow.Contains(candLow) && candLow.Length >= 3) return 72;

            // Token overlap score
            string[] qToks = queryLow.Split(new char[] { ' ', '_', '-', '/', '.', ':' }, StringSplitOptions.RemoveEmptyEntries);
            int hits = 0;
            for (int i = 0; i < qToks.Length; i++)
            {
                if (qToks[i].Length >= 2 && candLow.Contains(qToks[i])) hits++;
            }
            int tokScore = qToks.Length > 0 ? (hits * 68) / qToks.Length : 0;

            // Bounded Levenshtein similarity (max 48 chars each)
            string a = queryLow.Length > 48 ? queryLow.Substring(0, 48) : queryLow;
            string b = candLow.Length > 48 ? candLow.Substring(0, 48) : candLow;
            int n = a.Length, m = b.Length;
            int[] prev = new int[m + 1];
            int[] curr = new int[m + 1];
            for (int j = 0; j <= m; j++) prev[j] = j;
            for (int i = 1; i <= n; i++)
            {
                curr[0] = i;
                for (int j = 1; j <= m; j++)
                {
                    int cost = (a[i - 1] == b[j - 1]) ? 0 : 1;
                    int del = prev[j] + 1;
                    int ins = curr[j - 1] + 1;
                    int sub = prev[j - 1] + cost;
                    int best = del < ins ? del : ins;
                    if (sub < best) best = sub;
                    curr[j] = best;
                }
                int[] tmp = prev; prev = curr; curr = tmp;
            }
            int maxLen = n > m ? n : m;
            int levScore = maxLen > 0 ? Math.Max(0, (int)Math.Round((1.0 - (double)prev[m] / maxLen) * 65.0)) : 0;
            return tokScore > levScore ? tokScore : levScore;
        }

        public List<Dictionary<string, object>> FindFuzzySuggestions(long hwnd, string query, int topN)
        {
            List<Dictionary<string, object>> result = new List<Dictionary<string, object>>();
            if (topN <= 0) topN = 3;
            List<ElementInfo> pool = GetCachedElements(hwnd);
            if (pool == null || pool.Count == 0) return result;
            string qLow = (query ?? "").Trim().ToLowerInvariant().Replace('ё', 'е');
            List<KeyValuePair<int, ElementInfo>> scored = new List<KeyValuePair<int, ElementInfo>>();
            for (int i = 0; i < pool.Count; i++)
            {
                ElementInfo el = pool[i];
                if (el == null) continue;
                string label = !string.IsNullOrEmpty(el.Name) ? el.Name : (el.AutomationId ?? el.Value ?? "");
                if (string.IsNullOrEmpty(label) && !string.IsNullOrEmpty(qLow)) continue;
                int s;
                if (string.IsNullOrEmpty(qLow))
                {
                    s = el.IsInteractive ? 50 : 20;
                }
                else
                {
                    string lblLow = label.ToLowerInvariant().Replace('ё', 'е');
                    s = ComputeFuzzyScore(qLow, lblLow);
                    if (!string.IsNullOrEmpty(el.AutomationId))
                    {
                        int sAid = ComputeFuzzyScore(qLow, el.AutomationId.ToLowerInvariant());
                        if (sAid > s) s = sAid;
                    }
                    if (!string.IsNullOrEmpty(el.Ref) && el.Ref.Equals(qLow.TrimStart('@'), StringComparison.OrdinalIgnoreCase))
                        s = 99;
                    if (el.IsInteractive && s > 0) s = Math.Min(100, s + 5);
                }
                if (s > 0) scored.Add(new KeyValuePair<int, ElementInfo>(s, el));
            }
            scored.Sort(delegate(KeyValuePair<int, ElementInfo> x, KeyValuePair<int, ElementInfo> y)
            {
                return y.Key.CompareTo(x.Key);
            });
            for (int i = 0; i < scored.Count && result.Count < topN; i++)
            {
                ElementInfo el = scored[i].Value;
                Dictionary<string, object> row = new Dictionary<string, object>();
                row["ref"] = !string.IsNullOrEmpty(el.Ref) ? el.Ref : ("e" + el.Id);
                row["id"] = el.Id;
                row["name"] = el.Name ?? "";
                row["role"] = CompactRoleName(el.ControlTypeId, el.ShortType);
                row["rect"] = new int[] { el.Left, el.Top, Math.Max(0, el.Right - el.Left), Math.Max(0, el.Bottom - el.Top) };
                row["score"] = scored[i].Key;
                result.Add(row);
            }
            return result;
        }

        private static bool MatchesFilter(ElementInfo el, string filterLower)
        {
            if (string.IsNullOrEmpty(filterLower)) return true;
            if (el.Name != null && el.Name.ToLowerInvariant().Contains(filterLower)) return true;
            if (el.ShortType != null && el.ShortType.ToLowerInvariant().Contains(filterLower)) return true;
            if (el.AutomationId != null && el.AutomationId.ToLowerInvariant().Contains(filterLower)) return true;
            if (el.Value != null && el.Value.ToLowerInvariant().Contains(filterLower)) return true;
            return false;
        }

        private static string FormatFullDsl(ObserveResult res, string filter)
        {
            string fl = string.IsNullOrEmpty(filter) ? null : filter.ToLowerInvariant();
            StringBuilder sb = new StringBuilder();
            sb.AppendFormat(CultureInfo.InvariantCulture,
                "WIN hwnd={0} title=\"{1}\" proc={2} rect=({3},{4},{5}x{6}) elements={7}\n",
                res.Hwnd, EscapeShort(res.WindowTitle), res.ProcessName,
                res.WinLeft, res.WinTop, res.WinWidth, res.WinHeight, res.TotalElements);

            int shown = 0;
            for (int i = 0; i < res.Elements.Count; i++)
            {
                if (!MatchesFilter(res.Elements[i], fl)) continue;
                AppendElementLine(sb, res.Elements[i], "");
                shown++;
            }
            if (fl != null && shown == 0) sb.Append("(no elements match filter)\n");

            if (fl == null && res.UsedOcrFallback && res.OcrItems != null && res.OcrItems.Count > 0)
            {
                sb.Append("OCR_FALLBACK:\n");
                for (int i = 0; i < res.OcrItems.Count; i++)
                {
                    OcrItem o = res.OcrItems[i];
                    sb.AppendFormat(CultureInfo.InvariantCulture, "[O{0}] OCR \"{1}\" ({2},{3})\n",
                        o.Index, EscapeShort(o.Text), o.Cx, o.Cy);
                }
            }
            return sb.ToString().TrimEnd('\r', '\n');
        }

        private static string FormatDiffDsl(ObserveResult res, List<ElementInfo> prev, string filter)
        {
            string fl = string.IsNullOrEmpty(filter) ? null : filter.ToLowerInvariant();
            HashSet<string> prevSigs = new HashSet<string>(StringComparer.Ordinal);
            for (int i = 0; i < prev.Count; i++) prevSigs.Add(prev[i].Signature);

            HashSet<string> curSigs = new HashSet<string>(StringComparer.Ordinal);
            for (int i = 0; i < res.Elements.Count; i++) curSigs.Add(res.Elements[i].Signature);

            StringBuilder sb = new StringBuilder();
            sb.AppendFormat(CultureInfo.InvariantCulture,
                "DIFF hwnd={0} title=\"{1}\" total={2}\n",
                res.Hwnd, EscapeShort(res.WindowTitle), res.TotalElements);

            int changes = 0;
            for (int i = 0; i < res.Elements.Count; i++)
            {
                if (!prevSigs.Contains(res.Elements[i].Signature) && MatchesFilter(res.Elements[i], fl))
                {
                    AppendElementLine(sb, res.Elements[i], "+ ");
                    changes++;
                }
            }
            for (int i = 0; i < prev.Count; i++)
            {
                if (!curSigs.Contains(prev[i].Signature) && MatchesFilter(prev[i], fl))
                {
                    sb.AppendFormat(CultureInfo.InvariantCulture, "- [{0}] {1} \"{2}\"\n",
                        prev[i].Id, prev[i].ShortType, EscapeShort(prev[i].Name));
                    changes++;
                }
            }
            if (changes == 0) sb.Append("(no changes)\n");
            return sb.ToString().TrimEnd('\r', '\n');
        }

        private static void AppendElementLine(StringBuilder sb, ElementInfo el, string prefix)
        {
            sb.Append(prefix);
            string refLabel = !string.IsNullOrEmpty(el.Ref) ? el.Ref : ("e" + el.Id);
            sb.AppendFormat(CultureInfo.InvariantCulture, "[{0}] {1}", refLabel, el.ShortType);
            if (!string.IsNullOrEmpty(el.Name))
            {
                string dispName = el.Name;
                if (el.ShortType == "Tab")
                {
                    int memIdx = dispName.IndexOf(" использует ", StringComparison.OrdinalIgnoreCase);
                    if (memIdx > 4) dispName = dispName.Substring(0, memIdx);
                    if (dispName.Length > 42) dispName = dispName.Substring(0, 42);
                }
                sb.AppendFormat(" \"{0}\"", EscapeShort(dispName));
            }
            else if (!string.IsNullOrEmpty(el.AutomationId))
                sb.AppendFormat(" #{0}", el.AutomationId);

            bool keepVal = !string.IsNullOrEmpty(el.Value) && el.ShortType != "Link";
            if (keepVal)
                sb.AppendFormat(" val=\"{0}\"", EscapeShort(el.Value));
            if (el.ToggleState >= 0)
                sb.Append(el.ToggleState == 1 ? " [ON]" : " [OFF]");
            if (!string.IsNullOrEmpty(el.BgHex))
                sb.Append(" bg=").Append(el.BgHex);
            sb.AppendFormat(CultureInfo.InvariantCulture, " ({0},{1})", el.Cx, el.Cy);
            if (!string.IsNullOrEmpty(el.PatternsTag) &&
                !((el.ShortType == "Btn" || el.ShortType == "Link") && (el.PatternsTag == "inv" || el.PatternsTag == "inv,val")))
                sb.Append(" {").Append(el.PatternsTag).Append("}");
            sb.Append('\n');
        }

        private static string BuildPatternTag(ElementInfo el)
        {
            List<string> p = new List<string>(4);
            if (el.CanInvoke) p.Add("inv");
            if (el.CanValue) p.Add("val");
            if (el.CanRangeValue) p.Add("rng");
            if (el.CanToggle) p.Add("tog");
            if (el.CanSelect) p.Add("sel");
            if (el.CanExpand) p.Add("exp");
            return p.Count > 0 ? string.Join(",", p.ToArray()) : "";
        }

        private static string ClassifySimpleColor(int r, int g, int b)
        {
            int maxC = Math.Max(r, Math.Max(g, b));
            int minC = Math.Min(r, Math.Min(g, b));
            int delta = maxC - minC;
            int lum = (r * 299 + g * 587 + b * 114) / 1000;
            if (delta < 24)
            {
                if (lum >= 225) return "white";
                if (lum >= 175) return "light";
                if (lum >= 75) return "gray";
                return "dark";
            }
            double h;
            if (maxC == r) h = 60.0 * (((double)(g - b) / delta) % 6.0);
            else if (maxC == g) h = 60.0 * (((double)(b - r) / delta) + 2.0);
            else h = 60.0 * (((double)(r - g) / delta) + 4.0);
            if (h < 0.0) h += 360.0;
            if (h < 18.0 || h >= 335.0) return "red";
            if (h < 38.0) return "orange";
            if (h < 72.0) return "yellow";
            if (h < 168.0) return "green";
            if (h < 255.0) return "blue";
            return "purple";
        }

        private static string ShortTypeName(int ct)
        {
            switch (ct)
            {
                case 50000: return "Btn";
                case 50002: return "Chk";
                case 50003: return "Combo";
                case 50004: return "Edit";
                case 50005: return "Link";
                case 50007: return "Item";
                case 50011: return "Menu";
                case 50013: return "Radio";
                case 50015: return "Slider";
                case 50016: return "Spin";
                case 50019: return "Tab";
                case 50020: return "Txt";
                case 50024: return "Tree";
                case 50029: return "Row";
                case 50030: return "Doc";
                case 50031: return "Split";
                default: return "Ctrl";
            }
        }

        private static bool GetCachedBool(IUIAutomationElement el, int propId)
        {
            return GetCachedBool(el, propId, false);
        }

        private static bool GetCachedBool(IUIAutomationElement el, int propId, bool defVal)
        {
            try
            {
                object v = el.GetCachedPropertyValue(propId);
                if (v is bool) return (bool)v;
                if (v is int) return (int)v != 0;
            }
            catch { }
            return defVal;
        }

        private static int GetCachedInt(IUIAutomationElement el, int propId, int defVal)
        {
            try
            {
                object v = el.GetCachedPropertyValue(propId);
                if (v is int) return (int)v;
            }
            catch { }
            return defVal;
        }

        private static string GetCachedString(IUIAutomationElement el, int propId)
        {
            try
            {
                object v = el.GetCachedPropertyValue(propId);
                return v as string ?? "";
            }
            catch { return ""; }
        }

        private static int[] GetCachedIntArray(IUIAutomationElement el, int propId)
        {
            try
            {
                object v = el.GetCachedPropertyValue(propId);
                return v as int[];
            }
            catch { return null; }
        }

        private static int[] GetCurrentIntArray(IUIAutomationElement el, int propId)
        {
            try
            {
                object v = el.GetCurrentPropertyValue(propId);
                return v as int[];
            }
            catch { return null; }
        }

        private static bool RuntimeIdsEqual(int[] a, int[] b)
        {
            if (a == null || b == null || a.Length == 0 || a.Length != b.Length) return false;
            for (int i = 0; i < a.Length; i++)
            {
                if (a[i] != b[i]) return false;
            }
            return true;
        }

        private static string SanitizeText(string s, int maxLen)
        {
            if (string.IsNullOrEmpty(s)) return "";
            StringBuilder sb = new StringBuilder(Math.Min(s.Length, maxLen));
            bool prevSpace = false;
            for (int i = 0; i < s.Length && sb.Length < maxLen; i++)
            {
                char c = s[i];
                if (c == '\r' || c == '\n' || c == '\t' || c == ' ')
                {
                    if (!prevSpace && sb.Length > 0) sb.Append(' ');
                    prevSpace = true;
                }
                else
                {
                    sb.Append(c);
                    prevSpace = false;
                }
            }
            return sb.ToString().Trim();
        }

        private static string EscapeShort(string s)
        {
            if (string.IsNullOrEmpty(s)) return "";
            return s.Replace("\\", "\\\\").Replace("\"", "'").Replace("\r", " ").Replace("\n", " ");
        }
    }
}
