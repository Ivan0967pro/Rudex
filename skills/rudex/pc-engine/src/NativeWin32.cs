using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

namespace WinPilot
{
    public class WindowInfo
    {
        public long Hwnd;
        public string Title;
        public string ClassName;
        public int Pid;
        public string ProcessName;
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
        public bool IsForeground;
        public bool IsMinimized;
        public bool IsMaximized;
    }

    public static class NativeWin32
    {
        public const int SW_HIDE = 0;
        public const int SW_SHOWNORMAL = 1;
        public const int SW_SHOWMINIMIZED = 2;
        public const int SW_SHOWMAXIMIZED = 3;
        public const int SW_SHOWNOACTIVATE = 4;
        public const int SW_SHOWMINNOACTIVE = 7;
        public const int SW_SHOWNA = 8;
        public const int SW_RESTORE = 9;

        public const uint WM_CLOSE = 0x0010;
        public const uint WM_SETTEXT = 0x000C;
        public const uint WM_GETTEXT = 0x000D;
        public const uint WM_GETTEXTLENGTH = 0x000E;
        public const uint WM_KEYDOWN = 0x0100;
        public const uint WM_KEYUP = 0x0101;
        public const uint WM_CHAR = 0x0102;
        public const uint WM_MOUSEMOVE = 0x0200;
        public const uint WM_LBUTTONDOWN = 0x0201;
        public const uint WM_LBUTTONUP = 0x0202;
        public const uint WM_LBUTTONDBLCLK = 0x0203;
        public const uint WM_RBUTTONDOWN = 0x0204;
        public const uint WM_RBUTTONUP = 0x0205;
        public const uint WM_MBUTTONDOWN = 0x0207;
        public const uint WM_MBUTTONUP = 0x0208;
        public const uint WM_MOUSEWHEEL = 0x020A;
        public const uint WM_MOUSEHWHEEL = 0x020E;
        public const uint GA_ROOT = 2;
        public const uint MONITOR_DEFAULTTONEAREST = 2;
        public const uint TH32CS_SNAPPROCESS = 0x00000002;
        public const uint MK_LBUTTON = 0x0001;
        public const uint MK_RBUTTON = 0x0002;
        public const uint MK_MBUTTON = 0x0010;
        public const uint CWP_SKIPINVISIBLE = 0x0001;
        public const uint CWP_SKIPDISABLED = 0x0002;
        public const uint CWP_SKIPTRANSPARENT = 0x0004;
        public const uint BM_GETCHECK = 0x00F0;
        public const uint BM_CLICK = 0x00F5;
        public const uint EM_GETPASSWORDCHAR = 0x00D2;
        public const int GWL_STYLE = -16;
        public const int BS_TYPEMASK = 0x0F;
        public const int ES_PASSWORD = 0x0020;
        public const uint PW_RENDERFULLCONTENT = 0x00000002;
        public const int SRCCOPY = 0x00CC0020;

        public const int DWMWA_EXTENDED_FRAME_BOUNDS = 9;
        public const int DWMWA_CLOAKED = 14;

        public const uint INPUT_MOUSE = 0;
        public const uint INPUT_KEYBOARD = 1;

        public const uint MOUSEEVENTF_MOVE = 0x0001;
        public const uint MOUSEEVENTF_LEFTDOWN = 0x0002;
        public const uint MOUSEEVENTF_LEFTUP = 0x0004;
        public const uint MOUSEEVENTF_RIGHTDOWN = 0x0008;
        public const uint MOUSEEVENTF_RIGHTUP = 0x0010;
        public const uint MOUSEEVENTF_MIDDLEDOWN = 0x0020;
        public const uint MOUSEEVENTF_MIDDLEUP = 0x0040;
        public const uint MOUSEEVENTF_WHEEL = 0x0800;
        public const uint MOUSEEVENTF_HWHEEL = 0x01000;
        public const uint MOUSEEVENTF_VIRTUALDESK = 0x4000;
        public const uint MOUSEEVENTF_ABSOLUTE = 0x8000;

        public const uint KEYEVENTF_EXTENDEDKEY = 0x0001;
        public const uint KEYEVENTF_KEYUP = 0x0002;
        public const uint KEYEVENTF_UNICODE = 0x0004;
        public const uint KEYEVENTF_SCANCODE = 0x0008;

        public const uint MAPVK_VK_TO_VSC = 0;
        public const uint CF_UNICODETEXT = 13;
        public const uint GMEM_MOVEABLE = 0x0002;

        public const int SM_CXSCREEN = 0;
        public const int SM_CYSCREEN = 1;
        public const int SM_XVIRTUALSCREEN = 76;
        public const int SM_YVIRTUALSCREEN = 77;
        public const int SM_CXVIRTUALSCREEN = 78;
        public const int SM_CYVIRTUALSCREEN = 79;

        [StructLayout(LayoutKind.Sequential)]
        public struct RECT
        {
            public int Left;
            public int Top;
            public int Right;
            public int Bottom;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct POINT
        {
            public int X;
            public int Y;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct MOUSEINPUT
        {
            public int dx;
            public int dy;
            public int mouseData;
            public uint dwFlags;
            public uint time;
            public IntPtr dwExtraInfo;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct KEYBDINPUT
        {
            public ushort wVk;
            public ushort wScan;
            public uint dwFlags;
            public uint time;
            public IntPtr dwExtraInfo;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct HARDWAREINPUT
        {
            public uint uMsg;
            public ushort wParamL;
            public ushort wParamH;
        }

        [StructLayout(LayoutKind.Explicit)]
        public struct INPUT_UNION
        {
            [FieldOffset(0)] public MOUSEINPUT mi;
            [FieldOffset(0)] public KEYBDINPUT ki;
            [FieldOffset(0)] public HARDWAREINPUT hi;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct INPUT
        {
            public uint type;
            public INPUT_UNION u;
        }

        public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

        [DllImport("user32.dll")]
        private static extern bool SetProcessDpiAwarenessContext(IntPtr dpiContext);

        [DllImport("shcore.dll")]
        private static extern int SetProcessDpiAwareness(int awareness);

        [DllImport("user32.dll")]
        private static extern bool SetProcessDPIAware();

        [DllImport("user32.dll")]
        public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

        [DllImport("user32.dll")]
        public static extern bool EnumChildWindows(IntPtr hWndParent, EnumWindowsProc lpEnumFunc, IntPtr lParam);

        [DllImport("user32.dll")]
        public static extern bool IsWindowEnabled(IntPtr hWnd);

        [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW")]
        public static extern IntPtr GetWindowLongPtr64(IntPtr hWnd, int nIndex);

        [DllImport("user32.dll", EntryPoint = "GetWindowLongW")]
        public static extern int GetWindowLong32(IntPtr hWnd, int nIndex);

        public const int GWL_EXSTYLE = -20;
        public const long WS_EX_TOPMOST = 0x00000008L;

        public static int GetWindowStyle(IntPtr hWnd)
        {
            if (IntPtr.Size == 8) return (int)GetWindowLongPtr64(hWnd, GWL_STYLE).ToInt64();
            return GetWindowLong32(hWnd, GWL_STYLE);
        }

        public static long GetWindowExStyle(IntPtr hWnd)
        {
            if (IntPtr.Size == 8) return GetWindowLongPtr64(hWnd, GWL_EXSTYLE).ToInt64();
            return (long)GetWindowLong32(hWnd, GWL_EXSTYLE);
        }

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        public static extern IntPtr SendMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        public static extern IntPtr SendMessage(IntPtr hWnd, uint Msg, IntPtr wParam, string lParam);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        public static extern IntPtr SendMessage(IntPtr hWnd, uint Msg, IntPtr wParam, StringBuilder lParam);

        [DllImport("user32.dll")]
        public static extern bool IsWindow(IntPtr hWnd);

        [DllImport("user32.dll")]
        public static extern bool IsWindowVisible(IntPtr hWnd);

        [DllImport("user32.dll")]
        public static extern bool IsIconic(IntPtr hWnd);

        [DllImport("user32.dll")]
        public static extern bool IsZoomed(IntPtr hWnd);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        public static extern int GetWindowTextLength(IntPtr hWnd);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        public static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);

        [DllImport("user32.dll")]
        public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out int lpdwProcessId);

        [DllImport("user32.dll")]
        public static extern IntPtr GetForegroundWindow();

        [DllImport("user32.dll")]
        public static extern bool SetForegroundWindow(IntPtr hWnd);

        [DllImport("user32.dll")]
        public static extern bool BringWindowToTop(IntPtr hWnd);

        [DllImport("user32.dll")]
        public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

        [DllImport("user32.dll")]
        public static extern bool ShowWindowAsync(IntPtr hWnd, int nCmdShow);

        [DllImport("user32.dll")]
        public static extern bool MoveWindow(IntPtr hWnd, int X, int Y, int nWidth, int nHeight, bool bRepaint);

        public static readonly IntPtr HWND_TOPMOST = new IntPtr(-1);
        public static readonly IntPtr HWND_BOTTOM = new IntPtr(1);
        public const uint SWP_NOSIZE = 0x0001;
        public const uint SWP_NOMOVE = 0x0002;
        public const uint SWP_NOACTIVATE = 0x0010;
        public const uint SWP_SHOWWINDOW = 0x0040;

        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);

        [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern bool PostMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);

        public const uint SMTO_ABORTIFHUNG = 0x0002;

        [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern IntPtr SendMessageTimeout(
            IntPtr hWnd, uint Msg, IntPtr wParam, string lParam,
            uint fuFlags, uint uTimeout, out IntPtr lpdwResult);

        [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern IntPtr SendMessageTimeout(
            IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam,
            uint fuFlags, uint uTimeout, out IntPtr lpdwResult);

        [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern IntPtr SendMessageTimeout(
            IntPtr hWnd, uint Msg, IntPtr wParam, StringBuilder lParam,
            uint fuFlags, uint uTimeout, out IntPtr lpdwResult);

        [DllImport("user32.dll")]
        public static extern bool ScreenToClient(IntPtr hWnd, ref POINT lpPoint);

        [DllImport("user32.dll")]
        public static extern IntPtr ChildWindowFromPointEx(IntPtr hwndParent, POINT pt, uint uFlags);

        [DllImport("user32.dll")]
        public static extern IntPtr WindowFromPoint(POINT pt);

        [DllImport("user32.dll")]
        public static extern IntPtr GetAncestor(IntPtr hwnd, uint gaFlags);

        [DllImport("user32.dll")]
        public static extern IntPtr GetParent(IntPtr hWnd);

        [DllImport("user32.dll")]
        private static extern uint GetDpiForWindow(IntPtr hwnd);

        [DllImport("user32.dll")]
        private static extern IntPtr MonitorFromPoint(POINT pt, uint dwFlags);

        [DllImport("shcore.dll")]
        private static extern int GetDpiForMonitor(IntPtr hmonitor, int dpiType, out uint dpiX, out uint dpiY);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        public static extern uint RegisterClipboardFormat(string lpszFormat);

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Auto)]
        public struct MEMORYSTATUSEX
        {
            public uint dwLength;
            public uint dwMemoryLoad;
            public ulong ullTotalPhys;
            public ulong ullAvailPhys;
            public ulong ullTotalPageFile;
            public ulong ullAvailPageFile;
            public ulong ullTotalVirtual;
            public ulong ullAvailVirtual;
            public ulong ullAvailExtendedVirtual;
        }

        [DllImport("kernel32.dll", CharSet = CharSet.Auto, SetLastError = true)]
        public static extern bool GlobalMemoryStatusEx(ref MEMORYSTATUSEX lpBuffer);

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        public struct PROCESSENTRY32
        {
            public uint dwSize;
            public uint cntUsage;
            public uint th32ProcessID;
            public IntPtr th32DefaultHeapID;
            public uint th32ModuleID;
            public uint cntThreads;
            public uint th32ParentProcessID;
            public int pcPriClassBase;
            public uint dwFlags;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)]
            public string szExeFile;
        }

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern IntPtr CreateToolhelp32Snapshot(uint dwFlags, uint th32ProcessID);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern bool Process32First(IntPtr hSnapshot, ref PROCESSENTRY32 lppe);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern bool Process32Next(IntPtr hSnapshot, ref PROCESSENTRY32 lppe);

        public static int GetWindowDpiSafe(IntPtr hwnd)
        {
            try
            {
                if (hwnd != IntPtr.Zero)
                {
                    uint d = GetDpiForWindow(hwnd);
                    if (d >= 48 && d <= 480) return (int)d;
                }
            }
            catch { }
            return 96;
        }

        public static IntPtr MakeLParam(int loWord, int hiWord)
        {
            uint packed = (((uint)hiWord & 0xFFFFu) << 16) | ((uint)loWord & 0xFFFFu);
            if (IntPtr.Size == 8) return new IntPtr((long)packed);
            return new IntPtr(unchecked((int)packed));
        }

        public static IntPtr ResolveDeepChildAtScreenPoint(IntPtr rootHwnd, int screenX, int screenY, out int clientX, out int clientY)
        {
            IntPtr cur = rootHwnd;
            POINT pt;
            pt.X = screenX;
            pt.Y = screenY;
            ScreenToClient(cur, ref pt);
            clientX = pt.X;
            clientY = pt.Y;
            for (int depth = 0; depth < 12; depth++)
            {
                POINT cPt;
                cPt.X = screenX;
                cPt.Y = screenY;
                if (!ScreenToClient(cur, ref cPt)) break;
                IntPtr child = ChildWindowFromPointEx(cur, cPt, CWP_SKIPINVISIBLE | CWP_SKIPDISABLED | CWP_SKIPTRANSPARENT);
                if (child == IntPtr.Zero || child == cur) break;
                cur = child;
                POINT nextPt;
                nextPt.X = screenX;
                nextPt.Y = screenY;
                if (ScreenToClient(cur, ref nextPt))
                {
                    clientX = nextPt.X;
                    clientY = nextPt.Y;
                }
            }

            // Chromium/Electron/Telegram D3D swapchain surface ("Intermediate D3D Window") ignores posted mouse/key messages:
            // redirect to sibling Chrome_RenderWidgetHostHWND or parent window so background input lands on the real input HWND!
            try
            {
                StringBuilder sbCurCls = new StringBuilder(128);
                GetClassName(cur, sbCurCls, sbCurCls.Capacity);
                string curCls = sbCurCls.ToString();
                if (curCls.IndexOf("Intermediate D3D", StringComparison.OrdinalIgnoreCase) >= 0)
                {
                    IntPtr parent = GetParent(cur);
                    IntPtr searchRoot = (parent != IntPtr.Zero && IsWindow(parent)) ? parent : rootHwnd;
                    IntPtr renderHost = IntPtr.Zero;
                    EnumChildWindows(searchRoot, delegate(IntPtr sib, IntPtr lp)
                    {
                        if (!IsWindowVisible(sib)) return true;
                        StringBuilder sbSib = new StringBuilder(128);
                        GetClassName(sib, sbSib, sbSib.Capacity);
                        if (sbSib.ToString().IndexOf("Chrome_RenderWidgetHostHWND", StringComparison.OrdinalIgnoreCase) >= 0)
                        {
                            renderHost = sib;
                            return false;
                        }
                        return true;
                    }, IntPtr.Zero);
                    cur = renderHost != IntPtr.Zero ? renderHost : searchRoot;
                    POINT fixPt;
                    fixPt.X = screenX;
                    fixPt.Y = screenY;
                    if (ScreenToClient(cur, ref fixPt))
                    {
                        clientX = fixPt.X;
                        clientY = fixPt.Y;
                    }
                }
            }
            catch { }
            return cur;
        }

        public static void ShowWindowNoActivateSafe(IntPtr hwnd)
        {
            if (hwnd == IntPtr.Zero || !IsWindow(hwnd)) return;
            try
            {
                ShowWindowAsync(hwnd, SW_SHOWNOACTIVATE);
            }
            catch { }
        }

        public static void TuckWindowBehindUser(IntPtr targetHwnd, IntPtr userFgHwnd, bool minimize)
        {
            if (targetHwnd == IntPtr.Zero || !IsWindow(targetHwnd)) return;
            if (targetHwnd == userFgHwnd) return;
            try
            {
                if (minimize)
                {
                    ShowWindowAsync(targetHwnd, SW_SHOWMINNOACTIVE);
                }
                else
                {
                    IntPtr insertAfter = (userFgHwnd != IntPtr.Zero && IsWindow(userFgHwnd)) ? userFgHwnd : HWND_BOTTOM;
                    SetWindowPos(targetHwnd, insertAfter, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
                }
                if (userFgHwnd != IntPtr.Zero && IsWindow(userFgHwnd) && GetForegroundWindow() == targetHwnd)
                {
                    FocusWindow(userFgHwnd);
                }
            }
            catch { }
        }

        [DllImport("user32.dll")]
        public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);

        [DllImport("user32.dll")]
        public static extern bool AllowSetForegroundWindow(int dwProcessId);

        public const int ASFW_ANY = -1;
        public const uint CF_BITMAP = 2;
        public const uint CF_DIB = 8;

        [DllImport("kernel32.dll")]
        public static extern uint GetCurrentThreadId();

        [DllImport("user32.dll")]
        public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

        [DllImport("dwmapi.dll")]
        public static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out int pvAttribute, int cbAttribute);

