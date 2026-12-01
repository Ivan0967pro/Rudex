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
        public const uint MK_LBUTTON = 0x0001;
        public const uint MK_RBUTTON = 0x0002;
        public const uint MK_MBUTTON = 0x0010;
        public const uint CWP_SKIPINVISIBLE = 0x0001;
        public const uint CWP_SKIPDISABLED = 0x0002;
        public const uint CWP_SKIPTRANSPARENT = 0x0004;
        public const uint BM_GETCHECK = 0x00F0;
        public const uint BM_CLICK = 0x00F5;
        public const int GWL_STYLE = -16;
        public const int BS_TYPEMASK = 0x0F;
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

        public static int GetWindowStyle(IntPtr hWnd)
        {
            if (IntPtr.Size == 8) return (int)GetWindowLongPtr64(hWnd, GWL_STYLE).ToInt64();
            return GetWindowLong32(hWnd, GWL_STYLE);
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

        [DllImport("user32.dll")]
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

        [DllImport("user32.dll")]
        public static extern bool PostMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);

        [DllImport("user32.dll")]
        public static extern bool ScreenToClient(IntPtr hWnd, ref POINT lpPoint);

        [DllImport("user32.dll")]
        public static extern IntPtr ChildWindowFromPointEx(IntPtr hwndParent, POINT pt, uint uFlags);

        public static IntPtr MakeLParam(int loWord, int hiWord)
        {
            int val = (hiWord << 16) | (loWord & 0xFFFF);
            return new IntPtr(val);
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
                IntPtr child = ChildWindowFromPointEx(cur, cPt, CWP_SKIPINVISIBLE | CWP_SKIPTRANSPARENT);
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
                        if (pMem == IntPtr.Zero) return false;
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
                        return SetClipboardData(CF_HDROP, hMem) != IntPtr.Zero;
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
                // DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = -4
                if (!SetProcessDpiAwarenessContext(new IntPtr(-4)))
                {
                    SetProcessDPIAware();
                }
            }
            catch
            {
                try { SetProcessDPIAware(); } catch { }
            }
        }

        private static volatile bool _cursorStartedInCorner;

        public static void ResetFailSafeBaseline()
        {
            POINT pt;
            _cursorStartedInCorner = GetCursorPos(out pt) && pt.X <= 2 && pt.Y <= 2;
        }

        public static string CheckFailSafe(bool checkEscape)
        {
            POINT pt;
            if (GetCursorPos(out pt))
            {
                if (_cursorStartedInCorner)
                {
                    if (pt.X > 12 || pt.Y > 12) _cursorStartedInCorner = false;
                }
                else if (pt.X <= 2 && pt.Y <= 2)
                {
                    return "Cursor moved to emergency top-left corner (0,0)";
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

                StringBuilder sbCls = new StringBuilder(128);
                GetClassName(hWnd, sbCls, sbCls.Capacity);
                string cls = sbCls.ToString();
                if (cls == "Progman" || cls == "Windows.UI.Core.CoreWindow" && title == "Windows Input Experience")
                    return true;

                RECT r = GetAccurateWindowRect(hWnd);
                if (r.Right - r.Left < 40 || r.Bottom - r.Top < 30) return true;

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
                wi.IsMinimized = IsIconic(hWnd);
                wi.IsMaximized = IsZoomed(hWnd);
                result.Add(wi);
                return true;
            }, IntPtr.Zero);

            return result;
        }

        public static WindowInfo FindWindow(long hwnd, string query)
        {
            List<WindowInfo> wins = ListWindows();
            if (hwnd != 0)
            {
                for (int i = 0; i < wins.Count; i++)
                {
                    if (wins[i].Hwnd == hwnd) return wins[i];
                }
                if (IsWindow(new IntPtr(hwnd)))
                {
                    RECT r = GetAccurateWindowRect(new IntPtr(hwnd));
                    StringBuilder sb = new StringBuilder(256);
                    GetWindowText(new IntPtr(hwnd), sb, 256);
                    WindowInfo wi = new WindowInfo();
                    wi.Hwnd = hwnd;
                    wi.Title = sb.ToString();
                    wi.Left = r.Left; wi.Top = r.Top; wi.Right = r.Right; wi.Bottom = r.Bottom;
                    wi.IsForeground = (GetForegroundWindow().ToInt64() == hwnd);
                    return wi;
                }
                return null;
            }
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
                else if (q == "хром" || q == "гугл" || q == "браузер" || q == "chrome")
                {
                    AddUnique(res, "chrome"); AddUnique(res, "google chrome"); AddUnique(res, "msedge"); AddUnique(res, "browser"); AddUnique(res, "firefox");
                }
                else if (q == "ютуб" || q == "youtube")
                {
                    AddUnique(res, "youtube"); AddUnique(res, "chrome"); AddUnique(res, "msedge");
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
            bool wantsAntigravity = trimmed.IndexOf("antigravity", StringComparison.OrdinalIgnoreCase) >= 0;

            // Pass 0 & 1: ALWAYS prefer non-Antigravity windows first (Antigravity auto-titles chats e.g. "YouTube..." / "Wordle...")!
            for (int agyPass = 0; agyPass < 2; agyPass++)
            {
                bool allowAgy = (agyPass == 1) || wantsAntigravity;
                for (int c = 0; c < cands.Count; c++)
                {
                    string q = cands[c];
                    for (int i = 0; i < wins.Count; i++)
                    {
                        string t = (wins[i].Title ?? "").ToLowerInvariant().Replace('ё', 'е');
                        string p = (wins[i].ProcessName ?? "").ToLowerInvariant();
                        if (!allowAgy && p.Contains("antigravity")) continue;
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
                        if (!allowAgy && p.Contains("antigravity")) continue;
                        if (t.Contains(q) || p.Contains(q))
                        {
                            if (p == "mspaint" && t == "popuphost") continue;
                            return wins[i];
                        }
                    }
                }
                if (wantsAntigravity) break;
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
                SetWindowPos(hwnd, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_SHOWWINDOW);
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

        public static string GetClipboardText()
        {
            for (int attempt = 0; attempt < 5; attempt++)
            {
                if (OpenClipboard(IntPtr.Zero))
                {
                    try
                    {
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
                        if (pMem == IntPtr.Zero) return false;
                        try
                        {
                            Marshal.Copy(text.ToCharArray(), 0, pMem, text.Length);
                            Marshal.WriteInt16(pMem, text.Length * 2, 0);
                        }
                        finally
                        {
                            GlobalUnlock(hMem);
                        }
                        if (SetClipboardData(CF_UNICODETEXT, hMem) == IntPtr.Zero) return false;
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

        public static string GetControlText(IntPtr hWnd)
        {
            int len = (int)SendMessage(hWnd, WM_GETTEXTLENGTH, IntPtr.Zero, IntPtr.Zero).ToInt64();
            if (len > 0)
            {
                int cap = Math.Min(len + 1, 2048);
                StringBuilder sb = new StringBuilder(cap);
                SendMessage(hWnd, WM_GETTEXT, new IntPtr(cap), sb);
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

        public static List<ElementInfo> TryWin32FastObserve(WindowInfo win, int maxElements, out int interactiveCount)
        {
            interactiveCount = 0;
            List<ElementInfo> list = new List<ElementInfo>();
            if (win == null || win.Hwnd == 0) return list;

            int seq = 1;
            int inter = 0;
            EnumChildWindows(new IntPtr(win.Hwnd), delegate(IntPtr ch, IntPtr lParam)
            {
                if (list.Count >= maxElements) return false;
                if (!IsWindowVisible(ch) || !IsWindowEnabled(ch)) return true;

                StringBuilder clsSb = new StringBuilder(128);
                GetClassName(ch, clsSb, clsSb.Capacity);
                string cls = clsSb.ToString().ToUpperInvariant();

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
                        toggleState = (int)SendMessage(ch, BM_GETCHECK, IntPtr.Zero, IntPtr.Zero).ToInt64();
                    }
                    else if (style == 4 || style == 9)
                    {
                        shortType = "Radio";
                        controlTypeId = 50013;
                        canInv = true;
                        canSel = true;
                        toggleState = (int)SendMessage(ch, BM_GETCHECK, IntPtr.Zero, IntPtr.Zero).ToInt64();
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
                    val = TrimClean(GetControlText(ch), 64);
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
