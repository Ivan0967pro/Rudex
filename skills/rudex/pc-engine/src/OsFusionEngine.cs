using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

namespace WinPilot
{
    public class ExplorerWindowState
    {
        public long Hwnd;
        public string Title;
        public string FolderPath;
        public List<string> SelectedFiles = new List<string>();
    }

    public static class OsFusionEngine
    {
        public static readonly string LiveContextPath = Path.Combine(ScreenCapture.TempDir, "live_context.json");
        private static readonly object _telemetryLock = new object();
        private static string _lastTelemetrySig = "";
        private static DateTime _lastTelemetryWriteUtc = DateTime.MinValue;
        private static List<ExplorerWindowState> _cachedExplorer = new List<ExplorerWindowState>();
        private static DateTime _explorerCachedUtc = DateTime.MinValue;

        [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
        private static extern int SHParseDisplayName(
            string pszName,
            IntPtr pbc,
            out IntPtr ppidl,
            uint sfgaoIn,
            out uint psfgaoOut);

        [DllImport("shell32.dll")]
        private static extern int SHOpenFolderAndSelectItems(
            IntPtr pidlFolder,
            uint cidl,
            [MarshalAs(UnmanagedType.LPArray)] IntPtr[] apidl,
            uint dwFlags);

        [DllImport("shell32.dll")]
        private static extern void ILFree(IntPtr pidl);

        [DllImport("shell32.dll")]
        private static extern IntPtr ILFindLastID(IntPtr pidl);

        public static List<ExplorerWindowState> GetExplorerWindows(int maxAgeMs)
        {
            if (maxAgeMs > 0)
            {
                lock (_telemetryLock)
                {
                    if ((DateTime.UtcNow - _explorerCachedUtc).TotalMilliseconds <= maxAgeMs)
                    {
                        return _cachedExplorer;
                    }
                }
            }

            List<ExplorerWindowState> result = null;
            Thread worker = new Thread(delegate ()
            {
                result = EnumerateExplorerWindowsCore();
            });
            worker.IsBackground = true;
            worker.SetApartmentState(ApartmentState.STA);
            worker.Start();
            if (!worker.Join(600) || result == null)
            {
                lock (_telemetryLock)
                {
                    return _cachedExplorer != null ? _cachedExplorer : new List<ExplorerWindowState>();
                }
            }

            lock (_telemetryLock)
            {
                _cachedExplorer = result;
                _explorerCachedUtc = DateTime.UtcNow;
            }
            return result;
        }

        private static List<ExplorerWindowState> EnumerateExplorerWindowsCore()
        {
            List<ExplorerWindowState> list = new List<ExplorerWindowState>();
            object shellObj = null;
            object winsObj = null;
            try
            {
                Type shellType = Type.GetTypeFromProgID("Shell.Application");
                if (shellType == null) return list;
                shellObj = Activator.CreateInstance(shellType);
                winsObj = shellType.InvokeMember("Windows", BindingFlags.InvokeMethod, null, shellObj, null);
                if (winsObj == null) return list;

                int count = Convert.ToInt32(winsObj.GetType().InvokeMember("Count", BindingFlags.GetProperty, null, winsObj, null), CultureInfo.InvariantCulture);
                for (int i = 0; i < count && i < 24; i++)
                {
                    object item = null;
                    object doc = null;
                    object folder = null;
                    object self = null;
                    object selItems = null;
                    try
                    {
                        item = winsObj.GetType().InvokeMember("Item", BindingFlags.InvokeMethod, null, winsObj, new object[] { i });
                        if (item == null) continue;
                        Type itType = item.GetType();

                        long hwnd = 0;
                        try { hwnd = Convert.ToInt64(itType.InvokeMember("HWND", BindingFlags.GetProperty, null, item, null), CultureInfo.InvariantCulture); }
                        catch { }

                        doc = itType.InvokeMember("Document", BindingFlags.GetProperty, null, item, null);
                        if (doc == null) continue;
                        Type docType = doc.GetType();

                        folder = docType.InvokeMember("Folder", BindingFlags.GetProperty, null, doc, null);
                        if (folder == null) continue;
                        self = folder.GetType().InvokeMember("Self", BindingFlags.GetProperty, null, folder, null);
                        if (self == null) continue;

                        string folderPath = Convert.ToString(self.GetType().InvokeMember("Path", BindingFlags.GetProperty, null, self, null), CultureInfo.InvariantCulture) ?? "";
                        string folderTitle = Convert.ToString(self.GetType().InvokeMember("Name", BindingFlags.GetProperty, null, self, null), CultureInfo.InvariantCulture) ?? "";

                        ExplorerWindowState st = new ExplorerWindowState();
                        st.Hwnd = hwnd;
                        st.Title = folderTitle;
                        st.FolderPath = folderPath;

                        selItems = docType.InvokeMember("SelectedItems", BindingFlags.InvokeMethod, null, doc, null);
                        if (selItems != null)
                        {
                            int selCount = Convert.ToInt32(selItems.GetType().InvokeMember("Count", BindingFlags.GetProperty, null, selItems, null), CultureInfo.InvariantCulture);
                            for (int s = 0; s < selCount && s < 32; s++)
                            {
                                object fi = null;
                                try
                                {
                                    fi = selItems.GetType().InvokeMember("Item", BindingFlags.InvokeMethod, null, selItems, new object[] { s });
                                    if (fi == null) continue;
                                    string fp = Convert.ToString(fi.GetType().InvokeMember("Path", BindingFlags.GetProperty, null, fi, null), CultureInfo.InvariantCulture);
                                    if (!string.IsNullOrEmpty(fp)) st.SelectedFiles.Add(fp);
                                }
                                finally
                                {
                                    if (fi != null && Marshal.IsComObject(fi)) { try { Marshal.FinalReleaseComObject(fi); } catch { } }
                                }
                            }
                        }
                        list.Add(st);
                    }
                    catch { }
                    finally
                    {
                        if (selItems != null && Marshal.IsComObject(selItems)) { try { Marshal.FinalReleaseComObject(selItems); } catch { } }
                        if (self != null && Marshal.IsComObject(self)) { try { Marshal.FinalReleaseComObject(self); } catch { } }
                        if (folder != null && Marshal.IsComObject(folder)) { try { Marshal.FinalReleaseComObject(folder); } catch { } }
                        if (doc != null && Marshal.IsComObject(doc)) { try { Marshal.FinalReleaseComObject(doc); } catch { } }
                        if (item != null && Marshal.IsComObject(item)) { try { Marshal.FinalReleaseComObject(item); } catch { } }
                    }
                }
            }
            catch { }
            finally
            {
                if (winsObj != null && Marshal.IsComObject(winsObj)) { try { Marshal.FinalReleaseComObject(winsObj); } catch { } }
                if (shellObj != null && Marshal.IsComObject(shellObj)) { try { Marshal.FinalReleaseComObject(shellObj); } catch { } }
            }
            return list;
        }

        public static bool NavigateExplorer(string rawPath, bool reuseExisting, out long usedHwnd)
        {
            return NavigateExplorer(rawPath, reuseExisting, true, out usedHwnd);
        }

        public static bool NavigateExplorer(string rawPath, bool reuseExisting, bool background, out long usedHwnd)
        {
            usedHwnd = 0;
            string folder = ExpandSpecialPath(rawPath);
            if (string.IsNullOrEmpty(folder)) throw new ArgumentException("Missing folder path");

            if (reuseExisting)
            {
                object shellObj = null;
                object winsObj = null;
                try
                {
                    Type shellType = Type.GetTypeFromProgID("Shell.Application");
                    if (shellType != null)
                    {
                        shellObj = Activator.CreateInstance(shellType);
                        winsObj = shellType.InvokeMember("Windows", BindingFlags.InvokeMethod, null, shellObj, null);
                        if (winsObj != null)
                        {
                            int count = Convert.ToInt32(winsObj.GetType().InvokeMember("Count", BindingFlags.GetProperty, null, winsObj, null), CultureInfo.InvariantCulture);
                            if (count > 0)
                            {
                                object first = null;
                                try
                                {
                                    first = winsObj.GetType().InvokeMember("Item", BindingFlags.InvokeMethod, null, winsObj, new object[] { 0 });
                                    if (first != null)
                                    {
                                        usedHwnd = Convert.ToInt64(first.GetType().InvokeMember("HWND", BindingFlags.GetProperty, null, first, null), CultureInfo.InvariantCulture);
                                        first.GetType().InvokeMember("Navigate", BindingFlags.InvokeMethod, null, first, new object[] { folder });
                                        if (!background && usedHwnd != 0) NativeWin32.FocusWindow(new IntPtr(usedHwnd));
                                        return true;
                                    }
                                }
                                finally
                                {
                                    if (first != null && Marshal.IsComObject(first)) { try { Marshal.FinalReleaseComObject(first); } catch { } }
                                }
                            }
                        }
                    }
                }
                catch { }
                finally
                {
                    if (winsObj != null && Marshal.IsComObject(winsObj)) { try { Marshal.FinalReleaseComObject(winsObj); } catch { } }
                    if (shellObj != null && Marshal.IsComObject(shellObj)) { try { Marshal.FinalReleaseComObject(shellObj); } catch { } }
                }
            }

            IntPtr prevFg = background ? NativeWin32.GetForegroundWindow() : IntPtr.Zero;
            ProcessStartInfo psi = new ProcessStartInfo("explorer.exe", "\"" + folder + "\"");
            psi.UseShellExecute = true;
            Process p = Process.Start(psi);
            if (p != null) { try { p.Dispose(); } catch { } }
            if (background && prevFg != IntPtr.Zero && NativeWin32.IsWindow(prevFg))
            {
                Thread.Sleep(120);
                IntPtr curFg = NativeWin32.GetForegroundWindow();
                if (curFg != IntPtr.Zero && curFg != prevFg)
                {
                    NativeWin32.TuckWindowBehindUser(curFg, prevFg, false);
                }
            }
            return true;
        }

        public static bool RevealAndSelectFile(string filePath)
        {
            string full = ExpandSpecialPath(filePath);
            if (string.IsNullOrEmpty(full)) return false;
            full = Path.GetFullPath(full);
            string parent = Path.GetDirectoryName(full);
            if (string.IsNullOrEmpty(parent)) return false;

            bool ok = false;
            Exception staErr = null;
            Thread sta = new Thread(delegate()
            {
                IntPtr pidlFolder = IntPtr.Zero;
                IntPtr pidlFile = IntPtr.Zero;
                try
                {
                    uint flags;
                    if (SHParseDisplayName(parent, IntPtr.Zero, out pidlFolder, 0, out flags) == 0 && pidlFolder != IntPtr.Zero)
                    {
                        if (SHParseDisplayName(full, IntPtr.Zero, out pidlFile, 0, out flags) == 0 && pidlFile != IntPtr.Zero)
                        {
                            IntPtr childId = ILFindLastID(pidlFile);
                            int hr = SHOpenFolderAndSelectItems(pidlFolder, 1, new IntPtr[] { childId }, 0);
                            ok = (hr == 0);
                        }
                    }
                }
                catch (Exception ex) { staErr = ex; }
                finally
                {
                    if (pidlFile != IntPtr.Zero) ILFree(pidlFile);
                    if (pidlFolder != IntPtr.Zero) ILFree(pidlFolder);
                }
            });
            sta.SetApartmentState(ApartmentState.STA);
            sta.IsBackground = true;
            sta.Start();
            sta.Join(2000);

            if (!ok && staErr == null)
            {
                ProcessStartInfo psi = new ProcessStartInfo("explorer.exe", "/select,\"" + full + "\"");
                psi.UseShellExecute = true;
                Process started = Process.Start(psi);
                if (started != null) { try { started.Dispose(); } catch { } }
                return true;
            }
            return ok;
        }

        public static string ExpandSpecialPath(string raw)
        {
            if (string.IsNullOrEmpty(raw)) return "";
            string s = raw.Trim();
            string low = s.ToLowerInvariant();
            if (low == "desktop" || low == "рабочий стол")
                return Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
            if (low == "downloads" || low == "загрузки")
                return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Downloads");
            if (low == "docs" || low == "documents" || low == "документы")
                return Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments);
            if (low == "pictures" || low == "изображения")
                return Environment.GetFolderPath(Environment.SpecialFolder.MyPictures);
            if (s.StartsWith("~\\", StringComparison.Ordinal) || s.StartsWith("~/", StringComparison.Ordinal))
                return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), s.Substring(2));
            return Environment.ExpandEnvironmentVariables(s);
        }

        private static readonly System.Text.RegularExpressions.Regex[] BlockedShellRegexes = new System.Text.RegularExpressions.Regex[]
        {
            new System.Text.RegularExpressions.Regex(@"\bformat-volume\b", System.Text.RegularExpressions.RegexOptions.IgnoreCase),
            new System.Text.RegularExpressions.Regex(@"\bclear-disk\b", System.Text.RegularExpressions.RegexOptions.IgnoreCase),
            new System.Text.RegularExpressions.Regex(@"\bdiskpart\b", System.Text.RegularExpressions.RegexOptions.IgnoreCase),
            new System.Text.RegularExpressions.Regex(@"\bcipher\s+/w\b", System.Text.RegularExpressions.RegexOptions.IgnoreCase),
            new System.Text.RegularExpressions.Regex(@"\bbcdedit\b", System.Text.RegularExpressions.RegexOptions.IgnoreCase),
            new System.Text.RegularExpressions.Regex(@"\bvssadmin\s+delete\b", System.Text.RegularExpressions.RegexOptions.IgnoreCase),
            new System.Text.RegularExpressions.Regex(@"\bwbadmin\s+delete\b", System.Text.RegularExpressions.RegexOptions.IgnoreCase),
            new System.Text.RegularExpressions.Regex(@"\breg(?:\.exe)?\s+delete\s+hklm\b", System.Text.RegularExpressions.RegexOptions.IgnoreCase),
            new System.Text.RegularExpressions.Regex(@"\brm\s+-[a-z]*r[a-z]*f[a-z]*\s+/(?:\s|$)", System.Text.RegularExpressions.RegexOptions.IgnoreCase),
            new System.Text.RegularExpressions.Regex(@"\b(?:rd|rmdir)\s+(?:/[sq]\s+)+[""']?c:\\windows\b", System.Text.RegularExpressions.RegexOptions.IgnoreCase),
            new System.Text.RegularExpressions.Regex(@"\bremove-item\b.*\bc:\\windows\b.*-rec", System.Text.RegularExpressions.RegexOptions.IgnoreCase),
        };

        public static void ValidateShellCommandSafety(string command)
        {
            if (string.IsNullOrEmpty(command)) return;
            string normCmd = System.Text.RegularExpressions.Regex.Replace(command, @"\s+", " ").Trim();
            string lowCmd = normCmd.ToLowerInvariant();
            for (int i = 0; i < BlockedShellRegexes.Length; i++)
            {
                if (BlockedShellRegexes[i].IsMatch(normCmd))
                    throw new InvalidOperationException("Command blocked by Rudex PC safety guardrail.");
            }
            if (lowCmd.Contains("antigravity") && (lowCmd.Contains("stop-process") || lowCmd.Contains("taskkill") || lowCmd.Contains("kill ")))
            {
                throw new InvalidOperationException("Never terminate Antigravity from an active turn.");
            }
        }

        public static Dictionary<string, object> ExecuteHostShell(string command, string shell, string cwd, int timeoutMs)
        {
            if (string.IsNullOrEmpty(command))
                throw new ArgumentException("Missing command for desktop_shell");

            ValidateShellCommandSafety(command);

            if (timeoutMs <= 0) timeoutMs = 15000;
            if (timeoutMs > 175000) timeoutMs = 175000;

            string sh = (shell ?? "powershell").ToLowerInvariant();
            ProcessStartInfo psi = new ProcessStartInfo();
            if (sh == "cmd")
            {
                psi.FileName = "cmd.exe";
                psi.Arguments = "/d /s /c \"" + command + "\"";
            }
            else
            {
                string wrapped = "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; $OutputEncoding = [System.Text.Encoding]::UTF8; " + command;
                byte[] utf16 = Encoding.Unicode.GetBytes(wrapped);
                string b64 = Convert.ToBase64String(utf16);
                psi.FileName = "powershell.exe";
                psi.Arguments = "-NoProfile -NonInteractive -ExecutionPolicy Bypass -EncodedCommand " + b64;
            }

            if (!string.IsNullOrEmpty(cwd))
            {
                string expandedCwd = ExpandSpecialPath(cwd);
                if (Directory.Exists(expandedCwd)) psi.WorkingDirectory = expandedCwd;
            }

            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            psi.RedirectStandardOutput = true;
            psi.RedirectStandardError = true;
            psi.StandardOutputEncoding = Encoding.UTF8;
            psi.StandardErrorEncoding = Encoding.UTF8;

            Stopwatch sw = Stopwatch.StartNew();
            StringBuilder stdoutSb = new StringBuilder();
            StringBuilder stderrSb = new StringBuilder();

            using (Process proc = new Process())
            {
                proc.StartInfo = psi;
                proc.OutputDataReceived += delegate(object sender, DataReceivedEventArgs e)
                {
                    if (e.Data == null) return;
                    lock (stdoutSb)
                    {
                        if (stdoutSb.Length < 16384)
                        {
                            if (stdoutSb.Length > 0) stdoutSb.Append('\n');
                            stdoutSb.Append(e.Data);
                        }
                    }
                };
                proc.ErrorDataReceived += delegate(object sender, DataReceivedEventArgs e)
                {
                    if (e.Data == null) return;
                    lock (stderrSb)
                    {
                        if (stderrSb.Length < 8192)
                        {
                            if (stderrSb.Length > 0) stderrSb.Append('\n');
                            stderrSb.Append(e.Data);
                        }
                    }
                };

                proc.Start();
                proc.BeginOutputReadLine();
                proc.BeginErrorReadLine();

                bool exited = proc.WaitForExit(timeoutMs);
                if (!exited)
                {
                    try { proc.Kill(); } catch { }
                }
                else
                {
                    proc.WaitForExit(200);
                }
                sw.Stop();

                string outStr;
                string errStr;
                lock (stdoutSb) { outStr = stdoutSb.ToString(); }
                lock (stderrSb) { errStr = stderrSb.ToString(); }

                Dictionary<string, object> res = new Dictionary<string, object>();
                res["exit_code"] = exited ? proc.ExitCode : -1;
                res["timed_out"] = !exited;
                res["stdout"] = outStr;
                res["stderr"] = errStr;
                res["shell_ms"] = sw.ElapsedMilliseconds;
                return res;
            }
        }

        public static void SyncLiveTelemetry(List<WindowInfo> wins, WindowInfo fgWin, long lastExternalHwnd, Uia3Engine uia, ObserveResult extObs)
        {
            DateTime now = DateTime.UtcNow;
            bool checkExplorer = (now - _explorerCachedUtc).TotalMilliseconds > 1400.0 ||
                                 (fgWin != null && string.Equals(fgWin.ProcessName, "explorer", StringComparison.OrdinalIgnoreCase));
            List<ExplorerWindowState> exp = GetExplorerWindows(checkExplorer ? 0 : 2500);

            StringBuilder sigSb = new StringBuilder();
            sigSb.Append(fgWin != null ? fgWin.Hwnd : 0).Append('|');
            sigSb.Append(fgWin != null ? fgWin.Title : "").Append('|');
            sigSb.Append(lastExternalHwnd).Append('|');
            sigSb.Append(wins != null ? wins.Count : 0).Append('|');
            sigSb.Append(extObs != null ? extObs.InteractiveCount : -1).Append('|');
            for (int i = 0; i < exp.Count; i++)
            {
                sigSb.Append(exp[i].FolderPath).Append(':').Append(exp[i].SelectedFiles.Count).Append(';');
                if (exp[i].SelectedFiles.Count > 0) sigSb.Append(exp[i].SelectedFiles[0]);
            }
            string sig = sigSb.ToString();

            lock (_telemetryLock)
            {
                if (sig == _lastTelemetrySig && (now - _lastTelemetryWriteUtc).TotalSeconds < 5.0)
                    return;
                _lastTelemetrySig = sig;
                _lastTelemetryWriteUtc = now;
            }

            try
            {
                Dictionary<string, object> snap = BuildContextSnapshot(wins, fgWin, lastExternalHwnd, exp, uia, false, extObs);
                Directory.CreateDirectory(ScreenCapture.TempDir);
                string tmp = LiveContextPath + ".tmp";
                File.WriteAllText(tmp, JsonLite.Serialize(snap), new UTF8Encoding(false));
                if (File.Exists(LiveContextPath))
                {
                    try { File.Replace(tmp, LiveContextPath, null); return; } catch { }
                    try { File.Delete(LiveContextPath); } catch { }
                }
                File.Move(tmp, LiveContextPath);
            }
            catch { }
        }

        public static Dictionary<string, object> BuildContextSnapshot(
            List<WindowInfo> wins,
            WindowInfo fgWin,
            long lastExternalHwnd,
            List<ExplorerWindowState> exp,
            Uia3Engine uia,
            bool includeClipboardText)
        {
            return BuildContextSnapshot(wins, fgWin, lastExternalHwnd, exp, uia, includeClipboardText, null);
        }

        public static Dictionary<string, object> BuildContextSnapshot(
            List<WindowInfo> wins,
            WindowInfo fgWin,
            long lastExternalHwnd,
            List<ExplorerWindowState> exp,
            Uia3Engine uia,
            bool includeClipboardText,
            ObserveResult extObs)
        {
            Dictionary<string, object> root = new Dictionary<string, object>();
            root["updatedAtMs"] = (long)(DateTime.UtcNow - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalMilliseconds;

            if (fgWin != null)
            {
                Dictionary<string, object> fgMap = new Dictionary<string, object>();
                fgMap["hwnd"] = fgWin.Hwnd;
                fgMap["title"] = fgWin.Title;
                fgMap["process"] = fgWin.ProcessName;
                fgMap["rect"] = new int[] { fgWin.Left, fgWin.Top, fgWin.Right - fgWin.Left, fgWin.Bottom - fgWin.Top };
                root["foreground"] = fgMap;
            }

            if (lastExternalHwnd != 0 && wins != null)
            {
                for (int i = 0; i < wins.Count; i++)
                {
                    if (wins[i].Hwnd == lastExternalHwnd)
                    {
                        Dictionary<string, object> extMap = new Dictionary<string, object>();
                        extMap["hwnd"] = wins[i].Hwnd;
                        extMap["title"] = wins[i].Title;
                        extMap["process"] = wins[i].ProcessName;
                        extMap["rect"] = new int[] { wins[i].Left, wins[i].Top, wins[i].Right - wins[i].Left, wins[i].Bottom - wins[i].Top };
                        root["lastExternal"] = extMap;
                        break;
                    }
                }
            }

            List<object> expOut = new List<object>();
            List<string> allSelectedFiles = new List<string>();
            if (exp != null)
            {
                for (int i = 0; i < exp.Count; i++)
                {
                    ExplorerWindowState e = exp[i];
                    Dictionary<string, object> row = new Dictionary<string, object>();
                    row["hwnd"] = e.Hwnd;
                    row["path"] = e.FolderPath;
                    row["selected"] = e.SelectedFiles;
                    expOut.Add(row);
                    for (int j = 0; j < e.SelectedFiles.Count && allSelectedFiles.Count < 24; j++)
                        allSelectedFiles.Add(e.SelectedFiles[j]);
                }
            }
            root["explorer"] = expOut;
            root["selectedFiles"] = allSelectedFiles;

            List<string> clipFiles = NativeWin32.GetClipboardFiles();
            root["clipboardFiles"] = clipFiles;

            if (includeClipboardText)
            {
                string clipTxt = NativeWin32.GetClipboardText() ?? "";
                if (clipTxt.Length > 400) clipTxt = clipTxt.Substring(0, 400) + "...";
                root["clipboardText"] = clipTxt;

                if (uia != null)
                {
                    long selHwnd = lastExternalHwnd != 0 ? lastExternalHwnd : (fgWin != null ? fgWin.Hwnd : 0);
                    string selTxt = uia.ReadFocusedSelectionText(selHwnd);
                    if (!string.IsNullOrEmpty(selTxt))
                    {
                        if (selTxt.Length > 600) selTxt = selTxt.Substring(0, 600) + "...";
                        root["selectedText"] = selTxt;
                    }
                }
            }

            if (extObs != null && extObs.Elements != null && extObs.Elements.Count > 0)
            {
                string extProc = (extObs.ProcessName ?? "").ToLowerInvariant();
                bool isBrowser = extProc.Contains("chrome") || extProc.Contains("msedge") ||
                                 extProc.Contains("brave") || extProc.Contains("opera") ||
                                 extProc.Contains("vivaldi") || extProc.Contains("firefox");
                int chromeHeaderBottom = extObs.WinTop + 114;

                StringBuilder ctrlSb = new StringBuilder();
                int added = 0;
                for (int pass = 0; pass < (isBrowser ? 2 : 1) && added < 18; pass++)
                {
                    for (int i = 0; i < extObs.Elements.Count && added < 18; i++)
                    {
                        ElementInfo el = extObs.Elements[i];
                        if (el == null || !el.IsInteractive) continue;
                        if (el.ShortType == "Doc") continue;
                        if (isBrowser)
                        {
                            bool isToolbarNoise = (el.Cy < chromeHeaderBottom) && el.ShortType != "Edit" && el.ShortType != "Tab";
                            if (pass == 0 && isToolbarNoise) continue;
                            if (pass == 1 && !isToolbarNoise) continue;
                        }
                        string label = !string.IsNullOrEmpty(el.Name) ? el.Name : el.Value;
                        if (string.IsNullOrEmpty(label)) continue;
                        if (label.Length > 28) label = label.Substring(0, 28);
                        if (ctrlSb.Length > 0) ctrlSb.Append(" | ");
                        ctrlSb.AppendFormat(CultureInfo.InvariantCulture, "[{0}:{1} \"{2}\"@{3},{4}]",
                            el.Id, el.ShortType ?? "UI", label.Replace('"', '\''), el.Cx, el.Cy);
                        added++;
                    }
                }
                if (ctrlSb.Length > 0)
                {
                    root["externalControlsHwnd"] = extObs.Hwnd;
                    root["externalControls"] = ctrlSb.ToString();
                }
            }

            List<object> topWins = new List<object>();
            if (wins != null)
            {
                for (int i = 0; i < wins.Count && topWins.Count < 10; i++)
                {
                    WindowInfo w = wins[i];
                    Dictionary<string, object> wr = new Dictionary<string, object>();
                    wr["hwnd"] = w.Hwnd;
                    wr["title"] = w.Title;
                    wr["process"] = w.ProcessName;
                    wr["fg"] = w.IsForeground;
                    wr["min"] = w.IsMinimized;
                    wr["rect"] = new int[] { w.Left, w.Top, w.Right - w.Left, w.Bottom - w.Top };
                    topWins.Add(wr);
                }
            }
            root["windows"] = topWins;
            return root;
        }
    }
}
