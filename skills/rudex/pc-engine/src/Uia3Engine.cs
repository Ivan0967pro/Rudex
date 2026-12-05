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
        public long NativeHwnd;
        public int ControlTypeId;
        public string ShortType;
        public string Name;
        public string RawName;
        public string AutomationId;
        public string RawAutomationId;
        public string Value;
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
        private const int UIA_ControlTypePropertyId = 30003;
        private const int UIA_NamePropertyId = 30005;
        private const int UIA_IsEnabledPropertyId = 30010;
        private const int UIA_AutomationIdPropertyId = 30011;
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
        private IUIAutomationCondition _interactiveCond;
        private IUIAutomationCondition _allUsefulCond;
        private IUIAutomationCondition _docCond;
        private IUIAutomationCondition _browserChromeCond;

        private readonly Dictionary<long, List<ElementInfo>> _lastByHwnd = new Dictionary<long, List<ElementInfo>>();
        private readonly Dictionary<long, DateTime> _lastByHwndUtc = new Dictionary<long, DateTime>();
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
            _uia = (IUIAutomation)cls;
            IUIAutomation2 uia2 = _uia as IUIAutomation2;
            if (uia2 != null)
            {
                try
                {
                    uia2.ConnectionTimeout = 1500;
                    uia2.TransactionTimeout = 2500;
                }
                catch { }
            }

            _cacheReq = _uia.CreateCacheRequest();
            _cacheReq.AutomationElementMode = AutomationElementMode.AutomationElementMode_None;
            _cacheReq.TreeScope = TreeScope.TreeScope_Element;
            _cacheReq.AddProperty(UIA_RuntimeIdPropertyId);
            _cacheReq.AddProperty(UIA_BoundingRectanglePropertyId);
            _cacheReq.AddProperty(UIA_ControlTypePropertyId);
            _cacheReq.AddProperty(UIA_NamePropertyId);
            _cacheReq.AddProperty(UIA_IsEnabledPropertyId);
            _cacheReq.AddProperty(UIA_AutomationIdPropertyId);
            _cacheReq.AddProperty(UIA_NativeWindowHandlePropertyId);
            _cacheReq.AddProperty(UIA_IsOffscreenPropertyId);
            _cacheReq.AddProperty(UIA_IsExpandCollapsePatternAvailablePropertyId);
            _cacheReq.AddProperty(UIA_IsInvokePatternAvailablePropertyId);
            _cacheReq.AddProperty(UIA_IsRangeValuePatternAvailablePropertyId);
            _cacheReq.AddProperty(UIA_IsScrollItemPatternAvailablePropertyId);
            _cacheReq.AddProperty(UIA_IsSelectionItemPatternAvailablePropertyId);
            _cacheReq.AddProperty(UIA_IsTogglePatternAvailablePropertyId);
            _cacheReq.AddProperty(UIA_IsValuePatternAvailablePropertyId);
            _cacheReq.AddProperty(UIA_ValueValuePropertyId);
            _cacheReq.AddProperty(UIA_ToggleToggleStatePropertyId);

            IUIAutomationCondition notOffscreen = _uia.CreatePropertyCondition(UIA_IsOffscreenPropertyId, false);
            IUIAutomationCondition enabled = _uia.CreatePropertyCondition(UIA_IsEnabledPropertyId, true);

            List<IUIAutomationCondition> typeConds = new List<IUIAutomationCondition>();
            for (int i = 0; i < InteractiveControlTypes.Length; i++)
            {
                typeConds.Add(_uia.CreatePropertyCondition(UIA_ControlTypePropertyId, InteractiveControlTypes[i]));
            }
            IUIAutomationCondition anyInteractive = _uia.CreateOrConditionFromArray(typeConds.ToArray());
            _interactiveCond = _uia.CreateAndConditionFromArray(new IUIAutomationCondition[] { notOffscreen, enabled, anyInteractive });

            List<IUIAutomationCondition> allTypeConds = new List<IUIAutomationCondition>(typeConds);
            allTypeConds.Add(_uia.CreatePropertyCondition(UIA_ControlTypePropertyId, 50020)); // Text
            IUIAutomationCondition anyUseful = _uia.CreateOrConditionFromArray(allTypeConds.ToArray());
            _allUsefulCond = _uia.CreateAndConditionFromArray(new IUIAutomationCondition[] { notOffscreen, enabled, anyUseful });

            _docCond = _uia.CreatePropertyCondition(UIA_ControlTypePropertyId, 50030); // Document
            IUIAutomationCondition tabOrEdit = _uia.CreateOrCondition(
                _uia.CreatePropertyCondition(UIA_ControlTypePropertyId, 50019), // TabItem
                _uia.CreatePropertyCondition(UIA_ControlTypePropertyId, 50004)  // Edit (Address bar)
            );
            _browserChromeCond = _uia.CreateAndConditionFromArray(new IUIAutomationCondition[] { notOffscreen, enabled, tabOrEdit });
        }

        public void InvalidateCache(long hwnd)
        {
            lock (_sync)
            {
                if (hwnd != 0)
                {
                    _lastByHwndUtc.Remove(hwnd);
                }
                else
                {
                    _lastByHwndUtc.Clear();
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
                    docRoot = root.FindFirst(TreeScope.TreeScope_Descendants, _docCond);
                    if (docRoot == null) return false;

                    if (!string.IsNullOrEmpty(expectedHost))
                    {
                        string docUrl = "";
                        try
                        {
                            object v = docRoot.GetCurrentPropertyValue(UIA_ValueValuePropertyId);
                            docUrl = v as string ?? "";
                        }
                        catch { }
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

                    arr = docRoot.FindAll(TreeScope.TreeScope_Subtree, _interactiveCond);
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

        public List<ElementInfo> GetCachedElements(long hwnd)
        {
            lock (_sync)
            {
                List<ElementInfo> list;
                if (hwnd != 0 && _lastByHwnd.TryGetValue(hwnd, out list)) return list;
                if (_lastObservedHwnd != 0 && _lastByHwnd.TryGetValue(_lastObservedHwnd, out list)) return list;
                return null;
            }
        }

        public ElementInfo ResolveCachedId(string id)
        {
            if (string.IsNullOrEmpty(id)) return null;
            lock (_sync)
            {
                ElementInfo el;
                if (_idIndex.TryGetValue(id.Trim(), out el)) return el;
                return null;
            }
        }

        public void RegisterOcrElements(long hwnd, List<OcrItem> ocrItems)
        {
            if (ocrItems == null || ocrItems.Count == 0) return;
            lock (_sync)
            {
                if (hwnd != 0 && _lastObservedHwnd != 0 && hwnd != _lastObservedHwnd)
                {
                    _idIndex.Clear();
                    _lastObservedHwnd = hwnd;
                }
                else
                {
                    List<string> staleOcr = new List<string>();
                    foreach (string k in _idIndex.Keys)
                    {
                        if (k.StartsWith("O", StringComparison.OrdinalIgnoreCase)) staleOcr.Add(k);
                    }
                    for (int s = 0; s < staleOcr.Count; s++) _idIndex.Remove(staleOcr[s]);
                }
                for (int i = 0; i < ocrItems.Count; i++)
                {
                    OcrItem o = ocrItems[i];
                    ElementInfo el = new ElementInfo();
                    el.Id = "O" + o.Index.ToString(CultureInfo.InvariantCulture);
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
                    _idIndex[el.Id] = el;
                }
            }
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
                    IUIAutomationElementArray topArr = null;
                    IUIAutomationElementArray arr = null;
                    try
                    {
                    bool interactiveOnly = string.Equals(mode, "interactive_only", StringComparison.OrdinalIgnoreCase) ||
                                           string.Equals(mode, "document_only", StringComparison.OrdinalIgnoreCase);
                    bool documentOnly = string.Equals(mode, "document_only", StringComparison.OrdinalIgnoreCase);
                    IUIAutomationCondition cond = interactiveOnly ? _interactiveCond : _allUsefulCond;

                    string lowProc = (win.ProcessName ?? "").ToLowerInvariant();
                    bool isBrowserOrElectron = lowProc.Contains("chrome") || lowProc.Contains("msedge") ||
                                               lowProc.Contains("brave") || lowProc.Contains("opera") ||
                                               lowProc.Contains("vivaldi") || lowProc.Contains("firefox") ||
                                               lowProc.Contains("telegram") || lowProc.Contains("discord") ||
                                               lowProc.Contains("code");
                    bool isWebBrowser = lowProc.Contains("chrome") || lowProc.Contains("msedge") ||
                                        lowProc.Contains("brave") || lowProc.Contains("opera") ||
                                        lowProc.Contains("vivaldi") || lowProc.Contains("firefox");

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
                                            topArr = root.FindAllBuildCache(TreeScope.TreeScope_Subtree, _browserChromeCond, _cacheReq);
                                            int topLen = topArr != null ? topArr.Length : 0;
                                            int topKept = 0;
                                            int chromeMaxY = win.Top + 135;
                                            for (int t = 0; t < topLen && topKept < 8; t++)
                                            {
                                                IUIAutomationElement te = topArr.GetElement(t);
                                                if (te == null) continue;
                                                tagRECT tr = te.CachedBoundingRectangle;
                                                if (tr.bottom <= chromeMaxY && tr.right > tr.left)
                                                {
                                                    orderedRaw.Add(te);
                                                    topKept++;
                                                }
                                                else
                                                {
                                                    if (Marshal.IsComObject(te)) { try { Marshal.ReleaseComObject(te); } catch { } }
                                                }
                                            }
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
                        string rawNameFull = el.CachedName ?? "";
                        string rawAutoIdFull = el.CachedAutomationId ?? "";
                        string name = SanitizeText(rawNameFull, 80);
                        string autoId = SanitizeText(rawAutoIdFull, 48);
                        string val = SanitizeText(GetCachedString(el, UIA_ValueValuePropertyId), 64);

                        bool isTxt = (ct == 50020);
                        if (isTxt && string.IsNullOrEmpty(name) && string.IsNullOrEmpty(val))
                            continue;

                        tagRECT rc = el.CachedBoundingRectangle;
                        int w = rc.right - rc.left;
                        int h = rc.bottom - rc.top;
                        if (w <= 1 || h <= 1) continue;
                        if (!hasPopups && (rc.right < win.Left - 10 || rc.bottom < win.Top - 10 ||
                            rc.left > win.Right + 10 || rc.top > win.Bottom + 10))
                            continue;

                        bool canInv = GetCachedBool(el, UIA_IsInvokePatternAvailablePropertyId);
                        bool canVal = GetCachedBool(el, UIA_IsValuePatternAvailablePropertyId);
                        bool canRng = GetCachedBool(el, UIA_IsRangeValuePatternAvailablePropertyId);
                        bool canTog = GetCachedBool(el, UIA_IsTogglePatternAvailablePropertyId);
                        bool canSel = GetCachedBool(el, UIA_IsSelectionItemPatternAvailablePropertyId);
                        bool canExp = GetCachedBool(el, UIA_IsExpandCollapsePatternAvailablePropertyId);
                        bool canScrItem = GetCachedBool(el, UIA_IsScrollItemPatternAvailablePropertyId);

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
                        if (topArr != null && Marshal.IsComObject(topArr)) { try { Marshal.ReleaseComObject(topArr); } catch { } }
                        if (docArr != null && Marshal.IsComObject(docArr)) { try { Marshal.ReleaseComObject(docArr); } catch { } }
                        if (docRoot != null && Marshal.IsComObject(docRoot)) { try { Marshal.ReleaseComObject(docRoot); } catch { } }
                        if (root != null && Marshal.IsComObject(root)) { try { Marshal.ReleaseComObject(root); } catch { } }
                    }
                }

                if (sampleColors && collected != null && collected.Count > 0)
                {
                    try
                    {
                        int ox, oy;
                        using (System.Drawing.Bitmap bmp = ScreenCapture.CaptureWindowOrRegion(win.Hwnd, out ox, out oy))
                        {
                            int bw = bmp.Width;
                            int bh = bmp.Height;
                            System.Drawing.Rectangle lockRect = new System.Drawing.Rectangle(0, 0, bw, bh);
                            System.Drawing.Imaging.BitmapData bd = bmp.LockBits(lockRect, System.Drawing.Imaging.ImageLockMode.ReadOnly, System.Drawing.Imaging.PixelFormat.Format32bppArgb);
                            byte[] pixels = new byte[Math.Abs(bd.Stride) * bh];
                            int stride = Math.Abs(bd.Stride);
                            try
                            {
                                Marshal.Copy(bd.Scan0, pixels, 0, pixels.Length);
                            }
                            finally
                            {
                                bmp.UnlockBits(bd);
                            }
                            for (int i = 0; i < collected.Count; i++)
                            {
                                ElementInfo ei = collected[i];
                                int ew = Math.Max(1, ei.Right - ei.Left);
                                int eh = Math.Max(1, ei.Bottom - ei.Top);
                                // Sample horizontally-centered top & bottom interior padding strips (100% inside border-radius corners AND clear of center text glyphs!)
                                int dy = Math.Min(8, Math.Max(4, eh / 7));
                                int dx = Math.Min(10, Math.Max(4, ew / 6));
                                int[,] pts = new int[,]
                                {
                                    { ei.Cx - ox, (ei.Top + dy) - oy },
                                    { ei.Cx - ox, (ei.Bottom - dy) - oy },
                                    { (ei.Left + dx) - ox, ei.Cy - oy }
                                };
                                bool hasColor = false;
                                int bestR = 0, bestG = 0, bestB = 0;
                                int bestScore = -1;
                                for (int p = 0; p < 3; p++)
                                {
                                    int px = pts[p, 0];
                                    int py = pts[p, 1];
                                    if (px < 0 || px >= bw || py < 0 || py >= bh) continue;
                                    int off = py * stride + px * 4;
                                    int b = pixels[off];
                                    int g = pixels[off + 1];
                                    int r = pixels[off + 2];
                                    int maxC = Math.Max(r, Math.Max(g, b));
                                    int minC = Math.Min(r, Math.Min(g, b));
                                    int lum = (r * 299 + g * 587 + b * 114) / 1000;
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
                    }
                    catch { }
                }

                // Update ID lookup cache with fresh timestamp
                List<ElementInfo> prevList;
                _lastByHwnd.TryGetValue(win.Hwnd, out prevList);
                _lastByHwnd[win.Hwnd] = collected;
                _lastByHwndUtc[win.Hwnd] = DateTime.UtcNow;
                _lastObservedHwnd = win.Hwnd;

                _idIndex.Clear();
                for (int i = 0; i < collected.Count; i++)
                {
                    _idIndex[collected[i].Id] = collected[i];
                }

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
                        List<OcrItem> ocrItems = WinRtOcr.RecognizeBitmap(bmp, ox, oy, "ru", out usedLang);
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
                    res.TextDsl = FormatFullDsl(res, filter);
                }
                return res;
            }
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

        private static bool ContainsLatinLetters(List<string> queries)
        {
            if (queries == null) return false;
            for (int i = 0; i < queries.Count; i++)
            {
                string s = queries[i];
                if (string.IsNullOrEmpty(s)) continue;
                for (int j = 0; j < s.Length; j++)
                {
                    char c = s[j];
                    if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z')) return true;
                }
            }
            return false;
        }

        public ElementInfo FindByLiveOcr(WindowInfo win, string query, bool expandSynonyms)
        {
            if (string.IsNullOrEmpty(query)) return null;
            List<string> queries = expandSynonyms
                ? ExpandUiSynonyms(query)
                : new List<string>(query.ToLowerInvariant().Split(new char[] { '|' }, StringSplitOptions.RemoveEmptyEntries));
            for (int i = 0; i < queries.Count; i++) queries[i] = queries[i].Trim();

            long targetHwnd = win != null ? win.Hwnd : 0;
            int ox, oy;
            using (System.Drawing.Bitmap bmp = ScreenCapture.CaptureWindowOrRegion(targetHwnd, out ox, out oy))
            {
                string usedLang;
                List<OcrItem> ocrItems = WinRtOcr.RecognizeBitmap(bmp, ox, oy, "ru", out usedLang);
                if (ocrItems != null && ocrItems.Count > 0)
                {
                    RegisterOcrElements(targetHwnd, ocrItems);
                    List<ElementInfo> ocrEls = new List<ElementInfo>(ocrItems.Count);
                    for (int i = 0; i < ocrItems.Count; i++)
                    {
                        ElementInfo oe = ResolveCachedId("O" + ocrItems[i].Index.ToString(CultureInfo.InvariantCulture));
                        if (oe != null) ocrEls.Add(oe);
                    }
                    ElementInfo ruHit = MatchByQueries(ocrEls, queries, false);
                    if (ruHit != null) return ruHit;
                }

                // Bilingual fallback: Windows RU OCR frequently misreads pure English labels (e.g. "YouTube" -> "УоиТиЬе").
                // Reuse the exact same captured Bitmap with en-US OCR when query includes Latin characters!
                if (ContainsLatinLetters(queries) && !string.Equals(usedLang, "en-US", StringComparison.OrdinalIgnoreCase))
                {
                    string enLang;
                    List<OcrItem> enItems = WinRtOcr.RecognizeBitmap(bmp, ox, oy, "en-US", out enLang);
                    if (enItems != null && enItems.Count > 0)
                    {
                        RegisterOcrElements(targetHwnd, enItems);
                        List<ElementInfo> enEls = new List<ElementInfo>(enItems.Count);
                        for (int i = 0; i < enItems.Count; i++)
                        {
                            ElementInfo oe = ResolveCachedId("O" + enItems[i].Index.ToString(CultureInfo.InvariantCulture));
                            if (oe != null) enEls.Add(oe);
                        }
                        return MatchByQueries(enEls, queries, false);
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
                return p.Contains("chrome") || p.Contains("msedge") || p.Contains("brave") ||
                       p.Contains("opera") || p.Contains("vivaldi") || p.Contains("firefox") ||
                       p.Contains("browser") || p.Contains("telegram") || p.Contains("discord") ||
                       p.Contains("code") || p.Contains("electron") || p.Contains("slack") ||
                       p.Contains("spotify") || p.Contains("steam");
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
                    NativeWin32.PostMessage(ch, NativeWin32.BM_CLICK, IntPtr.Zero, IntPtr.Zero);
                    methodUsed = "Win32.PostMessage(BM_CLICK)";
                    return true;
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
                        if (double.TryParse((value ?? "").Trim(), NumberStyles.Float, CultureInfo.InvariantCulture, out numVal))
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
                    else if ((act == "click" || act == "invoke" || act == "toggle"))
                    {
                        // Standard UIA3 patterns FIRST so Electron/WinUI controls execute cleanly instead of LegacyIAccessible no-op!
                        if (el.CanInvoke && act != "toggle")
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
                        string piece = !string.IsNullOrEmpty(el.Value) ? el.Value : el.Name;
                        if (string.IsNullOrEmpty(piece)) continue;
                        if (q != null)
                        {
                            if (!(el.Name ?? "").ToLowerInvariant().Contains(q) &&
                                !(el.Value ?? "").ToLowerInvariant().Contains(q))
                                continue;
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
                    arr = root.FindAllBuildCache(TreeScope.TreeScope_Subtree, _allUsefulCond, _cacheReq);
                    int len = arr != null ? arr.Length : 0;
                    StringBuilder sb = new StringBuilder();
                    for (int i = 0; i < len; i++)
                    {
                        IUIAutomationElement el = arr.GetElement(i);
                        if (el == null) continue;
                        try
                        {
                            string name = el.CachedName ?? "";
                            string autoId = el.CachedAutomationId ?? "";
                            string val = GetCachedString(el, UIA_ValueValuePropertyId);
                            if (q != null)
                            {
                                if (!name.ToLowerInvariant().Contains(q) && !autoId.ToLowerInvariant().Contains(q) && !val.ToLowerInvariant().Contains(q))
                                    continue;
                            }
                            string piece = !string.IsNullOrEmpty(val) ? val : name;
                            if (!string.IsNullOrEmpty(piece))
                            {
                                if (sb.Length > 0) sb.Append('\n');
                                sb.Append(piece);
                            }
                        }
                        finally
                        {
                            ReleaseComSafe(el);
                        }
                    }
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

            // Strategy 0: Exact RuntimeId lookup inside target window (100% occlusion-proof even behind other windows!)
            if (hwnd != 0 && el.RuntimeId != null && el.RuntimeId.Length > 0)
            {
                IUIAutomationElement root = null;
                IUIAutomationCondition ridCond = null;
                try
                {
                    root = _uia.ElementFromHandle(new IntPtr(hwnd));
                    if (root != null)
                    {
                        ridCond = _uia.CreatePropertyCondition(UIA_RuntimeIdPropertyId, el.RuntimeId);
                        IUIAutomationElement exact = root.FindFirst(TreeScope.TreeScope_Subtree, ridCond);
                        if (exact != null) return exact;
                    }
                }
                catch { }
                finally
                {
                    ReleaseComSafe(ridCond);
                    ReleaseComSafe(root);
                }
            }

            // Strategy 1: O(1) ElementFromPoint check (1-5ms) — strictly verify target PID so overlapping windows NEVER hijack the hit!
            if (el.Cx > 0 || el.Cy > 0)
            {
                IUIAutomationElement hit = null;
                bool matchedHit = false;
                try
                {
                    tagPOINT pt;
                    pt.x = el.Cx;
                    pt.y = el.Cy;
                    hit = _uia.ElementFromPoint(pt);
                    if (hit != null && hit.CurrentControlType == el.ControlTypeId)
                    {
                        bool pidOk = (targetPid == 0) || (hit.CurrentProcessId == targetPid);
                        if (pidOk && (string.IsNullOrEmpty(matchName) || string.Equals(hit.CurrentName, matchName, StringComparison.Ordinal)))
                        {
                            matchedHit = true;
                            return hit;
                        }
                    }
                }
                catch { }
                finally
                {
                    if (!matchedHit) ReleaseComSafe(hit);
                }
            }

            // Strategy 2: AutomationId + ControlType inside target window
            if (hwnd != 0 && !string.IsNullOrEmpty(matchAutoId))
            {
                IUIAutomationElement root = null;
                IUIAutomationCondition c1 = null;
                IUIAutomationCondition c2 = null;
                IUIAutomationCondition both = null;
                try
                {
                    root = _uia.ElementFromHandle(new IntPtr(hwnd));
                    if (root != null)
                    {
                        c1 = _uia.CreatePropertyCondition(UIA_AutomationIdPropertyId, matchAutoId);
                        c2 = _uia.CreatePropertyCondition(UIA_ControlTypePropertyId, el.ControlTypeId);
                        both = _uia.CreateAndCondition(c1, c2);
                        IUIAutomationElement found = root.FindFirst(TreeScope.TreeScope_Subtree, both);
                        if (found != null) return found;
                    }
                }
                catch { }
                finally
                {
                    ReleaseComSafe(both);
                    ReleaseComSafe(c2);
                    ReleaseComSafe(c1);
                    ReleaseComSafe(root);
                }
            }

            // Strategy 3: Name + ControlType inside target window — pick match NEAREST to cached (Cx, Cy) to avoid clicking wrong duplicate!
            if (hwnd != 0 && !string.IsNullOrEmpty(matchName))
            {
                IUIAutomationElement root = null;
                IUIAutomationCondition c1 = null;
                IUIAutomationCondition c2 = null;
                IUIAutomationCondition both = null;
                IUIAutomationElementArray arr = null;
                try
                {
                    root = _uia.ElementFromHandle(new IntPtr(hwnd));
                    if (root != null)
                    {
                        c1 = _uia.CreatePropertyCondition(UIA_NamePropertyId, matchName);
                        c2 = _uia.CreatePropertyCondition(UIA_ControlTypePropertyId, el.ControlTypeId);
                        both = _uia.CreateAndCondition(c1, c2);
                        arr = root.FindAll(TreeScope.TreeScope_Subtree, both);
                        int len = arr != null ? arr.Length : 0;
                        IUIAutomationElement nearest = null;
                        int bestDist = int.MaxValue;
                        for (int i = 0; i < len && i < 24; i++)
                        {
                            IUIAutomationElement cand = arr.GetElement(i);
                            if (cand == null) continue;
                            tagRECT rc = cand.CurrentBoundingRectangle;
                            int cx = (rc.left + rc.right) / 2;
                            int cy = (rc.top + rc.bottom) / 2;
                            int dist = Math.Abs(cx - el.Cx) + Math.Abs(cy - el.Cy);
                            if (dist < bestDist)
                            {
                                ReleaseComSafe(nearest);
                                bestDist = dist;
                                nearest = cand;
                            }
                            else
                            {
                                ReleaseComSafe(cand);
                            }
                        }
                        if (nearest != null) return nearest;
                    }
                }
                catch { }
                finally
                {
                    ReleaseComSafe(arr);
                    ReleaseComSafe(both);
                    ReleaseComSafe(c2);
                    ReleaseComSafe(c1);
                    ReleaseComSafe(root);
                }
            }

            return null;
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
            sb.AppendFormat(CultureInfo.InvariantCulture, "[{0}] {1}", el.Id, el.ShortType);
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
            try
            {
                object v = el.GetCachedPropertyValue(propId);
                if (v is bool) return (bool)v;
                if (v is int) return (int)v != 0;
            }
            catch { }
            return false;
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
            return s.Replace("\\", "\\\\").Replace("\"", "'");
        }
    }
}