        [DllImport("dwmapi.dll")]
        public static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out RECT pvAttribute, int cbAttribute);

        [DllImport("user32.dll")]
        public static extern int GetSystemMetrics(int nIndex);

        [DllImport("user32.dll")]
        public static extern bool GetCursorPos(out POINT lpPoint);

        [DllImport("user32.dll")]
        public static extern bool SetCursorPos(int X, int Y);

        [DllImport("user32.dll")]
        public static extern short GetAsyncKeyState(int vKey);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);

        [DllImport("user32.dll")]
        public static extern uint MapVirtualKey(uint uCode, uint uMapType);

        [DllImport("user32.dll")]
        public static extern IntPtr GetKeyboardLayout(uint idThread);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        public static extern IntPtr LoadKeyboardLayout(string pwszKLID, uint Flags);

        public const uint WM_INPUTLANGCHANGEREQUEST = 0x0050;

        [DllImport("user32.dll")]
        public static extern IntPtr GetDC(IntPtr hWnd);

        [DllImport("user32.dll")]
        public static extern int ReleaseDC(IntPtr hWnd, IntPtr hDC);

        [DllImport("gdi32.dll")]
        public static extern IntPtr CreateCompatibleDC(IntPtr hdc);

        [DllImport("gdi32.dll")]
        public static extern bool DeleteDC(IntPtr hdc);

        [DllImport("gdi32.dll")]
        public static extern IntPtr CreateCompatibleBitmap(IntPtr hdc, int cx, int cy);

        [DllImport("gdi32.dll")]
        public static extern IntPtr SelectObject(IntPtr hdc, IntPtr h);

        [DllImport("gdi32.dll")]
        public static extern bool DeleteObject(IntPtr ho);

        [DllImport("gdi32.dll")]
        public static extern bool BitBlt(IntPtr hdc, int x, int y, int cx, int cy, IntPtr hdcSrc, int x1, int y1, int rop);

        [DllImport("user32.dll")]
        public static extern bool PrintWindow(IntPtr hwnd, IntPtr hdcBlt, uint nFlags);

        public const uint WDA_NONE = 0x00000000;
        public const uint WDA_EXCLUDEFROMCAPTURE = 0x00000011;

        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool SetWindowDisplayAffinity(IntPtr hWnd, uint dwAffinity);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool OpenClipboard(IntPtr hWndNewOwner);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool CloseClipboard();

        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool EmptyClipboard();

        [DllImport("user32.dll", SetLastError = true)]
        public static extern IntPtr GetClipboardData(uint uFormat);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern IntPtr SetClipboardData(uint uFormat, IntPtr hMem);

        [DllImport("user32.dll")]
        public static extern bool IsClipboardFormatAvailable(uint format);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern IntPtr GlobalAlloc(uint uFlags, UIntPtr dwBytes);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern IntPtr GlobalLock(IntPtr hMem);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern bool GlobalUnlock(IntPtr hMem);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern IntPtr GlobalFree(IntPtr hMem);

        [DllImport("winmm.dll")]
        public static extern uint timeBeginPeriod(uint uPeriod);

        [DllImport("winmm.dll")]
        public static extern uint timeEndPeriod(uint uPeriod);

        public const uint PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;
        public const uint CF_HDROP = 15;
        public const uint KEYEVENTF_EXTENDED = 0x0001;

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern IntPtr OpenProcess(uint dwDesiredAccess, bool bInheritHandle, int dwProcessId);

        [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        public static extern bool QueryFullProcessImageName(IntPtr hProcess, int dwFlags, StringBuilder lpExeName, ref int lpdwSize);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern bool CloseHandle(IntPtr hObject);

        [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
        public static extern uint DragQueryFile(IntPtr hDrop, uint iFile, StringBuilder lpszFile, int cch);

        [DllImport("user32.dll")]
        public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);

        [DllImport("gdi32.dll")]
        public static extern bool StretchBlt(IntPtr hdcDest, int xDest, int yDest, int wDest, int hDest, IntPtr hdcSrc, int xSrc, int ySrc, int wSrc, int hSrc, int rop);

        [DllImport("gdi32.dll")]
        public static extern int SetStretchBltMode(IntPtr hdc, int mode);

        [DllImport("oleacc.dll")]
        private static extern int AccessibleObjectFromWindow(IntPtr hwnd, uint dwId, ref Guid riid, [MarshalAs(UnmanagedType.IUnknown)] out object ppvObject);

        private static readonly object _pidCacheLock = new object();
        private static readonly Dictionary<int, string> _pidNameCache = new Dictionary<int, string>();
        private static DateTime _pidCacheClearedUtc = DateTime.UtcNow;

        public static string FastGetProcessName(int pid)
        {
            if (pid <= 4) return "";
            lock (_pidCacheLock)
            {
                if ((DateTime.UtcNow - _pidCacheClearedUtc).TotalSeconds > 45.0 || _pidNameCache.Count > 2048)
                {
                    _pidNameCache.Clear();
                    _pidCacheClearedUtc = DateTime.UtcNow;
                }
                string cached;
                if (_pidNameCache.TryGetValue(pid, out cached)) return cached;
            }

            string name = "";
            IntPtr hProc = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
            if (hProc != IntPtr.Zero)
            {
                try
                {
                    StringBuilder sb = new StringBuilder(512);
                    int cap = sb.Capacity;
                    if (QueryFullProcessImageName(hProc, 0, sb, ref cap) && cap > 0)
                    {
                        string full = sb.ToString(0, cap);
                        int slash = full.LastIndexOf('\\');
                        string baseName = slash >= 0 ? full.Substring(slash + 1) : full;
                        if (baseName.EndsWith(".exe", StringComparison.OrdinalIgnoreCase))
                            baseName = baseName.Substring(0, baseName.Length - 4);
                        name = baseName;
                    }
                }
                finally
                {
                    CloseHandle(hProc);
                }
            }

            if (name.Length > 0)
            {
                lock (_pidCacheLock)
                {
                    _pidNameCache[pid] = name;
                }
            }
            return name;
        }

        public static void WakeAccessibility(IntPtr hwnd)
        {
            if (hwnd == IntPtr.Zero) return;
            try
            {
                Guid iid = new Guid("618736E0-3C3D-11CF-810C-00AA00389B71"); // IAccessible
                object acc = null;
                try
                {
                    AccessibleObjectFromWindow(hwnd, 0xFFFFFFFCu, ref iid, out acc);
                }
                finally
                {
                    if (acc != null && Marshal.IsComObject(acc)) { try { Marshal.ReleaseComObject(acc); } catch { } }
                }
                EnumChildWindows(hwnd, delegate(IntPtr child, IntPtr lp)
                {
                    StringBuilder sbCls = new StringBuilder(64);
                    GetClassName(child, sbCls, sbCls.Capacity);
                    string cls = sbCls.ToString();
                    if (cls.IndexOf("RenderWidgetHostHWND", StringComparison.OrdinalIgnoreCase) >= 0 ||
                        cls.IndexOf("Intermediate D3D", StringComparison.OrdinalIgnoreCase) >= 0)
                    {
                        object childAcc = null;
                        try
                        {
                            AccessibleObjectFromWindow(child, 0xFFFFFFFCu, ref iid, out childAcc);
                        }
                        catch { }
                        finally
                        {
                            if (childAcc != null && Marshal.IsComObject(childAcc)) { try { Marshal.ReleaseComObject(childAcc); } catch { } }
                        }
                    }
                    return true;
                }, IntPtr.Zero);
            }
            catch { }
        }

        public static IntPtr GetForegroundKeyboardLayout()
        {
            try
            {
                IntPtr fg = GetForegroundWindow();
                if (fg == IntPtr.Zero) return IntPtr.Zero;
                int pid;
                uint tid = GetWindowThreadProcessId(fg, out pid);
                return GetKeyboardLayout(tid);
            }
            catch { return IntPtr.Zero; }
        }

        public static void RestoreForegroundKeyboardLayout(IntPtr hkl)
        {
            if (hkl == IntPtr.Zero) return;
            try
            {
                IntPtr fg = GetForegroundWindow();
                if (fg == IntPtr.Zero) return;
                int pid;
                uint tid = GetWindowThreadProcessId(fg, out pid);
                if (GetKeyboardLayout(tid) == hkl) return;
                PostMessage(fg, WM_INPUTLANGCHANGEREQUEST, IntPtr.Zero, hkl);
            }
            catch { }
        }

        public static void EnsureForegroundKeyboardLayout(bool wantRussian)
        {
            try
            {
                IntPtr fg = GetForegroundWindow();
                if (fg == IntPtr.Zero) return;
                int pid;
                uint tid = GetWindowThreadProcessId(fg, out pid);
                IntPtr curHkl = GetKeyboardLayout(tid);
                int langId = (int)(curHkl.ToInt64() & 0xFFFFL);
                int targetLang = wantRussian ? 0x0419 : 0x0409;
                if (langId == targetLang) return;

                string klid = wantRussian ? "00000419" : "00000409";
                IntPtr loaded = LoadKeyboardLayout(klid, 1u);
                if (loaded == IntPtr.Zero)
                {
                    loaded = new IntPtr(wantRussian ? 0x04190419 : 0x04090409);
                }
                PostMessage(fg, WM_INPUTLANGCHANGEREQUEST, IntPtr.Zero, loaded);
                Thread.Sleep(18);
            }
            catch { }
        }

        public static void SendMediaKey(string action)
        {
            byte vk = 0;
            string a = (action ?? "").Trim().ToLowerInvariant();
            if (a == "play" || a == "pause" || a == "play_pause" || a == "toggle") vk = 0xB3;
            else if (a == "next" || a == "next_track") vk = 0xB0;
            else if (a == "prev" || a == "prev_track" || a == "previous") vk = 0xB1;
            else if (a == "stop") vk = 0xB2;
            else if (a == "mute" || a == "vol_mute") vk = 0xAD;
            else if (a == "vol_down" || a == "voldown" || a == "down") vk = 0xAE;
            else if (a == "vol_up" || a == "volup" || a == "up") vk = 0xAF;
            if (vk == 0) throw new ArgumentException("Unknown media action: " + action);

            keybd_event(vk, 0, KEYEVENTF_EXTENDED, UIntPtr.Zero);
            keybd_event(vk, 0, KEYEVENTF_EXTENDED | KEYEVENTF_KEYUP, UIntPtr.Zero);
        }

        public static List<string> GetClipboardFiles()
        {
            List<string> files = new List<string>();
            for (int attempt = 0; attempt < 4; attempt++)
            {
                if (OpenClipboard(IntPtr.Zero))
                {
                    try
                    {
                        if (!IsClipboardFormatAvailable(CF_HDROP)) return files;
                        IntPtr hDrop = GetClipboardData(CF_HDROP);
                        if (hDrop == IntPtr.Zero) return files;
                        uint count = DragQueryFile(hDrop, 0xFFFFFFFFu, null, 0);
                        for (uint i = 0; i < count && i < 64; i++)
                        {
                            StringBuilder sb = new StringBuilder(1024);
                            uint len = DragQueryFile(hDrop, i, sb, sb.Capacity);
                            if (len > 0) files.Add(sb.ToString());
                        }
                        return files;
                    }
                    finally
                    {
                        CloseClipboard();
                    }
                }
                Thread.Sleep(8);
            }
            return files;
        }

        public static bool SetClipboardFiles(List<string> paths)
        {
            if (paths == null || paths.Count == 0) return false;
            StringBuilder joined = new StringBuilder();
            int valid = 0;
            for (int i = 0; i < paths.Count; i++)
            {
                string p = paths[i];
                if (string.IsNullOrEmpty(p)) continue;
                joined.Append(p).Append('\0');
                valid++;
            }
            if (valid == 0) return false;
            joined.Append('\0');
            char[] chars = joined.ToString().ToCharArray();
            int headerBytes = 20; // DROPFILES struct (20 bytes)
            int totalBytes = headerBytes + chars.Length * 2;

            for (int attempt = 0; attempt < 5; attempt++)
            {
                if (OpenClipboard(IntPtr.Zero))
                {
                    try
                    {
                        EmptyClipboard();
                        IntPtr hMem = GlobalAlloc(GMEM_MOVEABLE, new UIntPtr((uint)totalBytes));
                        if (hMem == IntPtr.Zero) return false;
                        IntPtr pMem = GlobalLock(hMem);
                        if (pMem == IntPtr.Zero)
                        {
                            GlobalFree(hMem);
                            return false;
                        }
                        try
                        {
                            // DROPFILES: pFiles=20, pt=(0,0), fNC=0, fWide=1
                            Marshal.WriteInt32(pMem, 0, headerBytes);
                            Marshal.WriteInt32(pMem, 4, 0);
                            Marshal.WriteInt32(pMem, 8, 0);
                            Marshal.WriteInt32(pMem, 12, 0);
                            Marshal.WriteInt32(pMem, 16, 1);
                            Marshal.Copy(chars, 0, new IntPtr(pMem.ToInt64() + headerBytes), chars.Length);
                        }
                        finally
                        {
                            GlobalUnlock(hMem);
                        }
                        if (SetClipboardData(CF_HDROP, hMem) == IntPtr.Zero)
                        {
                            GlobalFree(hMem);
                            return false;
                        }
                        return true;
                    }
                    finally
                    {
                        CloseClipboard();
                    }
                }
                Thread.Sleep(10);
            }
            return false;
        }

        public static bool IsPaintModalActive(List<WindowInfo> wins)
        {
            if (wins == null) return false;
            for (int i = 0; i < wins.Count; i++)
            {
                WindowInfo w = wins[i];
                if (w == null) continue;
                string proc = (w.ProcessName ?? "").ToLowerInvariant();
                if (!proc.Contains("mspaint")) continue;
                string t = (w.Title ?? "").ToLowerInvariant();
                if (w.ClassName == "#32770" || t.Contains("свойства") || t.Contains("properties") || t.Contains("изменить цвета") || t.Contains("edit colors"))
                    return true;
            }
            return false;
        }

        public static void InitDpiAwareness()
        {
            try
            {
                // DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = -4 (Win10 1703+)
                if (SetProcessDpiAwarenessContext(new IntPtr(-4))) return;
            }
            catch { }
            try
            {
                // PROCESS_PER_MONITOR_DPI_AWARE = 2 (Win8.1 / Win10 pre-1703 fallback)
                if (SetProcessDpiAwareness(2) == 0) return;
            }
            catch { }
            try { SetProcessDPIAware(); } catch { }
        }

        private static volatile bool _cursorStartedInCorner;

        private static bool IsPointInMonitorTopLeftCorner(POINT pt, int margin)
        {
            IntPtr hMon = MonitorFromPoint(pt, 2u); // MONITOR_DEFAULTTONEAREST
            if (hMon != IntPtr.Zero)
            {
                MONITORINFOEXW mi = new MONITORINFOEXW();
                mi.cbSize = Marshal.SizeOf(typeof(MONITORINFOEXW));
                if (GetMonitorInfoNative(hMon, ref mi))
                {
                    return pt.X <= mi.rcMonitor.Left + margin && pt.Y <= mi.rcMonitor.Top + margin;
                }
            }
            int vx = GetSystemMetrics(SM_XVIRTUALSCREEN);
            int vy = GetSystemMetrics(SM_YVIRTUALSCREEN);
            return pt.X <= vx + margin && pt.Y <= vy + margin;
        }

        public static void ResetFailSafeBaseline()
        {
            POINT pt;
            _cursorStartedInCorner = GetCursorPos(out pt) && IsPointInMonitorTopLeftCorner(pt, 2);
        }

        public static string CheckFailSafe(bool checkEscape)
        {
            POINT pt;
            if (GetCursorPos(out pt))
            {
                if (_cursorStartedInCorner)
                {
                    if (!IsPointInMonitorTopLeftCorner(pt, 12)) _cursorStartedInCorner = false;
                }
                else if (IsPointInMonitorTopLeftCorner(pt, 2))
                {
                    return "Cursor moved to emergency top-left corner";
                }
            }
            if (checkEscape)
            {
                short st = GetAsyncKeyState(0x1B);
                if ((st & 0x8000) != 0)
                    return "Escape key pressed";
            }
            return null;
        }

        public static bool HasNonTextClipboardData()
        {
            return IsClipboardFormatAvailable(CF_BITMAP) ||
                   IsClipboardFormatAvailable(CF_DIB) ||
                   IsClipboardFormatAvailable(CF_HDROP);
        }

        public static RECT GetAccurateWindowRect(IntPtr hwnd)
        {
            RECT r;
            if (DwmGetWindowAttribute(hwnd, DWMWA_EXTENDED_FRAME_BOUNDS, out r, Marshal.SizeOf(typeof(RECT))) == 0)
            {
                if (r.Right > r.Left && r.Bottom > r.Top) return r;
            }
            GetWindowRect(hwnd, out r);
            return r;
        }

        public static List<WindowInfo> ListWindows()
        {
            List<WindowInfo> result = new List<WindowInfo>();
            IntPtr fg = GetForegroundWindow();
            Dictionary<int, string> procCache = new Dictionary<int, string>();
            StringBuilder sbCls = new StringBuilder(128);

            EnumWindows(delegate(IntPtr hWnd, IntPtr lParam)
            {
                if (!IsWindowVisible(hWnd)) return true;
                int cloaked = 0;
                if (DwmGetWindowAttribute(hWnd, DWMWA_CLOAKED, out cloaked, 4) == 0 && cloaked != 0)
                    return true;

                int len = GetWindowTextLength(hWnd);
                if (len <= 0) return true;
                StringBuilder sbTitle = new StringBuilder(len + 1);
                GetWindowText(hWnd, sbTitle, sbTitle.Capacity);
                string title = sbTitle.ToString();
                if (string.IsNullOrEmpty(title)) return true;

                sbCls.Length = 0;
                GetClassName(hWnd, sbCls, sbCls.Capacity);
                string cls = sbCls.ToString();
                if (cls == "Progman" || cls == "Windows.UI.Core.CoreWindow" && title == "Windows Input Experience")
                    return true;

                bool isMin = IsIconic(hWnd);
                RECT r = GetAccurateWindowRect(hWnd);
                if (!isMin && (r.Right - r.Left < 40 || r.Bottom - r.Top < 30)) return true;

                int pid;
                GetWindowThreadProcessId(hWnd, out pid);
                string pname;
                if (!procCache.TryGetValue(pid, out pname))
                {
                    pname = FastGetProcessName(pid);
                    procCache[pid] = pname;
                }

                WindowInfo wi = new WindowInfo();
                wi.Hwnd = hWnd.ToInt64();
                wi.Title = title;
                wi.ClassName = cls;
                wi.Pid = pid;
                wi.ProcessName = pname;
                wi.Left = r.Left;
                wi.Top = r.Top;
                wi.Right = r.Right;
                wi.Bottom = r.Bottom;
                wi.IsForeground = (hWnd == fg);
                wi.IsMinimized = isMin;
                wi.IsMaximized = IsZoomed(hWnd);
                result.Add(wi);
                return true;
            }, IntPtr.Zero);

            return result;
        }

        [DllImport("user32.dll")]
        public static extern uint GetClipboardSequenceNumber();

        public static WindowInfo GetWindowInfoByHwnd(long hwnd)
        {
            if (hwnd == 0) return null;
            IntPtr hPtr = new IntPtr(hwnd);
            if (!IsWindow(hPtr)) return null;
            RECT r = GetAccurateWindowRect(hPtr);
            int len = GetWindowTextLength(hPtr);
            StringBuilder sb = new StringBuilder(Math.Max(1, Math.Min(len + 1, 512)));
            if (len > 0) GetWindowText(hPtr, sb, sb.Capacity);
            StringBuilder sbCls = new StringBuilder(128);
            GetClassName(hPtr, sbCls, sbCls.Capacity);
            int pid;
            GetWindowThreadProcessId(hPtr, out pid);
            WindowInfo wi = new WindowInfo();
            wi.Hwnd = hwnd;
            wi.Title = sb.ToString();
            wi.ClassName = sbCls.ToString();
            wi.Pid = pid;
            wi.ProcessName = FastGetProcessName(pid);
            wi.Left = r.Left; wi.Top = r.Top; wi.Right = r.Right; wi.Bottom = r.Bottom;
            wi.IsForeground = (GetForegroundWindow().ToInt64() == hwnd);
            wi.IsMinimized = IsIconic(hPtr);
            wi.IsMaximized = IsZoomed(hPtr);
            return wi;
        }

        public static WindowInfo FindWindow(long hwnd, string query)
        {
            // O(1) fast path when exact HWND is provided — avoids full EnumWindows + DWM scan!
            if (hwnd != 0)
            {
                return GetWindowInfoByHwnd(hwnd);
            }
            List<WindowInfo> wins = ListWindows();
            if (!string.IsNullOrEmpty(query))
            {
                return MatchWindowInList(wins, query);
            }
            // Fallback to foreground window
            IntPtr fg = GetForegroundWindow();
            long fgId = fg.ToInt64();
            for (int i = 0; i < wins.Count; i++)
            {
                if (wins[i].Hwnd == fgId) return wins[i];
            }
            return wins.Count > 0 ? wins[0] : null;
        }

        public static List<string> ExpandWindowQueryAliases(string query)
        {
            List<string> res = new List<string>();
            if (string.IsNullOrEmpty(query)) return res;
            string[] parts = query.Split(new char[] { '|' }, StringSplitOptions.RemoveEmptyEntries);
            for (int p = 0; p < parts.Length; p++)
            {
                string q = parts[p].Trim().ToLowerInvariant().Replace('ё', 'е');
                if (q.Length == 0) continue;
                if (!res.Contains(q)) res.Add(q);

                if (q == "tg" || q == "тг" || q == "телега" || q == "телеграм" || q == "telegram")
                {
                    AddUnique(res, "telegram"); AddUnique(res, "телеграм");
                }
                else if (q == "хром" || q == "гугл" || q == "chrome")
                {
                    AddUnique(res, "chrome"); AddUnique(res, "google chrome");
                }
                else if (q == "браузер" || q == "browser")
                {
                    AddUnique(res, "chrome"); AddUnique(res, "google chrome"); AddUnique(res, "msedge"); AddUnique(res, "firefox"); AddUnique(res, "browser");
                }
                else if (q == "ютуб" || q == "youtube")
                {
                    AddUnique(res, "youtube");
                }
                else if (q == "яндекс" || q == "yandex")
                {
                    AddUnique(res, "yandex"); AddUnique(res, "browser");
                }
                else if (q == "файрфокс" || q == "лиса" || q == "firefox")
                {
                    AddUnique(res, "firefox");
                }
                else if (q == "эдж" || q == "edge" || q == "msedge")
                {
                    AddUnique(res, "msedge"); AddUnique(res, "edge");
                }
                else if (q == "дс" || q == "дискорд" || q == "discord")
                {
                    AddUnique(res, "discord");
                }
                else if (q == "ватсап" || q == "вотсап" || q == "whatsapp")
                {
                    AddUnique(res, "whatsapp");
                }
                else if (q == "терминал" || q == "консоль" || q == "terminal" || q == "powershell")
                {
                    AddUnique(res, "windowsterminal"); AddUnique(res, "powershell"); AddUnique(res, "cmd");
                }
                else if (q == "проводник" || q == "папка" || q == "файлы" || q == "explorer")
                {
                    AddUnique(res, "explorer"); AddUnique(res, "проводник");
                }
                else if (q == "блокнот" || q == "notepad")
                {
                    AddUnique(res, "notepad"); AddUnique(res, "блокнот");
                }
                else if (q == "калькулятор" || q == "кальк" || q == "calc" || q == "calculator")
                {
                    AddUnique(res, "калькулятор"); AddUnique(res, "calculator"); AddUnique(res, "calc");
                }
                else if (q == "пейнт" || q == "пэйнт" || q == "пеинт" || q == "пэинт" || q == "paint" || q == "mspaint")
                {
                    AddUnique(res, "mspaint"); AddUnique(res, "paint");
                }
                else if (q == "майн" || q == "майны" || q == "майнкрафт" || q == "minecraft")
                {
                    AddUnique(res, "minecraft"); AddUnique(res, "javaw"); AddUnique(res, "tlauncher");
                }
                else if (q == "стим" || q == "steam")
                {
                    AddUnique(res, "steam");
                }
                else if (q == "спотик" || q == "спотифай" || q == "spotify")
                {
                    AddUnique(res, "spotify");
                }
                else if (q == "вскод" || q == "код" || q == "vscode")
                {
                    AddUnique(res, "visual studio code"); AddUnique(res, "code");
                }
                else if (q == "scrcpy" || q == "андроид" || q == "android")
                {
                    AddUnique(res, "scrcpy");
                }
                else if (q == "phone link" || q == "phonelink" || q == "связь с телефоном" || q == "телефон" || q == "phone")
                {
                    AddUnique(res, "phoneexperiencehost"); AddUnique(res, "phone link"); AddUnique(res, "связь с телефоном");
                }
                else if (q == "обсидиан" || q == "obsidian")
                {
                    AddUnique(res, "obsidian");
                }
                else if (q == "ноушн" || q == "notion")
                {
                    AddUnique(res, "notion");
                }
                else if (q == "слак" || q == "slack")
                {
                    AddUnique(res, "slack");
                }
                else if (q == "аюграм" || q == "ayugram")
                {
                    AddUnique(res, "ayugram"); AddUnique(res, "telegram");
                }
                else if (q == "вескоп" || q == "vesktop")
                {
                    AddUnique(res, "vesktop"); AddUnique(res, "discord");
                }
                else if (q == "антигравити" || q == "antigravity")
                {
                    AddUnique(res, "antigravity");
                }
            }
            return res;
        }

        private static void AddUnique(List<string> list, string val)
        {
            if (!list.Contains(val)) list.Add(val);
        }

        public static WindowInfo MatchWindowInList(List<WindowInfo> wins, string query)
        {
            if (wins == null || wins.Count == 0 || string.IsNullOrEmpty(query)) return null;
            string trimmed = query.Trim();
            long qHwnd;
            if (long.TryParse(trimmed, System.Globalization.NumberStyles.Integer, System.Globalization.CultureInfo.InvariantCulture, out qHwnd) && qHwnd > 0)
            {
                for (int i = 0; i < wins.Count; i++)
                {
                    if (wins[i].Hwnd == qHwnd) return wins[i];
                }
            }

            List<string> cands = ExpandWindowQueryAliases(trimmed);
            bool wantsAntigravity = trimmed.IndexOf("antigravity", StringComparison.OrdinalIgnoreCase) >= 0 || cands.Contains("antigravity");

            // Never fall back to host Antigravity unless explicitly requested (host chat titles can match "YouTube", "Chrome", etc.)
            bool allowAgy = wantsAntigravity;
            for (int c = 0; c < cands.Count; c++)
            {
                string q = cands[c];
                for (int i = 0; i < wins.Count; i++)
                {
                    string t = (wins[i].Title ?? "").ToLowerInvariant().Replace('ё', 'е');
                    string p = (wins[i].ProcessName ?? "").ToLowerInvariant();
                    if (!allowAgy && IsHostAntigravityProcess(wins[i].Pid, p)) continue;
                    if (t == q || p == q)
                    {
                        if (p == "mspaint" && t == "popuphost") continue;
                        return wins[i];
                    }
                }
            }
            for (int c = 0; c < cands.Count; c++)
            {
                string q = cands[c];
                for (int i = 0; i < wins.Count; i++)
                {
                    string t = (wins[i].Title ?? "").ToLowerInvariant().Replace('ё', 'е');
                    string p = (wins[i].ProcessName ?? "").ToLowerInvariant();
                    if (!allowAgy && IsHostAntigravityProcess(wins[i].Pid, p)) continue;
                    if (t.Contains(q) || p.Contains(q))
                    {
                        if (p == "mspaint" && t == "popuphost") continue;
                        return wins[i];
                    }
                }
            }
            return null;
        }

        public static bool FocusWindow(IntPtr hwnd)
        {
            if (hwnd == IntPtr.Zero || !IsWindow(hwnd)) return false;
            if (IsIconic(hwnd))
            {
                ShowWindowAsync(hwnd, SW_RESTORE);
                Stopwatch rsw = Stopwatch.StartNew();
                while (IsIconic(hwnd) && rsw.ElapsedMilliseconds < 48)
                {
                    Thread.Sleep(6);
                }
            }
            if (GetForegroundWindow() == hwnd) return true;

            IntPtr fg = GetForegroundWindow();
            int dummy;
            uint fgThread = fg != IntPtr.Zero ? GetWindowThreadProcessId(fg, out dummy) : 0;
            uint targetThread = GetWindowThreadProcessId(hwnd, out dummy);
            uint curThread = GetCurrentThreadId();
            bool attachedFg = false;
            bool attachedTarget = false;
            if (fgThread != 0 && fgThread != curThread)
                attachedFg = AttachThreadInput(curThread, fgThread, true);
            if (targetThread != 0 && targetThread != curThread && targetThread != fgThread)
                attachedTarget = AttachThreadInput(curThread, targetThread, true);
            try
            {
                AllowSetForegroundWindow(ASFW_ANY);
                BringWindowToTop(hwnd);
                SetForegroundWindow(hwnd);
                if (WaitForForeground(hwnd, 32)) return true;
                // Second safe foreground retry via temporary topmost toggle (NEVER taps Alt/VK_MENU which activates app menu bars!)
                bool wasTopmost = (GetWindowExStyle(hwnd) & WS_EX_TOPMOST) != 0;
                SetWindowPos(hwnd, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_SHOWWINDOW);
                if (!wasTopmost)
                    SetWindowPos(hwnd, new IntPtr(-2) /* HWND_NOTOPMOST */, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_SHOWWINDOW);
                BringWindowToTop(hwnd);
                SetForegroundWindow(hwnd);
                return WaitForForeground(hwnd, 45);
            }
            finally
            {
                if (attachedTarget) AttachThreadInput(curThread, targetThread, false);
                if (attachedFg) AttachThreadInput(curThread, fgThread, false);
            }
        }

        private static bool WaitForForeground(IntPtr hwnd, int maxWaitMs)
        {
            if (GetForegroundWindow() == hwnd) return true;
            Stopwatch sw = Stopwatch.StartNew();
            while (sw.ElapsedMilliseconds < maxWaitMs)
            {
                Thread.Sleep(2);
                if (GetForegroundWindow() == hwnd) return true;
            }
            return GetForegroundWindow() == hwnd;
        }

        private static readonly uint CfExcludeClipboardMonitor = RegisterClipboardFormat("ExcludeClipboardContentFromMonitorProcessing");
        private static readonly uint CfClipboardViewerIgnore = RegisterClipboardFormat("Clipboard Viewer Ignore");
        private static readonly uint CfCanIncludeInClipboardHistory = RegisterClipboardFormat("CanIncludeInClipboardHistory");

        private static bool IsClipboardMarkedSecretLocked()
        {
            if (CfExcludeClipboardMonitor != 0 && IsClipboardFormatAvailable(CfExcludeClipboardMonitor))
                return true;
            if (CfClipboardViewerIgnore != 0 && IsClipboardFormatAvailable(CfClipboardViewerIgnore))
                return true;
            if (CfCanIncludeInClipboardHistory != 0 && IsClipboardFormatAvailable(CfCanIncludeInClipboardHistory))
            {
                IntPtr hFlag = GetClipboardData(CfCanIncludeInClipboardHistory);
                if (hFlag != IntPtr.Zero)
                {
                    IntPtr pFlag = GlobalLock(hFlag);
                    if (pFlag != IntPtr.Zero)
                    {
                        try
                        {
                            int allowHist = Marshal.ReadInt32(pFlag);
                            if (allowHist == 0) return true;
                        }
                        finally
                        {
                            GlobalUnlock(hFlag);
                        }
                    }
                }
            }
            return false;
        }

        public static string GetClipboardText()
        {
            for (int attempt = 0; attempt < 5; attempt++)
            {
                if (OpenClipboard(IntPtr.Zero))
                {
                    try
                    {
                        if (IsClipboardMarkedSecretLocked()) return "[REDACTED_SECRET_CLIPBOARD]";
                        if (!IsClipboardFormatAvailable(CF_UNICODETEXT)) return "";
                        IntPtr hData = GetClipboardData(CF_UNICODETEXT);
                        if (hData == IntPtr.Zero) return "";
                        IntPtr pData = GlobalLock(hData);
                        if (pData == IntPtr.Zero) return "";
                        try
                        {
                            return Marshal.PtrToStringUni(pData) ?? "";
                        }
                        finally
                        {
                            GlobalUnlock(hData);
                        }
                    }
                    finally
                    {
                        CloseClipboard();
                    }
                }
                Thread.Sleep(10);
            }
            return null;
        }

        public static bool SetClipboardText(string text)
        {
            return SetClipboardTextCore(text, false);
        }

        public static bool SetClipboardTextInternal(string text)
        {
            return SetClipboardTextCore(text, true);
        }

        public static bool ClearClipboard()
        {
            for (int attempt = 0; attempt < 5; attempt++)
            {
                if (OpenClipboard(IntPtr.Zero))
                {
                    try
                    {
                        return EmptyClipboard();
                    }
                    finally
                    {
                        CloseClipboard();
                    }
                }
                Thread.Sleep(10);
            }
            return false;
        }

        private static bool SetClipboardTextCore(string text, bool excludeFromHistory)
        {
            if (text == null) text = "";
            for (int attempt = 0; attempt < 5; attempt++)
            {
                if (OpenClipboard(IntPtr.Zero))
                {
                    try
                    {
                        EmptyClipboard();
                        int bytes = (text.Length + 1) * 2;
                        IntPtr hMem = GlobalAlloc(GMEM_MOVEABLE, new UIntPtr((uint)bytes));
                        if (hMem == IntPtr.Zero) return false;
                        IntPtr pMem = GlobalLock(hMem);
                        if (pMem == IntPtr.Zero)
                        {
                            GlobalFree(hMem);
                            return false;
                        }
                        try
                        {
                            Marshal.Copy(text.ToCharArray(), 0, pMem, text.Length);
                            Marshal.WriteInt16(pMem, text.Length * 2, 0);
                        }
                        finally
                        {
                            GlobalUnlock(hMem);
                        }
                        if (SetClipboardData(CF_UNICODETEXT, hMem) == IntPtr.Zero)
                        {
                            GlobalFree(hMem);
                            return false;
                        }
                        if (excludeFromHistory)
                        {
                            SetClipboardDwordFlag("ExcludeClipboardContentFromMonitorProcessing", 0);
                            SetClipboardDwordFlag("CanIncludeInClipboardHistory", 0);
                            SetClipboardDwordFlag("CanUploadToCloudClipboard", 0);
                        }
                        return true;
                    }
                    finally
                    {
                        CloseClipboard();
                    }
                }
                Thread.Sleep(10);
            }
            return false;
        }

        private static void SetClipboardDwordFlag(string formatName, int value)
        {
            try
            {
                uint fmt = RegisterClipboardFormat(formatName);
                if (fmt == 0) return;
                IntPtr hFlag = GlobalAlloc(GMEM_MOVEABLE, new UIntPtr(4u));
                if (hFlag == IntPtr.Zero) return;
                IntPtr pFlag = GlobalLock(hFlag);
                if (pFlag == IntPtr.Zero)
                {
                    GlobalFree(hFlag);
                    return;
                }
                try
                {
                    Marshal.WriteInt32(pFlag, 0, value);
                }
                finally
                {
                    GlobalUnlock(hFlag);
                }
                if (SetClipboardData(fmt, hFlag) == IntPtr.Zero)
                {
                    GlobalFree(hFlag);
                }
            }
            catch { }
        }

        private static readonly object _clipImgLock = new object();
        private static uint _lastClipImgSeq;
        private static string _lastClipImgPath;
        private static int _lastClipImgW;
        private static int _lastClipImgH;
        private static int _clipImgSaveCount;

        public static Dictionary<string, object> GetClipboardRichInfo()
        {
            return GetClipboardRichInfo(true);
        }

        public static Dictionary<string, object> GetClipboardRichInfo(bool saveImage)
        {
            Dictionary<string, object> info = new Dictionary<string, object>();
            uint seq = GetClipboardSequenceNumber();
            string text = GetClipboardText() ?? "";
            List<string> files = GetClipboardFiles();
            bool hasImage = IsClipboardFormatAvailable(CF_BITMAP) || IsClipboardFormatAvailable(CF_DIB);
            info["text"] = text;
            info["text_length"] = text.Length;
            info["files"] = files;
            info["files_count"] = files.Count;
            info["has_image"] = hasImage;
            info["sequence_number"] = (long)seq;
            if (hasImage && saveImage)
            {
                string savedPath = null;
                int imgW = 0, imgH = 0;
                bool imgCached = false;
                if (seq != 0)
                {
                    lock (_clipImgLock)
                    {
                        if (_lastClipImgSeq == seq && !string.IsNullOrEmpty(_lastClipImgPath) && System.IO.File.Exists(_lastClipImgPath))
                        {
                            savedPath = _lastClipImgPath;
                            imgW = _lastClipImgW;
                            imgH = _lastClipImgH;
                            imgCached = true;
                        }
                    }
                }
                if (!imgCached)
                {
                    try
                    {
                        Thread sta = new Thread(delegate ()
                        {
                            try
                            {
                                if (System.Windows.Forms.Clipboard.ContainsImage())
                                {
                                    using (System.Drawing.Image img = System.Windows.Forms.Clipboard.GetImage())
                                    {
                                        if (img != null)
                                        {
                                            System.IO.Directory.CreateDirectory(ScreenCapture.TempDir);
                                            int n = Interlocked.Increment(ref _clipImgSaveCount);
                                            string outPng = System.IO.Path.Combine(ScreenCapture.TempDir, "clipboard_img_" + DateTime.UtcNow.ToString("yyyyMMdd_HHmmss_fff") + ".png");
                                            img.Save(outPng, System.Drawing.Imaging.ImageFormat.Png);
                                            savedPath = outPng;
                                            imgW = img.Width;
                                            imgH = img.Height;
                                            if ((n & 7) == 1)
                                            {
                                                ThreadPool.QueueUserWorkItem(delegate { ScreenCapture.CleanupOldShots(); });
                                            }
                                        }
                                    }
                                }
                            }
                            catch { }
                        });
                        sta.SetApartmentState(ApartmentState.STA);
                        sta.IsBackground = true;
                        sta.Start();
                        bool joined = sta.Join(1500);
                        if (!joined)
                        {
                            savedPath = null;
                            imgW = 0;
                            imgH = 0;
                        }
                    }
                    catch { }
                    if (!string.IsNullOrEmpty(savedPath) && seq != 0)
                    {
                        lock (_clipImgLock)
                        {
                            _lastClipImgSeq = seq;
                            _lastClipImgPath = savedPath;
                            _lastClipImgW = imgW;
                            _lastClipImgH = imgH;
                        }
                    }
                }
                if (!string.IsNullOrEmpty(savedPath))
                {
                    info["image_path"] = savedPath;
                    info["image_width"] = imgW;
                    info["image_height"] = imgH;
                    if (imgCached) info["image_cached"] = true;
                }
            }
            return info;
        }

        private delegate bool MonitorEnumProcNative(IntPtr hMonitor, IntPtr hdcMonitor, ref RECT lprcMonitor, IntPtr dwData);

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        private struct MONITORINFOEXW
        {
            public int cbSize;
            public RECT rcMonitor;
            public RECT rcWork;
            public uint dwFlags;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)]
            public string szDevice;
        }

        [DllImport("user32.dll", EntryPoint = "EnumDisplayMonitors")]
        private static extern bool EnumDisplayMonitorsNative(IntPtr hdc, IntPtr lprcClip, MonitorEnumProcNative lpfnEnum, IntPtr dwData);

        [DllImport("user32.dll", EntryPoint = "GetMonitorInfoW", CharSet = CharSet.Unicode)]
        private static extern bool GetMonitorInfoNative(IntPtr hMonitor, ref MONITORINFOEXW lpmi);

        [DllImport("user32.dll", EntryPoint = "MonitorFromWindow")]
        private static extern IntPtr MonitorFromWindowNative(IntPtr hwnd, uint dwFlags);

        [DllImport("user32.dll", EntryPoint = "GetAncestor")]
        private static extern IntPtr GetAncestorNative(IntPtr hwnd, uint gaFlags);

        public static bool IsSameOrDescendantWindow(IntPtr root, IntPtr target)
        {
            if (root == IntPtr.Zero || target == IntPtr.Zero) return false;
            if (!IsWindow(target)) return false;
            return target == root || GetAncestorNative(target, 2u) == root;
        }

        public static System.Drawing.Rectangle GetMonitorWorkArea(IntPtr hwnd, int monitorIndex)
        {
            try
            {
                if (monitorIndex >= 0)
                {
                    int idx = 0;
                    bool found = false;
                    System.Drawing.Rectangle foundRect = System.Drawing.Rectangle.Empty;
                    EnumDisplayMonitorsNative(IntPtr.Zero, IntPtr.Zero, delegate(IntPtr hMon, IntPtr hdcMon, ref RECT rcMon, IntPtr data)
                    {
                        if (idx == monitorIndex)
                        {
                            MONITORINFOEXW mi = new MONITORINFOEXW();
                            mi.cbSize = Marshal.SizeOf(typeof(MONITORINFOEXW));
                            if (GetMonitorInfoNative(hMon, ref mi))
                            {
                                foundRect = new System.Drawing.Rectangle(mi.rcWork.Left, mi.rcWork.Top, mi.rcWork.Right - mi.rcWork.Left, mi.rcWork.Bottom - mi.rcWork.Top);
                                found = true;
                            }
                            return false;
                        }
                        idx++;
                        return true;
                    }, IntPtr.Zero);
                    if (found) return foundRect;
                }
                IntPtr targetMon = MonitorFromWindowNative(hwnd, MONITOR_DEFAULTTONEAREST);
                if (targetMon != IntPtr.Zero)
                {
                    MONITORINFOEXW mi = new MONITORINFOEXW();
                    mi.cbSize = Marshal.SizeOf(typeof(MONITORINFOEXW));
                    if (GetMonitorInfoNative(targetMon, ref mi))
                        return new System.Drawing.Rectangle(mi.rcWork.Left, mi.rcWork.Top, mi.rcWork.Right - mi.rcWork.Left, mi.rcWork.Bottom - mi.rcWork.Top);
                }
            }
            catch { }
            return new System.Drawing.Rectangle(0, 0, Math.Max(1, GetSystemMetrics(0)), Math.Max(1, GetSystemMetrics(1)));
        }

        public static List<object> GetMonitorsInfo()
        {
            List<object> list = new List<object>();
            try
            {
                int idx = 0;
                EnumDisplayMonitorsNative(IntPtr.Zero, IntPtr.Zero, delegate(IntPtr hMon, IntPtr hdcMon, ref RECT rcMon, IntPtr data)
                {
                    MONITORINFOEXW mi = new MONITORINFOEXW();
                    mi.cbSize = Marshal.SizeOf(typeof(MONITORINFOEXW));
                    if (!GetMonitorInfoNative(hMon, ref mi)) return true;
                    RECT b = mi.rcMonitor;
                    RECT w = mi.rcWork;
                    int dpi = 96;
                    try
                    {
                        uint dx, dy;
                        if (hMon != IntPtr.Zero && GetDpiForMonitor(hMon, 0, out dx, out dy) == 0 && dx >= 48 && dx <= 480)
                            dpi = (int)dx;
                    }
                    catch { }
                    Dictionary<string, object> row = new Dictionary<string, object>();
                    row["index"] = idx++;
                    row["device"] = mi.szDevice ?? "";
                    row["primary"] = (mi.dwFlags & 1u) != 0;
                    row["bounds"] = new int[] { b.Left, b.Top, b.Right - b.Left, b.Bottom - b.Top };
                    row["work_area"] = new int[] { w.Left, w.Top, w.Right - w.Left, w.Bottom - w.Top };
                    row["dpi"] = dpi;
                    list.Add(row);
                    return true;
                }, IntPtr.Zero);
            }
            catch { }
            return list;
        }

        private static string GetRealWindowsVersionString()
        {
            try
            {
                using (Microsoft.Win32.RegistryKey rk = Microsoft.Win32.Registry.LocalMachine.OpenSubKey(@"SOFTWARE\Microsoft\Windows NT\CurrentVersion"))
                {
                    if (rk != null)
                    {
                        string prod = Convert.ToString(rk.GetValue("ProductName", "")) ?? "";
                        string disp = Convert.ToString(rk.GetValue("DisplayVersion", rk.GetValue("ReleaseId", ""))) ?? "";
                        string buildStr = Convert.ToString(rk.GetValue("CurrentBuildNumber", rk.GetValue("CurrentBuild", ""))) ?? "";
                        int buildNum = 0;
                        int.TryParse(buildStr, out buildNum);
                        if (buildNum >= 22000 && prod.IndexOf("Windows 10", StringComparison.OrdinalIgnoreCase) >= 0)
                        {
                            prod = prod.Replace("Windows 10", "Windows 11");
                        }
                        if (!string.IsNullOrEmpty(prod))
                        {
                            string ver = prod.Trim();
                            if (!string.IsNullOrEmpty(disp)) ver += " " + disp.Trim();
                            if (buildNum > 0) ver += " (Build " + buildNum.ToString() + ")";
                            return ver;
                        }
                    }
                }
            }
            catch { }
            return Environment.OSVersion.VersionString;
        }

        public static Dictionary<string, object> GetSystemInfo()
        {
            Dictionary<string, object> info = new Dictionary<string, object>();
            info["os"] = GetRealWindowsVersionString();
            info["machine"] = Environment.MachineName;
            info["cpu_cores"] = Environment.ProcessorCount;
            try
            {
                MEMORYSTATUSEX mem = new MEMORYSTATUSEX();
                mem.dwLength = (uint)Marshal.SizeOf(typeof(MEMORYSTATUSEX));
                if (GlobalMemoryStatusEx(ref mem))
                {
                    info["memory_total_mb"] = (long)(mem.ullTotalPhys / (1024UL * 1024UL));
                    info["memory_avail_mb"] = (long)(mem.ullAvailPhys / (1024UL * 1024UL));
                    info["memory_load_pct"] = (int)mem.dwMemoryLoad;
                }
            }
            catch { }
            try
            {
                System.Windows.Forms.PowerStatus ps = System.Windows.Forms.SystemInformation.PowerStatus;
                info["power_line"] = ps.PowerLineStatus.ToString().ToLowerInvariant();
                if (ps.BatteryLifePercent >= 0f && ps.BatteryLifePercent <= 1f)
                {
                    info["battery_pct"] = (int)Math.Round(ps.BatteryLifePercent * 100.0f);
                }
                info["battery_charging"] = (ps.BatteryChargeStatus & System.Windows.Forms.BatteryChargeStatus.Charging) != 0;
            }
            catch { }
            try
            {
                List<object> drives = new List<object>();
                System.IO.DriveInfo[] allDrives = System.IO.DriveInfo.GetDrives();
                for (int i = 0; i < allDrives.Length; i++)
                {
                    try
                    {
                        System.IO.DriveInfo d = allDrives[i];
                        if (!d.IsReady || d.DriveType != System.IO.DriveType.Fixed) continue;
                        Dictionary<string, object> dr = new Dictionary<string, object>();
                        dr["name"] = d.Name;
                        dr["label"] = d.VolumeLabel ?? "";
                        dr["free_gb"] = Math.Round(d.AvailableFreeSpace / (1024.0 * 1024.0 * 1024.0), 1);
                        dr["total_gb"] = Math.Round(d.TotalSize / (1024.0 * 1024.0 * 1024.0), 1);
                        drives.Add(dr);
                    }
                    catch { }
                }
                info["drives"] = drives;
            }
            catch { }
            info["monitors"] = GetMonitorsInfo();
            return info;
        }

        private static HashSet<int> _cachedHostAncestorPids;
        private static readonly object _hostAncestorLock = new object();

        public static HashSet<int> GetHostAncestorPids()
        {
            if (_cachedHostAncestorPids != null) return _cachedHostAncestorPids;
            lock (_hostAncestorLock)
            {
                if (_cachedHostAncestorPids != null) return _cachedHostAncestorPids;
                HashSet<int> anc = new HashSet<int>();
                try
                {
                    int selfPid;
                    using (Process curProc = Process.GetCurrentProcess()) selfPid = curProc.Id;
                    anc.Add(selfPid);
                    Dictionary<int, int> parentMap = new Dictionary<int, int>();
                    IntPtr snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
                    if (snap != IntPtr.Zero && snap.ToInt64() != -1L)
                    {
                        try
                        {
                            PROCESSENTRY32 pe = new PROCESSENTRY32();
                            pe.dwSize = (uint)Marshal.SizeOf(typeof(PROCESSENTRY32));
                            if (Process32First(snap, ref pe))
                            {
                                do
                                {
                                    parentMap[unchecked((int)pe.th32ProcessID)] = unchecked((int)pe.th32ParentProcessID);
                                } while (Process32Next(snap, ref pe));
                            }
                        }
                        finally
                        {
                            CloseHandle(snap);
                        }
                    }
                    int cur = selfPid;
                    for (int hop = 0; hop < 16; hop++)
                    {
                        int ppid;
                        if (!parentMap.TryGetValue(cur, out ppid) || ppid <= 4 || anc.Contains(ppid)) break;
                        anc.Add(ppid);
                        cur = ppid;
                    }
                }
                catch { }
                _cachedHostAncestorPids = anc;
                return anc;
            }
        }

        public static bool IsHostAntigravityProcess(int pid, string procName)
        {
            if (pid > 0 && GetHostAncestorPids().Contains(pid)) return true;
            string p = (procName ?? "").Trim();
            if (p.EndsWith(".exe", StringComparison.OrdinalIgnoreCase))
                p = p.Substring(0, p.Length - 4);
            // Match exact host "Antigravity" (Antigravity.exe), NOT external standalone "Antigravity IDE" (Antigravity IDE.exe)
            return string.Equals(p, "antigravity", StringComparison.OrdinalIgnoreCase);
        }

        public static HashSet<int> GetProtectedHostPids(int selfPid)
        {
            HashSet<int> protectedSet = new HashSet<int>();
            protectedSet.Add(selfPid);
            Dictionary<int, int> parentMap = new Dictionary<int, int>();
            Dictionary<int, string> nameMap = new Dictionary<int, string>();
            IntPtr snap = IntPtr.Zero;
            try
            {
                snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
                if (snap != IntPtr.Zero && snap.ToInt64() != -1L)
                {
                    PROCESSENTRY32 pe = new PROCESSENTRY32();
                    pe.dwSize = (uint)Marshal.SizeOf(typeof(PROCESSENTRY32));
                    if (Process32First(snap, ref pe))
                    {
                        do
                        {
                            int pid = unchecked((int)pe.th32ProcessID);
                            int ppid = unchecked((int)pe.th32ParentProcessID);
                            string exe = (pe.szExeFile ?? "").ToLowerInvariant();
                            parentMap[pid] = ppid;
                            nameMap[pid] = exe;
                            if (exe.Contains("antigravity") || exe.Contains("language_server") || exe.Contains("rudex-pc"))
                            {
                                protectedSet.Add(pid);
                            }
                        } while (Process32Next(snap, ref pe));
                    }
                }
            }
            catch { }
            finally
            {
                if (snap != IntPtr.Zero && snap.ToInt64() != -1L) CloseHandle(snap);
            }

            // Walk ancestor chain of selfPid up to 16 hops so host Node/Electron/Antigravity processes are untouchable
            int cur = selfPid;
            for (int hop = 0; hop < 16; hop++)
            {
                int ppid;
                if (!parentMap.TryGetValue(cur, out ppid) || ppid <= 4 || protectedSet.Contains(ppid)) break;
                protectedSet.Add(ppid);
                cur = ppid;
            }

            // Also protect direct children of Antigravity / language_server (NOT selfPid, so kill_process can terminate launched child apps)
            foreach (KeyValuePair<int, int> kv in parentMap)
            {
                if (protectedSet.Contains(kv.Value))
                {
                    string pName;
                    if (nameMap.TryGetValue(kv.Value, out pName) &&
                        (pName.Contains("antigravity") || pName.Contains("language_server")))
                    {
                        protectedSet.Add(kv.Key);
                    }
                }
            }
            return protectedSet;
        }

        public static string StripOuterQuotes(string raw)
        {
            if (string.IsNullOrEmpty(raw)) return "";
            string s = raw.Trim();
            while (s.Length >= 2 && ((s[0] == '"' && s[s.Length - 1] == '"') || (s[0] == '\'' && s[s.Length - 1] == '\'')))
            {
                s = s.Substring(1, s.Length - 2).Trim();
            }
            return s;
        }

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern uint GetLongPathNameW(string lpszShortPath, StringBuilder lpszLongPath, uint cchBuffer);

        private static string TryGetLongPathSingle(string path)
        {
            if (string.IsNullOrEmpty(path)) return path;
            try
            {
                StringBuilder sb = new StringBuilder(1024);
                uint len = GetLongPathNameW(path, sb, (uint)sb.Capacity);
                if (len > sb.Capacity)
                {
                    sb = new StringBuilder((int)len + 2);
                    len = GetLongPathNameW(path, sb, (uint)sb.Capacity);
                }
                if (len > 0 && len < sb.Capacity)
                    return sb.ToString();
            }
            catch { }
            return path;
        }

        public static string GetCanonicalLongPath(string fullPath)
        {
            if (string.IsNullOrEmpty(fullPath)) return "";
            if (System.IO.File.Exists(fullPath) || System.IO.Directory.Exists(fullPath))
                return TryGetLongPathSingle(fullPath);

            Stack<string> tail = new Stack<string>();
            string cur = fullPath.TrimEnd('\\', '/');
            while (!string.IsNullOrEmpty(cur))
            {
                if (System.IO.Directory.Exists(cur) || System.IO.File.Exists(cur))
                {
                    string resolved = TryGetLongPathSingle(cur);
                    while (tail.Count > 0)
                        resolved = System.IO.Path.Combine(resolved, tail.Pop());
                    return resolved;
                }
                string parent = System.IO.Path.GetDirectoryName(cur);
                if (string.IsNullOrEmpty(parent) || string.Equals(parent, cur, StringComparison.OrdinalIgnoreCase))
                    break;
                string leaf = System.IO.Path.GetFileName(cur);
                if (!string.IsNullOrEmpty(leaf)) tail.Push(leaf);
                cur = parent;
            }
            return fullPath;
        }

        private static bool IsAsciiLetter(char c)
        {
            return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z');
        }

        private static bool IsSchemeChar(char c)
        {
            return IsAsciiLetter(c) || (c >= '0' && c <= '9') || c == '+' || c == '-' || c == '.';
        }

        public static bool IsHttpOrHttpsUri(string raw)
        {
            string s = StripOuterQuotes(raw);
            if (string.IsNullOrEmpty(s)) return false;
            Uri u;
            if (!Uri.TryCreate(s, UriKind.Absolute, out u)) return false;
            return (string.Equals(u.Scheme, Uri.UriSchemeHttp, StringComparison.OrdinalIgnoreCase) ||
                    string.Equals(u.Scheme, Uri.UriSchemeHttps, StringComparison.OrdinalIgnoreCase)) &&
                   !string.IsNullOrEmpty(u.Host);
        }

        public static bool IsAllowedGotoUri(string raw, out string normalized, out string error)
        {
            normalized = null;
            error = null;
            string s = StripOuterQuotes(raw);
            if (string.IsNullOrEmpty(s))
            {
                error = "goto requires a non-empty URL";
                return false;
            }
            if (s.IndexOf('\0') >= 0 || s.IndexOf('\r') >= 0 || s.IndexOf('\n') >= 0)
            {
                error = "Blocked goto URL containing control characters";
                return false;
            }
            if (IsUncOrDevicePath(s))
            {
                error = "Blocked UNC/device path in goto: only http://, https://, and about:blank are allowed";
                return false;
            }
            if (string.Equals(s, "about:blank", StringComparison.OrdinalIgnoreCase))
            {
                normalized = "about:blank";
                return true;
            }
            if (s.StartsWith("about:", StringComparison.OrdinalIgnoreCase))
            {
                error = "Blocked URI scheme in goto: only http://, https://, and about:blank are allowed";
                return false;
            }
            // Reject drive paths (C:\...) or explicit non-http(s) colon schemes (ms-msdt:..., javascript:..., file:...)
            int colonIdx = s.IndexOf(':');
            if (colonIdx == 1 && IsAsciiLetter(s[0]))
            {
                error = "Blocked local filesystem path in goto: only http://, https://, and about:blank are allowed";
                return false;
            }
            if (s.IndexOf("://", StringComparison.Ordinal) < 0)
            {
                // Detect scheme:opaque (e.g. ms-msdt:..., file:..., javascript:..., data:..., shell:...)
                // while still allowing host:port shorthand like localhost:3000 or example.com:8080/path
                if (colonIdx >= 2)
                {
                    int slashIdx = s.IndexOfAny(new char[] { '/', '\\', '?', '#' });
                    if (slashIdx < 0 || colonIdx < slashIdx)
                    {
                        string afterColon = s.Substring(colonIdx + 1);
                        int portEnd = 0;
                        while (portEnd < afterColon.Length && afterColon[portEnd] >= '0' && afterColon[portEnd] <= '9')
                            portEnd++;
                        bool looksLikeHostPort = portEnd > 0 && (portEnd == afterColon.Length || afterColon[portEnd] == '/' || afterColon[portEnd] == '?' || afterColon[portEnd] == '#');
                        if (!looksLikeHostPort)
                        {
                            error = "Blocked URI scheme in goto: only http://, https://, and about:blank are allowed";
                            return false;
                        }
                    }
                }
                s = "https://" + s;
            }
            Uri u;
            if (!Uri.TryCreate(s, UriKind.Absolute, out u))
            {
                error = "Invalid URL in goto: " + s;
                return false;
            }
            if (!string.Equals(u.Scheme, Uri.UriSchemeHttp, StringComparison.OrdinalIgnoreCase) &&
                !string.Equals(u.Scheme, Uri.UriSchemeHttps, StringComparison.OrdinalIgnoreCase))
            {
                error = "Blocked URI scheme '" + u.Scheme + "://' in goto: only http://, https://, and about:blank are allowed";
                return false;
            }
            if (string.IsNullOrEmpty(u.Host))
            {
                error = "Invalid HTTP(S) URL in goto: missing host";
                return false;
            }
            normalized = u.AbsoluteUri;
            return true;
        }

        public static bool IsUncOrDevicePath(string raw)
        {
            string s = StripOuterQuotes(raw);
            if (string.IsNullOrEmpty(s)) return false;
            if (s.StartsWith("\\\\", StringComparison.Ordinal) ||
                s.StartsWith("//", StringComparison.Ordinal) ||
                s.StartsWith("\\??\\", StringComparison.Ordinal))
                return true;
            if (s.StartsWith("file:", StringComparison.OrdinalIgnoreCase))
            {
                Uri u;
                if (Uri.TryCreate(s, UriKind.Absolute, out u) && u.IsUnc) return true;
                string rest = s.Substring(5);
                if (rest.StartsWith("//", StringComparison.Ordinal) && rest.Length > 2 && rest[2] != '/')
                {
                    if (!rest.StartsWith("//localhost/", StringComparison.OrdinalIgnoreCase))
                        return true;
                }
            }
            return false;
        }

        public static bool IsAllowedSteamLaunchUri(string raw)
        {
            string s = StripOuterQuotes(raw);
            const string prefix = "steam://rungameid/";
            if (string.IsNullOrEmpty(s) || s.Length <= prefix.Length) return false;
            if (!s.StartsWith(prefix, StringComparison.OrdinalIgnoreCase)) return false;
            for (int i = prefix.Length; i < s.Length; i++)
            {
                char c = s[i];
                if (c < '0' || c > '9') return false;
            }
            return true;
        }

        public static bool HasNtfsAlternateDataStream(string raw)
        {
            string s = StripOuterQuotes(raw);
            if (string.IsNullOrEmpty(s)) return false;
            if (s.StartsWith("file://", StringComparison.OrdinalIgnoreCase))
            {
                Uri u;
                if (Uri.TryCreate(s, UriKind.Absolute, out u) && u.IsFile)
                    s = u.LocalPath;
                else
                    s = s.Substring(7).TrimStart('/');
            }
            if (IsHttpOrHttpsUri(s) || IsAllowedSteamLaunchUri(s)) return false;
            int startIdx = (s.Length >= 2 && IsAsciiLetter(s[0]) && s[1] == ':') ? 2 : 0;
            return s.IndexOf(':', startIdx) >= 0;
        }

        public static bool IsDisallowedLaunchUri(string raw)
        {
            string s = StripOuterQuotes(raw);
            if (string.IsNullOrEmpty(s)) return false;
            if (s.IndexOf("://", StringComparison.Ordinal) >= 0)
                return !IsHttpOrHttpsUri(s) && !IsAllowedSteamLaunchUri(s);
            int colonIdx = s.IndexOf(':');
            if (colonIdx >= 2)
            {
                int sepIdx = s.IndexOfAny(new char[] { '\\', '/' });
                if (sepIdx < 0 || colonIdx < sepIdx)
                {
                    if (IsAsciiLetter(s[0]))
                    {
                        bool allScheme = true;
                        for (int i = 1; i < colonIdx; i++)
                        {
                            if (!IsSchemeChar(s[i])) { allScheme = false; break; }
                        }
                        if (allScheme) return true;
                    }
                }
            }
            return false;
        }

        public static bool HasUnexpandedEnvVarToken(string raw)
        {
            if (string.IsNullOrEmpty(raw)) return false;
            int i = 0;
            int len = raw.Length;
            while (i < len)
            {
                int start = raw.IndexOf('%', i);
                if (start < 0 || start + 2 >= len) return false;
                int end = raw.IndexOf('%', start + 1);
                if (end < 0) return false;
                if (end > start + 1) return true;
                i = end + 1;
            }
            return false;
        }

        public static bool TryExpandLaunchTarget(string raw, out string expanded, out string error)
        {
            error = null;
            string s = StripOuterQuotes(raw);
            if (string.IsNullOrEmpty(s))
            {
                expanded = "";
                return true;
            }
            if (IsHttpOrHttpsUri(s) || IsAllowedSteamLaunchUri(s))
            {
                expanded = s;
                return true;
            }
            string exp = StripOuterQuotes(Environment.ExpandEnvironmentVariables(s));
            if (IsHttpOrHttpsUri(exp) || IsAllowedSteamLaunchUri(exp))
            {
                expanded = exp;
                return true;
            }
            if (HasUnexpandedEnvVarToken(exp))
            {
                expanded = "";
                error = "Blocked launch target retaining unexpanded environment variable token '" + s + "'.";
                return false;
            }
            if (!IsUncOrDevicePath(exp) && !HasNtfsAlternateDataStream(exp) && exp.IndexOf("://", StringComparison.Ordinal) < 0)
            {
                try
                {
                    if (System.IO.File.Exists(exp) || System.IO.Directory.Exists(exp))
                    {
                        string canon = GetCanonicalLongPath(exp);
                        if (!string.IsNullOrEmpty(canon))
                            exp = canon.Trim();
                    }
                }
                catch { }
            }
            expanded = exp;
            return true;
        }

        public static string ExtractLocalPathForSafetyCheck(string raw)
        {
            string s = StripOuterQuotes(raw);
            if (string.IsNullOrEmpty(s)) return "";
            if (IsHttpOrHttpsUri(s) || IsAllowedSteamLaunchUri(s)) return "";
            s = StripOuterQuotes(Environment.ExpandEnvironmentVariables(s));
            if (string.IsNullOrEmpty(s)) return "";
            if (IsHttpOrHttpsUri(s) || IsAllowedSteamLaunchUri(s)) return "";
            if (s.StartsWith("file://", StringComparison.OrdinalIgnoreCase))
            {
                try
                {
                    Uri u;
                    if (Uri.TryCreate(s, UriKind.Absolute, out u) && u.IsFile)
                        return u.LocalPath;
                }
                catch { }
                return s.Substring(7).TrimStart('/');
            }
            // Never return "" for non-http(s) URI schemes so callers cannot silently bypass safety checks
            return s;
        }

        private static readonly HashSet<string> BlockedLaunchExeNames = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "cmd", "powershell", "powershell_ise", "pwsh", "wt", "conhost",
            "wsl", "wslg", "bash", "git-bash", "sh", "zsh", "dash", "fish", "ash", "busybox",
            "cscript", "wscript", "mshta",
            "rundll32", "regsvr32", "msiexec", "msdt", "certutil", "forfiles", "wmic",
            "bitsadmin", "reg", "sc", "schtasks",
            "pcalua", "msbuild", "csc", "vbc", "installutil", "regasm", "regsvcs",
            "cmstp", "mavinject", "odbcconf", "syncappvpublishingserver", "presentationhost",
            "dotnet", "java", "javaw", "python", "pythonw", "python3", "py", "pyw",
            "node", "npm", "npx", "bun", "deno", "perl", "ruby", "php", "lua", "env",
            "hh", "control", "ssh", "scp", "sftp", "ftp", "telnet", "curl", "wget",
            "tar", "git", "winget", "choco", "diskpart", "bcdedit", "cipher",
            "vssadmin", "wbadmin", "icacls", "takeown", "net", "net1", "at", "taskkill",
            "pcwrun", "wlrmdr", "scriptrunner", "mmc", "netsh", "runas",
            "provlaunch", "certreq", "extrac32", "jsc", "ieexec", "openconsole",
            "ssh-keygen", "regedit", "atbroker", "robocopy"
        };

        private static readonly HashSet<string> BlockedScriptExtensions = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            ".bat", ".cmd", ".ps1", ".ps2", ".psm1", ".psd1", ".ps1xml", ".pssc", ".psc1", ".psc2", ".cdxml",
            ".msh", ".msh1", ".msh2", ".mshxml", ".msh1xml", ".msh2xml",
            ".vbs", ".vbe", ".vb", ".vba",
            ".js", ".jse", ".mjs", ".cjs",
            ".wsf", ".wsh", ".hta", ".msc", ".sct", ".wsc",
            ".py", ".pyw", ".pyz", ".pyzw", ".rb", ".pl", ".php", ".lua", ".sh", ".bash", ".zsh",
            ".com", ".scr", ".pif",
            ".url", ".msi", ".msp", ".mst", ".msix", ".appx", ".appinstaller", ".jar", ".jnlp", ".reg", ".cpl", ".inf",
            ".chm", ".appref-ms", ".scf", ".application", ".gadget", ".xbap",
            ".iso", ".vhd", ".vhdx", ".docm", ".xlsm", ".xll",
            ".ocx", ".dll", ".sys", ".drv",
            ".settingcontent-ms", ".library-ms", ".searchconnector-ms", ".website", ".diagcab"
        };

        private static bool IsVersionedRuntimeName(string name)
        {
            if (string.IsNullOrEmpty(name)) return false;
            string[] prefixes = new string[] { "pythonw", "python", "py", "ruby", "perl", "php", "node" };
            for (int p = 0; p < prefixes.Length; p++)
            {
                string pref = prefixes[p];
                if (name.Length > pref.Length && name.StartsWith(pref, StringComparison.OrdinalIgnoreCase))
                {
                    bool allVer = true;
                    bool hasDigit = false;
                    for (int i = pref.Length; i < name.Length; i++)
                    {
                        char c = name[i];
                        if (c >= '0' && c <= '9') hasDigit = true;
                        else if (c != '.' && c != '-' && c != '_') { allVer = false; break; }
                    }
                    if (allVer && hasDigit) return true;
                }
            }
            return false;
        }

        private static string ExtractNormalizedExeStem(string targetPath)
        {
            string local = ExtractLocalPathForSafetyCheck(targetPath);
            if (string.IsNullOrEmpty(local)) return "";
            string cleaned = local.Trim().TrimEnd('.', ' ');
            if (string.IsNullOrEmpty(cleaned)) return "";
            if (!IsUncOrDevicePath(cleaned) && !HasNtfsAlternateDataStream(cleaned) && cleaned.IndexOf("://", StringComparison.Ordinal) < 0)
            {
                try
                {
                    string canon = GetCanonicalLongPath(cleaned);
                    if (!string.IsNullOrEmpty(canon))
                        cleaned = canon.Trim().TrimEnd('.', ' ');
                }
                catch { }
            }
            string name = "";
            try { name = System.IO.Path.GetFileName(cleaned).Trim().TrimEnd('.', ' ').ToLowerInvariant(); }
            catch { return ""; }
            if (name.EndsWith(".exe", StringComparison.Ordinal))
                name = name.Substring(0, name.Length - 4).TrimEnd('.', ' ');
            return name;
        }

        private static string[] GetPathExtList()
        {
            string raw = Environment.GetEnvironmentVariable("PATHEXT");
            if (string.IsNullOrWhiteSpace(raw))
                raw = ".COM;.EXE;.BAT;.CMD;.VBS;.VBE;.JS;.JSE;.WSF;.WSH;.MSC";
            string[] parts = raw.Split(new char[] { ';' }, StringSplitOptions.RemoveEmptyEntries);
            List<string> exts = new List<string>();
            HashSet<string> seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            for (int i = 0; i < parts.Length; i++)
            {
                string e = parts[i].Trim();
                if (string.IsNullOrEmpty(e)) continue;
                if (!e.StartsWith(".", StringComparison.Ordinal)) e = "." + e;
                if (seen.Add(e)) exts.Add(e);
            }
            if (seen.Add(".ps1")) exts.Add(".ps1");
            return exts.ToArray();
        }

        public static string ResolveExecutableWithPathExt(string rawTarget)
        {
            string s = StripOuterQuotes(rawTarget);
            if (string.IsNullOrEmpty(s)) return "";
            if (IsHttpOrHttpsUri(s) || IsAllowedSteamLaunchUri(s) || IsUncOrDevicePath(s) || HasNtfsAlternateDataStream(s) || s.IndexOf("://", StringComparison.Ordinal) >= 0)
                return s;
            string cleaned = s.Trim().TrimEnd('.', ' ');
            if (string.IsNullOrEmpty(cleaned)) return s;
            try
            {
                if (System.IO.Directory.Exists(cleaned))
                {
                    string dirCanon = GetCanonicalLongPath(cleaned);
                    return string.IsNullOrEmpty(dirCanon) ? cleaned : dirCanon.Trim();
                }
            }
            catch { }

            string ext = "";
            try { ext = System.IO.Path.GetExtension(cleaned).Trim(); }
            catch { return cleaned; }
            bool hasDirSpec = cleaned.IndexOf('\\') >= 0 || cleaned.IndexOf('/') >= 0 || (cleaned.Length >= 2 && IsAsciiLetter(cleaned[0]) && cleaned[1] == ':');
            string[] pathExts = GetPathExtList();

            if (hasDirSpec)
            {
                if (!string.IsNullOrEmpty(ext))
                {
                    try
                    {
                        if (System.IO.File.Exists(cleaned))
                        {
                            string canon = GetCanonicalLongPath(cleaned);
                            return string.IsNullOrEmpty(canon) ? cleaned : canon.Trim();
                        }
                    }
                    catch { }
                }
                for (int i = 0; i < pathExts.Length; i++)
                {
                    string cand = cleaned + pathExts[i];
                    try
                    {
                        if (System.IO.File.Exists(cand))
                        {
                            string canon = GetCanonicalLongPath(cand);
                            return string.IsNullOrEmpty(canon) ? cand : canon.Trim();
                        }
                    }
                    catch { }
                }
                try
                {
                    if (System.IO.File.Exists(cleaned))
                    {
                        string canon = GetCanonicalLongPath(cleaned);
                        return string.IsNullOrEmpty(canon) ? cleaned : canon.Trim();
                    }
                }
                catch { }
                return cleaned;
            }

            List<string> searchDirs = new List<string>();
            HashSet<string> seenDirs = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            Action<string> addDir = delegate(string d)
            {
                if (string.IsNullOrWhiteSpace(d)) return;
                string cd = StripOuterQuotes(d).Trim();
                if (string.IsNullOrEmpty(cd) || IsUncOrDevicePath(cd)) return;
                if (seenDirs.Add(cd)) searchDirs.Add(cd);
            };
            try { addDir(AppDomain.CurrentDomain.BaseDirectory); } catch { }
            try { addDir(Environment.CurrentDirectory); } catch { }
            string sysRoot = Environment.GetEnvironmentVariable("SystemRoot");
            if (!string.IsNullOrWhiteSpace(sysRoot))
            {
                addDir(System.IO.Path.Combine(sysRoot, "System32"));
                addDir(sysRoot);
            }
            string pathEnv = Environment.GetEnvironmentVariable("PATH") ?? "";
            string[] pathParts = pathEnv.Split(new char[] { ';' }, StringSplitOptions.RemoveEmptyEntries);
            for (int i = 0; i < pathParts.Length; i++) addDir(pathParts[i]);

            for (int d = 0; d < searchDirs.Count; d++)
            {
                string dir = searchDirs[d];
                if (!string.IsNullOrEmpty(ext))
                {
                    try
                    {
                        string direct = System.IO.Path.Combine(dir, cleaned);
                        if (System.IO.File.Exists(direct))
                        {
                            string canon = GetCanonicalLongPath(direct);
                            return string.IsNullOrEmpty(canon) ? direct : canon.Trim();
                        }
                    }
                    catch { }
                }
                for (int e = 0; e < pathExts.Length; e++)
                {
                    try
                    {
                        string cand = System.IO.Path.Combine(dir, cleaned + pathExts[e]);
                        if (System.IO.File.Exists(cand))
                        {
                            string canon = GetCanonicalLongPath(cand);
                            return string.IsNullOrEmpty(canon) ? cand : canon.Trim();
                        }
                    }
                    catch { }
                }
            }
            return cleaned;
        }

        private static List<string> SplitLauncherArgTokens(string raw)
        {
            List<string> tokens = new List<string>();
            if (string.IsNullOrWhiteSpace(raw)) return tokens;
            StringBuilder cur = new StringBuilder();
            bool inQuote = false;
            char quoteChar = '\0';
            bool hasTok = false;
            for (int i = 0; i < raw.Length; i++)
            {
                char c = raw[i];
                if (inQuote)
                {
                    if (c == '\\' && i + 1 < raw.Length && raw[i + 1] == quoteChar)
                    {
                        cur.Append(raw[++i]);
                        continue;
                    }
                    if (c == quoteChar)
                    {
                        inQuote = false;
                        quoteChar = '\0';
                        continue;
                    }
                    cur.Append(c);
                    continue;
                }
                if (c == '"' || c == '\'')
                {
                    inQuote = true;
                    quoteChar = c;
                    hasTok = true;
                    continue;
                }
                if (char.IsWhiteSpace(c))
                {
                    if (hasTok)
                    {
                        tokens.Add(cur.ToString());
                        cur.Length = 0;
                        hasTok = false;
                    }
                    continue;
                }
                cur.Append(c);
                hasTok = true;
            }
            if (hasTok) tokens.Add(cur.ToString());
            return tokens;
        }

        private static bool MatchesDangerousLauncherFlag(string normFlag, string flagName)
        {
            return normFlag == flagName || normFlag.StartsWith(flagName + "=", StringComparison.Ordinal);
        }

        public static bool HasDangerousLauncherArgs(string procArgs)
        {
            if (string.IsNullOrWhiteSpace(procArgs)) return false;
            List<string> tokens = SplitLauncherArgTokens(procArgs);
            bool hasNoSandbox = false;
            for (int i = 0; i < tokens.Count; i++)
            {
                string tok = StripOuterQuotes(tokens[i]).Trim().ToLowerInvariant();
                if (string.IsNullOrEmpty(tok)) continue;
                bool hasFlagPrefix = tok.StartsWith("-", StringComparison.Ordinal) || tok.StartsWith("/", StringComparison.Ordinal);
                if (!hasFlagPrefix) continue;
                string norm = tok.TrimStart('-', '/');
                if (string.IsNullOrEmpty(norm)) continue;
                if (MatchesDangerousLauncherFlag(norm, "gpu-launcher") ||
                    MatchesDangerousLauncherFlag(norm, "renderer-cmd-prefix") ||
                    MatchesDangerousLauncherFlag(norm, "utility-cmd-prefix") ||
                    MatchesDangerousLauncherFlag(norm, "browser-subprocess-path") ||
                    MatchesDangerousLauncherFlag(norm, "remote-debugging-port") ||
                    MatchesDangerousLauncherFlag(norm, "remote-debugging-pipe") ||
                    MatchesDangerousLauncherFlag(norm, "load-extension") ||
                    MatchesDangerousLauncherFlag(norm, "ppapi-plugin-launcher") ||
                    MatchesDangerousLauncherFlag(norm, "nacl-loader-cmd-prefix") ||
                    MatchesDangerousLauncherFlag(norm, "ms-enable-electron-run-as-node") ||
                    MatchesDangerousLauncherFlag(norm, "inspect") ||
                    MatchesDangerousLauncherFlag(norm, "inspect-brk") ||
                    MatchesDangerousLauncherFlag(norm, "inspect-port") ||
                    MatchesDangerousLauncherFlag(norm, "user-data-dir") ||
                    MatchesDangerousLauncherFlag(norm, "disable-web-security") ||
                    MatchesDangerousLauncherFlag(norm, "js-flags"))
                {
                    return true;
                }
                if (MatchesDangerousLauncherFlag(norm, "no-sandbox"))
                {
                    hasNoSandbox = true;
                }
            }
            if (hasNoSandbox && tokens.Count > 1)
                return true;
            return false;
        }

        public static bool IsShellInterpreterExe(string targetPath)
        {
            string local = ExtractLocalPathForSafetyCheck(targetPath);
            if (string.IsNullOrEmpty(local)) return false;
            if (HasUnexpandedEnvVarToken(local)) return true;
            if (IsDisallowedLaunchUri(targetPath) || IsDisallowedLaunchUri(local)) return true;
            if (HasNtfsAlternateDataStream(local)) return true;
            string resolved = ResolveExecutableWithPathExt(local);
            string name = ExtractNormalizedExeStem(string.IsNullOrEmpty(resolved) ? local : resolved);
            if (string.IsNullOrEmpty(name)) return false;
            return BlockedLaunchExeNames.Contains(name) || IsVersionedRuntimeName(name);
        }

        public static bool IsExplorerWithUnsafeArgs(string targetPath, string procArgs)
        {
            if (string.IsNullOrWhiteSpace(procArgs)) return false;
            string name = ExtractNormalizedExeStem(targetPath);
            if (name != "explorer") return false;
            string rawArgs = procArgs.Trim();
            string a = IsHttpOrHttpsUri(rawArgs) ? rawArgs : Environment.ExpandEnvironmentVariables(rawArgs).Trim();
            if (!IsHttpOrHttpsUri(a) && HasUnexpandedEnvVarToken(a)) return true;
            if (IsUncOrDevicePath(a) || a.IndexOf("\\\\", StringComparison.Ordinal) >= 0) return true;
            if (a.IndexOf("://", StringComparison.Ordinal) >= 0 && !IsHttpOrHttpsUri(a)) return true;
            string[] tokens = a.Split(new char[] { ' ', '\t', ',', ';', '=' }, StringSplitOptions.RemoveEmptyEntries);
            for (int i = 0; i < tokens.Length; i++)
            {
                string tok = StripOuterQuotes(tokens[i]);
                if (string.IsNullOrEmpty(tok) || tok.StartsWith("/", StringComparison.Ordinal)) continue;
                if (!IsHttpOrHttpsUri(tok))
                {
                    tok = StripOuterQuotes(Environment.ExpandEnvironmentVariables(tok));
                    if (!IsHttpOrHttpsUri(tok) && HasUnexpandedEnvVarToken(tok)) return true;
                }
                if (IsDisallowedLaunchUri(tok) || IsUncOrDevicePath(tok) || HasNtfsAlternateDataStream(tok)) return true;
                if (IsDirectScriptFile(tok) || IsShellInterpreterExe(tok)) return true;
                string cleaned = tok.Trim().TrimEnd('.', ' ');
                if (cleaned.EndsWith(".lnk", StringComparison.OrdinalIgnoreCase) ||
                    cleaned.EndsWith(".exe", StringComparison.OrdinalIgnoreCase))
                    return true;
            }
            return false;
        }

        public static bool IsDirectScriptFile(string targetPath)
        {
            string local = ExtractLocalPathForSafetyCheck(targetPath);
            if (string.IsNullOrEmpty(local)) return false;
            if (HasUnexpandedEnvVarToken(local)) return true;
            if (IsDisallowedLaunchUri(targetPath) || IsDisallowedLaunchUri(local)) return true;
            if (HasNtfsAlternateDataStream(local)) return true;
            string cleaned = local.Trim().TrimEnd('.', ' ');
            if (string.IsNullOrEmpty(cleaned)) return false;
            string rawExt = "";
            try { rawExt = System.IO.Path.GetExtension(cleaned).Trim().TrimEnd('.', ' ').ToLowerInvariant(); }
            catch { return true; }
            if (!string.IsNullOrEmpty(rawExt) && BlockedScriptExtensions.Contains(rawExt))
                return true;
            if (!IsUncOrDevicePath(cleaned) && cleaned.IndexOf("://", StringComparison.Ordinal) < 0)
            {
                try
                {
                    string pathExtResolved = ResolveExecutableWithPathExt(cleaned);
                    if (!string.IsNullOrEmpty(pathExtResolved))
                    {
                        string peClean = pathExtResolved.Trim().TrimEnd('.', ' ');
                        string peExt = System.IO.Path.GetExtension(peClean).Trim().TrimEnd('.', ' ').ToLowerInvariant();
                        if (!string.IsNullOrEmpty(peExt) && BlockedScriptExtensions.Contains(peExt))
                            return true;
                    }
                }
                catch { }
                try
                {
                    string canon = GetCanonicalLongPath(cleaned);
                    if (!string.IsNullOrEmpty(canon))
                    {
                        string canonClean = canon.Trim().TrimEnd('.', ' ');
                        string canonExt = System.IO.Path.GetExtension(canonClean).Trim().TrimEnd('.', ' ').ToLowerInvariant();
                        if (!string.IsNullOrEmpty(canonExt) && BlockedScriptExtensions.Contains(canonExt))
                            return true;
                    }
                }
                catch { }
            }
            return false;
        }

        public static bool IsShortcutFile(string targetPath)
        {
            string local = ExtractLocalPathForSafetyCheck(targetPath);
            if (string.IsNullOrEmpty(local)) return false;
            string cleaned = local.Trim().TrimEnd('.', ' ');
            return cleaned.EndsWith(".lnk", StringComparison.OrdinalIgnoreCase);
        }

        public static bool ResolveShortcutIterative(string initialPath, string initialArgs, int maxHops, out string finalTarget, out string finalArgs, out string error)
        {
            finalTarget = StripOuterQuotes(initialPath);
            finalArgs = initialArgs ?? "";
            error = null;
            if (maxHops < 1) maxHops = 5;

            HashSet<string> visited = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            for (int hop = 0; hop < maxHops; hop++)
            {
                string expandedHop, expandErr;
                if (!TryExpandLaunchTarget(finalTarget, out expandedHop, out expandErr))
                {
                    error = expandErr;
                    return false;
                }
                finalTarget = expandedHop;
                if (IsUncOrDevicePath(finalTarget))
                {
                    error = "Blocked UNC/device shortcut target: " + finalTarget;
                    return false;
                }
                if (HasNtfsAlternateDataStream(finalTarget))
                {
                    error = "Blocked NTFS alternate data stream path: " + finalTarget;
                    return false;
                }
                if (!IsShortcutFile(finalTarget))
                    return true;

                string canonicalLnk = finalTarget.Trim().TrimEnd('.', ' ');
                try { canonicalLnk = System.IO.Path.GetFullPath(canonicalLnk); } catch { }
                if (!visited.Add(canonicalLnk))
                {
                    error = "Blocked circular .lnk shortcut chain: " + finalTarget;
                    return false;
                }
                string scTarget, scArgs, scWd;
                if (!AppResolver.ResolveShortcutTarget(canonicalLnk, out scTarget, out scArgs, out scWd) || string.IsNullOrWhiteSpace(scTarget))
                {
                    error = "Blocked unresolved or invalid .lnk shortcut (fail-closed): " + finalTarget;
                    return false;
                }
                finalTarget = StripOuterQuotes(scTarget);
                if (!string.IsNullOrWhiteSpace(scArgs))
                {
                    finalArgs = string.IsNullOrWhiteSpace(finalArgs) ? scArgs.Trim() : (scArgs.Trim() + " " + finalArgs.Trim());
                }
            }

            string expandedFinal, finalExpandErr;
            if (!TryExpandLaunchTarget(finalTarget, out expandedFinal, out finalExpandErr))
            {
                error = finalExpandErr;
                return false;
            }
            finalTarget = expandedFinal;
            if (IsUncOrDevicePath(finalTarget))
            {
                error = "Blocked UNC/device shortcut target: " + finalTarget;
                return false;
            }
            if (HasNtfsAlternateDataStream(finalTarget))
            {
                error = "Blocked NTFS alternate data stream path: " + finalTarget;
                return false;
            }
            if (IsShortcutFile(finalTarget))
            {
                error = "Blocked .lnk shortcut chain exceeding max depth (" + maxHops + ")";
                return false;
            }
            return true;
        }

        private static string EnsureTrailingBackslash(string dir)
        {
            if (string.IsNullOrEmpty(dir)) return dir;
            return dir.EndsWith("\\", StringComparison.Ordinal) ? dir : (dir + "\\");
        }

        private static void RejectReparsePointsUnderRoot(string targetFull, string rootWithSlash)
        {
            string cur = targetFull.TrimEnd('\\', '/');
            string rootTrim = rootWithSlash.TrimEnd('\\', '/');
            while (!string.IsNullOrEmpty(cur) && cur.Length > rootTrim.Length)
            {
                try
                {
                    if (System.IO.File.Exists(cur) || System.IO.Directory.Exists(cur))
                    {
                        System.IO.FileAttributes attrs = System.IO.File.GetAttributes(cur);
                        if ((attrs & System.IO.FileAttributes.ReparsePoint) != 0)
                            throw new ArgumentException("Blocked symlink/junction inside output path: " + cur);
                    }
                }
                catch (ArgumentException) { throw; }
                catch { }
                string parent = System.IO.Path.GetDirectoryName(cur);
                if (string.IsNullOrEmpty(parent) || string.Equals(parent, cur, StringComparison.OrdinalIgnoreCase))
                    break;
                cur = parent;
            }
        }

        public static string ValidateSafeTempOutputPath(string rawPath, string[] allowedExtensions, string paramName)
        {
            string label = string.IsNullOrEmpty(paramName) ? "path" : paramName;
            string s = StripOuterQuotes(rawPath);
            if (string.IsNullOrWhiteSpace(s))
                throw new ArgumentException("Invalid " + label + ": path is empty");
            if (s.IndexOf('\0') >= 0 || s.IndexOf('\r') >= 0 || s.IndexOf('\n') >= 0)
                throw new ArgumentException("Invalid " + label + ": control characters are not allowed");
            if (IsUncOrDevicePath(s))
                throw new ArgumentException("Blocked " + label + ": UNC and device paths are not allowed");
            if (HasNtfsAlternateDataStream(s))
                throw new ArgumentException("Blocked " + label + ": NTFS alternate data streams are not allowed");
            if (s.TrimEnd('.', ' ') != s)
                throw new ArgumentException("Blocked " + label + ": trailing dots or spaces are not allowed");

            string full;
            try { full = System.IO.Path.GetFullPath(s); }
            catch (Exception ex) { throw new ArgumentException("Invalid " + label + ": " + ex.Message); }

            string ext = (System.IO.Path.GetExtension(full) ?? "").ToLowerInvariant();
            bool extOk = false;
            if (allowedExtensions != null)
            {
                for (int i = 0; i < allowedExtensions.Length; i++)
                {
                    if (string.Equals(ext, allowedExtensions[i], StringComparison.OrdinalIgnoreCase))
                    {
                        extOk = true;
                        break;
                    }
                }
            }
            if (!extOk)
                throw new ArgumentException("Blocked " + label + ": extension '" + ext + "' is not allowed (allowed: " + string.Join(", ", allowedExtensions ?? new string[0]) + ")");

            string tempRoot = EnsureTrailingBackslash(GetCanonicalLongPath(System.IO.Path.GetFullPath(System.IO.Path.GetTempPath())));
            string canonFull = GetCanonicalLongPath(full);
            if (!canonFull.StartsWith(tempRoot, StringComparison.OrdinalIgnoreCase))
                throw new ArgumentException("Blocked " + label + ": output path must be inside TEMP directory (" + tempRoot + ")");

            RejectReparsePointsUnderRoot(canonFull, tempRoot);
            return canonFull;
        }

        public static string ValidateSafeTempOutputDir(string rawDir, string paramName)
        {
            string label = string.IsNullOrEmpty(paramName) ? "out_dir" : paramName;
            string s = StripOuterQuotes(rawDir);
            if (string.IsNullOrWhiteSpace(s))
                throw new ArgumentException("Invalid " + label + ": directory path is empty");
            if (s.IndexOf('\0') >= 0 || s.IndexOf('\r') >= 0 || s.IndexOf('\n') >= 0)
                throw new ArgumentException("Invalid " + label + ": control characters are not allowed");
            if (IsUncOrDevicePath(s))
                throw new ArgumentException("Blocked " + label + ": UNC and device paths are not allowed");
            if (HasNtfsAlternateDataStream(s))
                throw new ArgumentException("Blocked " + label + ": NTFS alternate data streams are not allowed");

            string full;
            try { full = System.IO.Path.GetFullPath(s); }
            catch (Exception ex) { throw new ArgumentException("Invalid " + label + ": " + ex.Message); }

            string tempRoot = EnsureTrailingBackslash(GetCanonicalLongPath(System.IO.Path.GetFullPath(System.IO.Path.GetTempPath())));
            string canonDir = EnsureTrailingBackslash(GetCanonicalLongPath(full));
            if (!canonDir.StartsWith(tempRoot, StringComparison.OrdinalIgnoreCase))
                throw new ArgumentException("Blocked " + label + ": output directory must be inside TEMP directory (" + tempRoot + ")");

            string trimmedCanonDir = canonDir.TrimEnd('\\');
            RejectReparsePointsUnderRoot(trimmedCanonDir, tempRoot);
            return trimmedCanonDir;
        }

        private const uint RX_IO_REPARSE_TAG_MOUNT_POINT = 0xA0000003u;
        private const uint RX_IO_REPARSE_TAG_SYMLINK = 0xA000000Cu;

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        private struct RxWin32FindData
        {
            public uint dwFileAttributes;
            public System.Runtime.InteropServices.ComTypes.FILETIME ftCreationTime;
            public System.Runtime.InteropServices.ComTypes.FILETIME ftLastAccessTime;
            public System.Runtime.InteropServices.ComTypes.FILETIME ftLastWriteTime;
            public uint nFileSizeHigh;
            public uint nFileSizeLow;
            public uint dwReserved0;
            public uint dwReserved1;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)]
            public string cFileName;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 14)]
            public string cAlternateFileName;
        }

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern IntPtr FindFirstFileW(string lpFileName, out RxWin32FindData lpFindFileData);

        [DllImport("kernel32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool FindClose(IntPtr hFindFile);

        private static bool IsSymlinkOrJunctionReparsePoint(string targetPath)
        {
            string trimmed = (targetPath ?? "").TrimEnd('\\', '/');
            if (string.IsNullOrEmpty(trimmed)) return false;
            RxWin32FindData fd;
            IntPtr h = FindFirstFileW(trimmed, out fd);
            if (h == IntPtr.Zero || h == new IntPtr(-1))
            {
                // Fail closed when attributes reported ReparsePoint but reparse tag cannot be inspected
                return true;
            }
            try
            {
                uint tag = fd.dwReserved0;
                if (tag == RX_IO_REPARSE_TAG_SYMLINK || tag == RX_IO_REPARSE_TAG_MOUNT_POINT) return true;
                // Allow OneDrive / Windows Cloud Files On-Demand placeholder tags (low 16 bits 0x001A)
                if ((tag & 0x0000FFFFu) == 0x0000001Au) return false;
                return false;
            }
            finally
            {
                FindClose(h);
            }
        }

        public static string ValidateSafeCommandsFilePath(string rawPath)
        {
            return ValidateSafeCommandsFilePath(rawPath, "commands_file");
        }

        public static string ValidateSafeCommandsFilePath(string rawPath, string paramName)
        {
            string label = string.IsNullOrEmpty(paramName) ? "commands_file" : paramName;
            string s = StripOuterQuotes(rawPath);
            if (string.IsNullOrWhiteSpace(s))
                throw new ArgumentException("Invalid " + label + ": path is empty");
            if (s.IndexOf('\0') >= 0 || s.IndexOf('\r') >= 0 || s.IndexOf('\n') >= 0)
                throw new ArgumentException("Invalid " + label + ": control characters are not allowed");
            if (IsUncOrDevicePath(s))
                throw new ArgumentException("Blocked " + label + ": UNC and device paths are not allowed");
            if (HasNtfsAlternateDataStream(s))
                throw new ArgumentException("Blocked " + label + ": NTFS alternate data streams are not allowed");
            if (s.TrimEnd('.', ' ') != s)
                throw new ArgumentException("Blocked " + label + ": trailing dots or spaces are not allowed");

            string full;
            try { full = System.IO.Path.GetFullPath(s); }
            catch (Exception ex) { throw new ArgumentException("Invalid " + label + ": " + ex.Message); }

            string ext = (System.IO.Path.GetExtension(full) ?? "").ToLowerInvariant();
            if (ext != ".json")
                throw new ArgumentException("Blocked " + label + ": only .json files are allowed (got '" + ext + "')");

            try
            {
                System.IO.FileAttributes attrs = System.IO.File.GetAttributes(full);
                if ((attrs & System.IO.FileAttributes.ReparsePoint) != 0 && IsSymlinkOrJunctionReparsePoint(full))
                    throw new ArgumentException("Blocked " + label + ": symlinks/junctions are not allowed");
                if ((attrs & System.IO.FileAttributes.Directory) != 0)
                    throw new ArgumentException("Blocked " + label + ": path must be a regular file, not a directory");
            }
            catch (ArgumentException) { throw; }
            catch (System.IO.FileNotFoundException) { }
            catch (System.IO.DirectoryNotFoundException) { }

            string rootTrim = (System.IO.Path.GetPathRoot(full) ?? "").TrimEnd('\\', '/');
            string curDir = (System.IO.Path.GetDirectoryName(full) ?? "").TrimEnd('\\', '/');
            while (!string.IsNullOrEmpty(curDir) && curDir.Length > rootTrim.Length)
            {
                try
                {
                    if (System.IO.Directory.Exists(curDir))
                    {
                        System.IO.FileAttributes pAttrs = System.IO.File.GetAttributes(curDir);
                        if ((pAttrs & System.IO.FileAttributes.ReparsePoint) != 0 && IsSymlinkOrJunctionReparsePoint(curDir))
                            throw new ArgumentException("Blocked " + label + ": ancestor directory must not be a symlink/junction");
                    }
                }
                catch (ArgumentException) { throw; }
                catch { }
                string nextDir = (System.IO.Path.GetDirectoryName(curDir) ?? "").TrimEnd('\\', '/');
                if (string.IsNullOrEmpty(nextDir) || string.Equals(nextDir, curDir, StringComparison.OrdinalIgnoreCase))
                    break;
                curDir = nextDir;
            }

            return GetCanonicalLongPath(full);
        }

        public static bool IsAllowedPaintImageExtension(string path)
        {
            string local = StripOuterQuotes(path);
            if (string.IsNullOrEmpty(local)) return false;
            string ext = "";
            try { ext = System.IO.Path.GetExtension(local).Trim().ToLowerInvariant(); }
            catch { return false; }
            return ext == ".png" || ext == ".jpg" || ext == ".jpeg" || ext == ".bmp" ||
                   ext == ".gif" || ext == ".webp" || ext == ".tif" || ext == ".tiff" ||
                   ext == ".ico" || ext == ".svg" || ext == ".psd" || ext == ".kra" ||
                   ext == ".xcf" || ext == ".pdn" || ext == ".clip" || ext == ".avif" ||
                   ext == ".heic" || ext == ".heif" || ext == ".jxl";
        }

        [ComImport]
        [Guid("A5CD92FF-29BE-454C-8D04-D82879FB3F1B")]
        [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IVirtualDesktopManager
        {
            [PreserveSig]
            int IsWindowOnCurrentVirtualDesktop(IntPtr topLevelWindow, [MarshalAs(UnmanagedType.Bool)] out bool onCurrentDesktop);
        }

        private static readonly Guid ClsidVirtualDesktopManager = new Guid("AA509086-5CA9-4C25-8F95-589D3C07B48A");
        private static readonly Type CachedVdmType = InitVdmType();

        private static Type InitVdmType()
        {
            try { return Type.GetTypeFromCLSID(ClsidVirtualDesktopManager); }
            catch { return null; }
        }

        public sealed class VirtualDesktopChecker : IDisposable
        {
            private object _vdmObj;
            private IVirtualDesktopManager _vdm;
            private bool _initialized;

            private void EnsureCreated()
            {
                if (_initialized) return;
                _initialized = true;
                try
                {
                    if (CachedVdmType == null) return;
                    _vdmObj = Activator.CreateInstance(CachedVdmType);
                    _vdm = _vdmObj as IVirtualDesktopManager;
                }
                catch
                {
                    _vdm = null;
                }
            }

            public bool IsOnCurrentDesktop(IntPtr hwnd)
            {
                if (hwnd == IntPtr.Zero) return true;
                EnsureCreated();
                if (_vdm == null) return true;
                try
                {
                    bool onCurrent = true;
                    int hr = _vdm.IsWindowOnCurrentVirtualDesktop(hwnd, out onCurrent);
                    return hr == 0 ? onCurrent : true;
                }
                catch
                {
                    return true;
                }
            }

            public void Dispose()
            {
                _vdm = null;
                if (_vdmObj != null && Marshal.IsComObject(_vdmObj))
                {
                    try { Marshal.ReleaseComObject(_vdmObj); } catch { }
                }
                _vdmObj = null;
            }
        }

        public static bool IsWindowOnCurrentVirtualDesktop(IntPtr hwnd)
        {
            if (hwnd == IntPtr.Zero) return true;
            using (VirtualDesktopChecker checker = new VirtualDesktopChecker())
            {
                return checker.IsOnCurrentDesktop(hwnd);
            }
        }

        [ComImport]
        [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6")]
        [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IMMDeviceEnumerator
        {
            [PreserveSig]
            int EnumAudioEndpoints(int dataFlow, int dwStateMask, out IntPtr ppDevices);
            [PreserveSig]
            int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice ppEndpoint);
        }

        [ComImport]
        [Guid("D666063F-1587-4E43-81F1-B948E807363F")]
        [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IMMDevice
        {
            [PreserveSig]
            int Activate(ref Guid iid, int dwClsCtx, IntPtr pActivationParams, [MarshalAs(UnmanagedType.IUnknown)] out object ppInterface);
        }

        [ComImport]
        [Guid("5CDF2C82-841E-4546-9722-0CF74078229A")]
        [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private interface IAudioEndpointVolume
        {
            [PreserveSig] int RegisterControlChangeNotify(IntPtr pNotify);
            [PreserveSig] int UnregisterControlChangeNotify(IntPtr pNotify);
            [PreserveSig] int GetChannelCount(out uint pnChannelCount);
            [PreserveSig] int SetMasterVolumeLevel(float fLevelDB, ref Guid pguidEventContext);
            [PreserveSig] int SetMasterVolumeLevelScalar(float fLevel, ref Guid pguidEventContext);
            [PreserveSig] int GetMasterVolumeLevel(out float pfLevelDB);
            [PreserveSig] int GetMasterVolumeLevelScalar(out float pfLevel);
            [PreserveSig] int SetChannelVolumeLevel(uint nChannel, float fLevelDB, ref Guid pguidEventContext);
            [PreserveSig] int SetChannelVolumeLevelScalar(uint nChannel, float fLevel, ref Guid pguidEventContext);
            [PreserveSig] int GetChannelVolumeLevel(uint nChannel, out float pfLevelDB);
            [PreserveSig] int GetChannelVolumeLevelScalar(uint nChannel, out float pfLevel);
            [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, ref Guid pguidEventContext);
            [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool pbMute);
        }

        private static readonly Guid ClsidMMDeviceEnumerator = new Guid("BCDE0395-E52F-467C-8E3D-C4579291692E");
        private static readonly Guid IidAudioEndpointVolume = new Guid("5CDF2C82-841E-4546-9722-0CF74078229A");

        private static bool WithDefaultAudioEndpoint(Action<IAudioEndpointVolume> action)
        {
            object enumObj = null;
            IMMDevice dev = null;
            object volObj = null;
            try
            {
                Type enumType = Type.GetTypeFromCLSID(ClsidMMDeviceEnumerator);
                if (enumType == null) return false;
                enumObj = Activator.CreateInstance(enumType);
                IMMDeviceEnumerator enumerator = enumObj as IMMDeviceEnumerator;
                if (enumerator == null) return false;
                if (enumerator.GetDefaultAudioEndpoint(0, 1, out dev) != 0 || dev == null) return false;
                Guid iid = IidAudioEndpointVolume;
                if (dev.Activate(ref iid, 23, IntPtr.Zero, out volObj) != 0 || volObj == null) return false;
                IAudioEndpointVolume vol = volObj as IAudioEndpointVolume;
                if (vol == null) return false;
                action(vol);
                return true;
            }
            catch
            {
                return false;
            }
            finally
            {
                if (volObj != null && Marshal.IsComObject(volObj)) { try { Marshal.ReleaseComObject(volObj); } catch { } }
                if (dev != null && Marshal.IsComObject(dev)) { try { Marshal.ReleaseComObject(dev); } catch { } }
                if (enumObj != null && Marshal.IsComObject(enumObj)) { try { Marshal.ReleaseComObject(enumObj); } catch { } }
            }
        }

        public static Dictionary<string, object> GetAudioState()
        {
            Dictionary<string, object> res = new Dictionary<string, object>();
            int volPct = -1;
            bool muted = false;
            bool ok = WithDefaultAudioEndpoint(delegate (IAudioEndpointVolume vol)
            {
                float scalar;
                if (vol.GetMasterVolumeLevelScalar(out scalar) == 0)
                {
                    volPct = (int)Math.Round(Math.Max(0.0f, Math.Min(1.0f, scalar)) * 100.0f);
                }
                bool m;
                if (vol.GetMute(out m) == 0) muted = m;
            });
            res["available"] = ok;
            res["volume_percent"] = volPct;
            res["muted"] = muted;
            return res;
        }

        public static bool SetMasterVolume(int percent)
        {
            int clamped = Math.Max(0, Math.Min(100, percent));
            float scalar = clamped / 100.0f;
            bool ok = false;
            WithDefaultAudioEndpoint(delegate (IAudioEndpointVolume vol)
            {
                Guid ctx = Guid.Empty;
                ok = (vol.SetMasterVolumeLevelScalar(scalar, ref ctx) == 0);
            });
            return ok;
        }

        public static bool SetMasterMute(bool muted)
        {
            bool ok = false;
            WithDefaultAudioEndpoint(delegate (IAudioEndpointVolume vol)
            {
                Guid ctx = Guid.Empty;
                ok = (vol.SetMute(muted, ref ctx) == 0);
            });
            return ok;
        }

        public static bool ToggleMasterMute(out bool nowMuted)
        {
            bool targetMute = false;
            bool ok = false;
            WithDefaultAudioEndpoint(delegate (IAudioEndpointVolume vol)
            {
                bool cur;
                if (vol.GetMute(out cur) == 0)
                {
                    targetMute = !cur;
                    Guid ctx = Guid.Empty;
                    ok = (vol.SetMute(targetMute, ref ctx) == 0);
                }
            });
            nowMuted = targetMute;
            return ok;
        }

        public static string GetControlText(IntPtr hWnd)
        {
            IntPtr lenRes;
            int len = 0;
            if (SendMessageTimeout(hWnd, WM_GETTEXTLENGTH, IntPtr.Zero, IntPtr.Zero, SMTO_ABORTIFHUNG, 1000, out lenRes) != IntPtr.Zero)
                len = (int)lenRes.ToInt64();
            if (len > 0)
            {
                int cap = Math.Min(len + 1, 2048);
                StringBuilder sb = new StringBuilder(cap);
                IntPtr txtRes;
                if (SendMessageTimeout(hWnd, WM_GETTEXT, new IntPtr(cap), sb, SMTO_ABORTIFHUNG, 1000, out txtRes) != IntPtr.Zero)
                    return sb.ToString();
            }
            int wlen = GetWindowTextLength(hWnd);
            if (wlen > 0)
            {
                StringBuilder sb = new StringBuilder(Math.Min(wlen + 1, 2048));
                GetWindowText(hWnd, sb, sb.Capacity);
                return sb.ToString();
            }
            return "";
        }

        private static bool IsModernUiClassName(string clsUpper)
        {
            if (string.IsNullOrEmpty(clsUpper)) return false;
            return clsUpper.Contains("DIRECTUIHWND") ||
                   clsUpper.Contains("CHROME_WIDGETWIN") ||
                   clsUpper.Contains("CHROME_RENDERWIDGETHOSTHWND") ||
                   clsUpper.Contains("WINDOWS.UI.CORE") ||
                   clsUpper.Contains("MICROSOFT.UI.CONTENT") ||
                   clsUpper.Contains("HWNDWRAPPER") ||
                   clsUpper.Contains("SYSLISTVIEW32") ||
                   clsUpper.Contains("SYSTREEVIEW32") ||
                   clsUpper.Contains("QT5") ||
                   clsUpper.Contains("QT6");
        }

        public static List<ElementInfo> TryWin32FastObserve(WindowInfo win, int maxElements, out int interactiveCount)
        {
            interactiveCount = 0;
            List<ElementInfo> list = new List<ElementInfo>();
            if (win == null || win.Hwnd == 0) return list;
            if (IsModernUiClassName((win.ClassName ?? "").ToUpperInvariant())) return list;

            bool hasModernChild = false;
            int seq = 1;
            int inter = 0;
            StringBuilder clsSb = new StringBuilder(128);
            EnumChildWindows(new IntPtr(win.Hwnd), delegate(IntPtr ch, IntPtr lParam)
            {
                if (list.Count >= maxElements) return false;
                if (!IsWindowVisible(ch) || !IsWindowEnabled(ch)) return true;

                clsSb.Length = 0;
                GetClassName(ch, clsSb, clsSb.Capacity);
                string cls = clsSb.ToString().ToUpperInvariant();
                if (IsModernUiClassName(cls))
                {
                    hasModernChild = true;
                    return false;
                }

                RECT rc;
                if (!GetWindowRect(ch, out rc)) return true;
                int w = rc.Right - rc.Left;
                int h = rc.Bottom - rc.Top;
                if (w <= 2 || h <= 2) return true;
                if (rc.Right < win.Left - 10 || rc.Bottom < win.Top - 10 ||
                    rc.Left > win.Right + 10 || rc.Top > win.Bottom + 10)
                    return true;

                string shortType = null;
                int controlTypeId = 50000;
                bool isInter = true;
                bool isPwd = false;
                bool canInv = false, canVal = false, canTog = false, canSel = false;
                int toggleState = -1;
                string name = "";
                string val = "";

                if (cls.Contains("BUTTON"))
                {
                    int style = GetWindowStyle(ch) & BS_TYPEMASK;
                    if (style == 7) return true; // BS_GROUPBOX
                    name = TrimClean(GetControlText(ch), 80);
                    if (style == 2 || style == 3 || style == 5 || style == 6)
                    {
                        shortType = "Chk";
                        controlTypeId = 50002;
                        canInv = true;
                        canTog = true;
                        IntPtr chkRes;
                        toggleState = SendMessageTimeout(ch, BM_GETCHECK, IntPtr.Zero, IntPtr.Zero, SMTO_ABORTIFHUNG, 1000, out chkRes) != IntPtr.Zero
                            ? (int)chkRes.ToInt64() : -1;
                    }
                    else if (style == 4 || style == 9)
                    {
                        shortType = "Radio";
                        controlTypeId = 50013;
                        canInv = true;
                        canSel = true;
                        IntPtr radRes;
                        toggleState = SendMessageTimeout(ch, BM_GETCHECK, IntPtr.Zero, IntPtr.Zero, SMTO_ABORTIFHUNG, 1000, out radRes) != IntPtr.Zero
                            ? (int)radRes.ToInt64() : -1;
                    }
                    else
                    {
                        shortType = "Btn";
                        controlTypeId = 50000;
                        canInv = true;
                    }
                }
                else if (cls.Contains("EDIT") || cls.Contains("RICHEDIT"))
                {
                    shortType = "Edit";
                    controlTypeId = 50004;
                    canVal = true;
                    int editStyle = GetWindowStyle(ch);
                    IntPtr pwdCharRes;
                    bool hasPwdChar = SendMessageTimeout(ch, EM_GETPASSWORDCHAR, IntPtr.Zero, IntPtr.Zero, SMTO_ABORTIFHUNG, 500, out pwdCharRes) != IntPtr.Zero
                        && pwdCharRes != IntPtr.Zero;
                    isPwd = ((editStyle & ES_PASSWORD) != 0) || hasPwdChar;
                    val = isPwd ? "[REDACTED]" : TrimClean(GetControlText(ch), 64);
                }
                else if (cls.Contains("COMBOBOX"))
                {
                    shortType = "Combo";
                    controlTypeId = 50003;
                    canVal = true;
                    val = TrimClean(GetControlText(ch), 64);
                }
                else if (cls.Contains("LISTBOX"))
                {
                    shortType = "List";
                    controlTypeId = 50008;
                    canSel = true;
                }
                else
                {
                    return true;
                }

                ElementInfo info = new ElementInfo();
                info.Id = seq.ToString();
                seq++;
                info.NativeHwnd = ch.ToInt64();
                info.ControlTypeId = controlTypeId;
                info.ShortType = shortType;
                info.Name = name;
                info.AutomationId = "";
                info.Value = val;
                info.IsPassword = isPwd;
                info.ToggleState = toggleState;
                info.Left = rc.Left;
                info.Top = rc.Top;
                info.Right = rc.Right;
                info.Bottom = rc.Bottom;
                info.Cx = (rc.Left + rc.Right) / 2;
                info.Cy = (rc.Top + rc.Bottom) / 2;
                info.IsInteractive = isInter;
                info.CanInvoke = canInv;
                info.CanValue = canVal;
                info.CanToggle = canTog;
                info.CanSelect = canSel;

                List<string> p = new List<string>(3);
                if (canInv) p.Add("inv");
                if (canVal) p.Add("val");
                if (canTog) p.Add("tog");
                if (canSel) p.Add("sel");
                info.PatternsTag = p.Count > 0 ? string.Join(",", p.ToArray()) : "";
                info.Signature = info.ShortType + "|" + info.Name + "|" + info.Value + "|" + info.ToggleState + "|" + info.Cx + "," + info.Cy;

                if (isInter) inter++;
                list.Add(info);
                return true;
            }, IntPtr.Zero);

            if (hasModernChild)
            {
                interactiveCount = 0;
                list.Clear();
                return list;
            }
            interactiveCount = inter;
            return list;
        }

        private static string TrimClean(string s, int maxLen)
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
    }
}
