using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

namespace WinPilot
{
    public static class ShellSessionManager
    {
        private class ManagedSession
        {
            public string Id;
            public string Shell;
            public Process Proc;
            public readonly object SyncLock = new object();
            public readonly object BufLock = new object();
            public readonly StringBuilder OutBuf = new StringBuilder();
            public readonly StringBuilder ErrBuf = new StringBuilder();
            public int ReadPosOut;
            public int ReadPosErr;
            public long DroppedOutChars;
            public long DroppedErrChars;
            public long LastByteUtcTicks;
            public long FirstByteMs = -1;
            public Stopwatch SpawnClock;
            public readonly DateTime CreatedUtc = DateTime.UtcNow;
            public DateTime ExitedUtc = DateTime.MinValue;
            public bool IsPersistentPwsh;
            public bool OutEof;
            public bool ErrEof;
            public StreamWriter Utf8Stdin;
        }

        private const int MaxSessions = 16;
        private static readonly object _poolLock = new object();
        private static readonly object _jobLock = new object();
        private static IntPtr _killOnCloseJob = IntPtr.Zero;
        private static bool _jobInitAttempted;
        private static readonly Dictionary<string, ManagedSession> _sessions = new Dictionary<string, ManagedSession>(StringComparer.OrdinalIgnoreCase);
        private static long _seqCounter;

        [System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Sequential)]
        private struct IO_COUNTERS
        {
            public ulong ReadOperationCount;
            public ulong WriteOperationCount;
            public ulong OtherOperationCount;
            public ulong ReadTransferCount;
            public ulong WriteTransferCount;
            public ulong OtherTransferCount;
        }

        [System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Sequential)]
        private struct JOBOBJECT_BASIC_LIMIT_INFORMATION
        {
            public long PerProcessUserTimeLimit;
            public long PerJobUserTimeLimit;
            public uint LimitFlags;
            public UIntPtr MinimumWorkingSetSize;
            public UIntPtr MaximumWorkingSetSize;
            public uint ActiveProcessLimit;
            public UIntPtr Affinity;
            public uint PriorityClass;
            public uint SchedulingClass;
        }

        [System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Sequential)]
        private struct JOBOBJECT_EXTENDED_LIMIT_INFORMATION
        {
            public JOBOBJECT_BASIC_LIMIT_INFORMATION BasicLimitInformation;
            public IO_COUNTERS IoInfo;
            public UIntPtr ProcessMemoryLimit;
            public UIntPtr JobMemoryLimit;
            public UIntPtr PeakProcessMemoryUsed;
            public UIntPtr PeakJobMemoryUsed;
        }

        [System.Runtime.InteropServices.DllImport("kernel32.dll", CharSet = System.Runtime.InteropServices.CharSet.Unicode, SetLastError = true)]
        private static extern IntPtr CreateJobObject(IntPtr lpJobAttributes, string lpName);

        [System.Runtime.InteropServices.DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool SetInformationJobObject(IntPtr hJob, int infoType, ref JOBOBJECT_EXTENDED_LIMIT_INFORMATION lpJobObjectInfo, uint cbJobObjectInfoLength);

        [System.Runtime.InteropServices.DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool AssignProcessToJobObject(IntPtr hJob, IntPtr hProcess);

        [System.Runtime.InteropServices.DllImport("kernel32.dll")]
        private static extern bool CloseHandle(IntPtr hObject);

        internal static void AssignToKillOnCloseJob(Process proc)
        {
            if (proc == null) return;
            try
            {
                IntPtr job = _killOnCloseJob;
                if (job == IntPtr.Zero && !_jobInitAttempted)
                {
                    lock (_jobLock)
                    {
                        if (!_jobInitAttempted)
                        {
                            _jobInitAttempted = true;
                            IntPtr h = CreateJobObject(IntPtr.Zero, null);
                            if (h != IntPtr.Zero)
                            {
                                JOBOBJECT_EXTENDED_LIMIT_INFORMATION info = new JOBOBJECT_EXTENDED_LIMIT_INFORMATION();
                                // JOB_OBJECT_LIMIT_BREAKAWAY_OK (0x0800) | JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE (0x2000)
                                info.BasicLimitInformation.LimitFlags = 0x2800u;
                                uint len = (uint)System.Runtime.InteropServices.Marshal.SizeOf(typeof(JOBOBJECT_EXTENDED_LIMIT_INFORMATION));
                                if (SetInformationJobObject(h, 9, ref info, len))
                                {
                                    _killOnCloseJob = h;
                                }
                                else
                                {
                                    CloseHandle(h);
                                }
                            }
                        }
                        job = _killOnCloseJob;
                    }
                }
                if (job != IntPtr.Zero)
                {
                    AssignProcessToJobObject(job, proc.Handle);
                }
            }
            catch { }
        }

        private static bool HasSessionExited(ManagedSession s, DateTime now)
        {
            if (s == null || s.Proc == null) return true;
            if (!SafeHasExited(s.Proc)) return false;
            if (s.ExitedUtc == DateTime.MinValue) s.ExitedUtc = now;
            return true;
        }

        private static string GenerateCryptoNonceHex(int numBytes)
        {
            byte[] buf = new byte[numBytes];
            using (RNGCryptoServiceProvider rng = new RNGCryptoServiceProvider())
            {
                rng.GetBytes(buf);
            }
            StringBuilder sb = new StringBuilder(numBytes * 2);
            for (int i = 0; i < buf.Length; i++)
                sb.Append(buf[i].ToString("x2", CultureInfo.InvariantCulture));
            return sb.ToString();
        }

        [System.Runtime.InteropServices.DllImport("kernel32.dll")]
        private static extern uint GetOEMCP();

        internal static Encoding GetCmdOemEncoding()
        {
            try
            {
                int cp = (int)GetOEMCP();
                if (cp > 0) return Encoding.GetEncoding(cp);
            }
            catch { }
            try
            {
                int cp = CultureInfo.CurrentCulture.TextInfo.OEMCodePage;
                if (cp > 0) return Encoding.GetEncoding(cp);
            }
            catch { }
            return Encoding.UTF8;
        }

        internal static string ResolveSystemExe(string relativeUnderSystem32, string fallbackName)
        {
            try
            {
                string sysDir = Environment.SystemDirectory;
                if (!string.IsNullOrEmpty(sysDir))
                {
                    string candidate = Path.Combine(sysDir, relativeUnderSystem32);
                    if (File.Exists(candidate)) return candidate;
                }
            }
            catch { }
            return fallbackName;
        }

        private static void DisposeSessionHandles(ManagedSession s)
        {
            if (s == null) return;
            if (s.Utf8Stdin != null)
            {
                try { s.Utf8Stdin.Dispose(); } catch { }
                s.Utf8Stdin = null;
            }
            if (s.Proc != null)
            {
                try { s.Proc.Dispose(); } catch { }
            }
        }

        private static void PruneExitedSessionsLocked(bool aggressive)
        {
            if (_sessions.Count == 0) return;
            List<string> staleKeys = new List<string>();
            DateTime now = DateTime.UtcNow;
            foreach (KeyValuePair<string, ManagedSession> kv in _sessions)
            {
                ManagedSession s = kv.Value;
                if (HasSessionExited(s, now))
                {
                    if (aggressive || s == null || (now - s.ExitedUtc).TotalSeconds > 30.0)
                        staleKeys.Add(kv.Key);
                }
            }
            for (int i = 0; i < staleKeys.Count; i++)
            {
                ManagedSession stale;
                if (_sessions.TryGetValue(staleKeys[i], out stale))
                    DisposeSessionHandles(stale);
                _sessions.Remove(staleKeys[i]);
            }
        }

        private static void EnsureSessionCapacityLocked(string incomingId)
        {
            if (_sessions.ContainsKey(incomingId)) return;
            PruneExitedSessionsLocked(false);
            if (_sessions.Count >= MaxSessions)
                PruneExitedSessionsLocked(true);
            if (_sessions.Count >= MaxSessions)
                throw new InvalidOperationException("Max concurrent shell sessions reached (" + MaxSessions + "); kill an existing session first.");
        }

        private static void WriteLineUtf8(ManagedSession s, string line)
        {
            if (s.Utf8Stdin != null)
            {
                s.Utf8Stdin.WriteLine(line ?? "");
                s.Utf8Stdin.Flush();
            }
            else
            {
                s.Proc.StandardInput.WriteLine(line ?? "");
                s.Proc.StandardInput.Flush();
            }
        }

        public static Dictionary<string, object> Execute(Dictionary<string, object> args)
        {
            lock (_poolLock) { PruneExitedSessionsLocked(false); }
            string action = JsonLite.GetStr(args, "action", "exec").Trim().ToLowerInvariant();
            if (action == "list" || action == "sessions")
            {
                return ListSessions();
            }
            if (action == "kill" || action == "terminate" || action == "close")
            {
                string killId = JsonLite.GetStr(args, "session", JsonLite.GetStr(args, "session_id", "default"));
                return KillSession(killId);
            }
            if (action == "read" || action == "output")
            {
                string readId = JsonLite.GetStr(args, "session", JsonLite.GetStr(args, "session_id", "default"));
                if (string.IsNullOrEmpty(readId)) readId = "default";
                int waitMs = JsonLite.GetInt(args, "timeout_ms", JsonLite.GetInt(args, "wait_ms", 120));
                string pat = JsonLite.GetStr(args, "early_return_pattern", null);
                return ReadSessionOutput(readId, waitMs, pat);
            }
            if (action == "interact" || action == "send")
            {
                string intId = JsonLite.GetStr(args, "session", JsonLite.GetStr(args, "session_id", "default"));
                string input = JsonLite.GetStr(args, "input", JsonLite.GetStr(args, "command", JsonLite.GetStr(args, "cmd", "")));
                OsFusionEngine.ValidateShellCommandSafety(input);
                int timeoutMs = JsonLite.GetInt(args, "timeout_ms", 8000);
                string pat = JsonLite.GetStr(args, "early_return_pattern", null);
                int quietMs = JsonLite.GetInt(args, "quiet_ms", 180);
                return InteractWithSession(intId, input, timeoutMs, pat, quietMs);
            }

            string cmd = JsonLite.GetStr(args, "command", JsonLite.GetStr(args, "cmd", ""));
            OsFusionEngine.ValidateShellCommandSafety(cmd);

            string shell = JsonLite.GetStr(args, "shell", "powershell").Trim().ToLowerInvariant();
            string cwd = JsonLite.GetStr(args, "cwd", null);
            int maxMs = JsonLite.GetInt(args, "timeout_ms", 15000);
            if (maxMs <= 0) maxMs = 15000;
            if (maxMs > 175000) maxMs = 175000;

            string earlyPattern = JsonLite.GetStr(args, "early_return_pattern", null);
            bool background = (action == "start") || JsonLite.GetBool(args, "background", false) || !string.IsNullOrEmpty(earlyPattern);
            string sessionName = JsonLite.GetStr(args, "session", JsonLite.GetStr(args, "session_id", ""));

            if (background)
            {
                int quietExitMs = JsonLite.GetInt(args, "quiet_ms", 0);
                return StartInteractiveOrBackgroundProcess(cmd, shell, cwd, sessionName, maxMs, earlyPattern, quietExitMs);
            }

            bool reuse = JsonLite.GetBool(args, "reuse_session", shell != "cmd");
            if (reuse && shell != "cmd")
            {
                string targetSession = string.IsNullOrEmpty(sessionName) ? "default" : sessionName;
                Dictionary<string, object> fastRes = ExecuteInPersistentPowerShell(targetSession, cmd, cwd, maxMs);
                if (fastRes != null) return fastRes;
            }

            return OsFusionEngine.ExecuteHostShell(cmd, shell, cwd, maxMs);
        }

        private static bool SafeHasExited(Process p)
        {
            if (p == null) return true;
            try { return p.HasExited; }
            catch { return true; }
        }

        private static bool TryScanDonePrefix(ManagedSession sess, long startTotalOut, string donePrefix, ref long scannedTotalOut, out int foundExitCode, out string rawOut)
        {
            foundExitCode = 0;
            rawOut = "";
            int relOut = (int)Math.Max(0L, Math.Min((long)sess.OutBuf.Length, startTotalOut - sess.DroppedOutChars));
            if (sess.DroppedOutChars + sess.OutBuf.Length > scannedTotalOut && sess.OutBuf.Length > relOut)
            {
                int overlap = donePrefix.Length + 24;
                int scanStart = (int)Math.Max((long)relOut, Math.Min((long)sess.OutBuf.Length, scannedTotalOut - sess.DroppedOutChars - overlap));
                string tail = sess.OutBuf.ToString(scanStart, sess.OutBuf.Length - scanStart);
                int tailIdx = tail.IndexOf(donePrefix, StringComparison.Ordinal);
                if (tailIdx >= 0)
                {
                    int endTail = tail.IndexOf("__", tailIdx + donePrefix.Length, StringComparison.Ordinal);
                    if (endTail > tailIdx)
                    {
                        string codeStr = tail.Substring(tailIdx + donePrefix.Length, endTail - (tailIdx + donePrefix.Length));
                        int parsedCode;
                        if (int.TryParse(codeStr, NumberStyles.Integer, CultureInfo.InvariantCulture, out parsedCode))
                            foundExitCode = parsedCode;
                        int absMarkerPos = scanStart + tailIdx;
                        rawOut = (absMarkerPos > relOut)
                            ? sess.OutBuf.ToString(relOut, absMarkerPos - relOut).TrimEnd('\r', '\n')
                            : "";
                        return true;
                    }
                }
                else
                {
                    scannedTotalOut = sess.DroppedOutChars + sess.OutBuf.Length;
                }
            }
            return false;
        }

        private static Dictionary<string, object> ExecuteInPersistentPowerShell(string sessionId, string command, string cwd, int timeoutMs)
        {
            Stopwatch totalSw = Stopwatch.StartNew();
            bool coldBoot = false;
            ManagedSession sess = GetOrCreatePersistentPowerShell(sessionId, out coldBoot);
            if (sess == null || SafeHasExited(sess.Proc)) return null;

            long seq = Interlocked.Increment(ref _seqCounter);
            string nonce = GenerateCryptoNonceHex(12);
            string donePrefix = "__RUDEX_DONE_" + nonce + "_" + seq.ToString(CultureInfo.InvariantCulture) + "_";

            StringBuilder wrapped = new StringBuilder();
            if (!string.IsNullOrEmpty(cwd))
            {
                string expCwd = OsFusionEngine.ExpandSpecialPath(cwd);
                if (!Directory.Exists(expCwd))
                    throw new DirectoryNotFoundException("Working directory not found: " + expCwd);
                wrapped.Append("Set-Location -LiteralPath '").Append(expCwd.Replace("'", "''")).Append("'; ");
            }
            wrapped.Append("$global:LASTEXITCODE = 0; $global:__rdx_inner_ok = $true; ");
            wrapped.Append(command);
            wrapped.Append("\n$global:__rdx_inner_ok = $?");

            string b64 = Convert.ToBase64String(Encoding.UTF8.GetBytes(wrapped.ToString()));
            // Put try/catch, $? cmdlet-error check (both inner script & outer Invoke-Expression), and crypto-nonce done sentinel
            // OUTSIDE Invoke-Expression so PowerShell parse errors and non-terminating cmdlet errors ALWAYS propagate exit_code cleanly.
            string oneLiner = "$global:LASTEXITCODE = 0; $global:__rdx_inner_ok = $true; $__rdx_ok = $true; try { Invoke-Expression ([System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('" + b64 + "'))); $__rdx_ok = $? } catch { [Console]::Error.WriteLine($_.Exception.Message); $__rdx_ok = $false; if ([int]$global:LASTEXITCODE -eq 0) { $global:LASTEXITCODE = 1 } }; $__rdx_code = [int]$global:LASTEXITCODE; if (((-not $__rdx_ok) -or (-not $global:__rdx_inner_ok)) -and $__rdx_code -eq 0) { $__rdx_code = 1 }; [Console]::Error.Flush(); [Console]::Out.WriteLine('" + donePrefix + "' + $__rdx_code + '__')";

            lock (sess.SyncLock)
            {
                long startTotalOut, startTotalErr;
                lock (sess.BufLock)
                {
                    startTotalOut = sess.DroppedOutChars + sess.OutBuf.Length;
                    startTotalErr = sess.DroppedErrChars + sess.ErrBuf.Length;
                }

                Stopwatch cmdSw = Stopwatch.StartNew();
                long firstByteAt = -1;
                try
                {
                    WriteLineUtf8(sess, oneLiner);
                }
                catch
                {
                    KillSession(sessionId);
                    return null;
                }

                int foundExitCode = 0;
                bool completed = false;
                bool procExited = false;
                string rawOut = "";
                long scannedTotalOut = startTotalOut;

                while (cmdSw.ElapsedMilliseconds < timeoutMs)
                {
                    bool exitedNow = SafeHasExited(sess.Proc);
                    lock (sess.BufLock)
                    {
                        int relOut = (int)Math.Max(0L, Math.Min((long)sess.OutBuf.Length, startTotalOut - sess.DroppedOutChars));
                        int relErr = (int)Math.Max(0L, Math.Min((long)sess.ErrBuf.Length, startTotalErr - sess.DroppedErrChars));
                        if (firstByteAt < 0 && (sess.OutBuf.Length > relOut || sess.ErrBuf.Length > relErr))
                        {
                            firstByteAt = cmdSw.ElapsedMilliseconds;
                        }
                        if (TryScanDonePrefix(sess, startTotalOut, donePrefix, ref scannedTotalOut, out foundExitCode, out rawOut))
                        {
                            completed = true;
                            break;
                        }
                        if (exitedNow)
                        {
                            procExited = true;
                            break;
                        }
                        int remMs = (int)(timeoutMs - cmdSw.ElapsedMilliseconds);
                        if (remMs <= 0) break;
                        Monitor.Wait(sess.BufLock, Math.Min(remMs, 50));
                    }
                }

                if (!completed && procExited)
                {
                    try { if (sess.Proc != null) sess.Proc.WaitForExit(150); } catch { }
                    Stopwatch eofSw = Stopwatch.StartNew();
                    lock (sess.BufLock)
                    {
                        while (!(sess.OutEof && sess.ErrEof) && eofSw.ElapsedMilliseconds < 250)
                        {
                            int waitLeft = (int)(250 - eofSw.ElapsedMilliseconds);
                            if (waitLeft <= 0) break;
                            Monitor.Wait(sess.BufLock, waitLeft);
                        }
                        if (TryScanDonePrefix(sess, startTotalOut, donePrefix, ref scannedTotalOut, out foundExitCode, out rawOut))
                        {
                            completed = true;
                        }
                    }
                }

                if (!completed)
                {
                    if (procExited) Thread.Sleep(20);
                    int exitedCode = -1;
                    if (procExited)
                    {
                        try { if (sess.Proc != null && sess.Proc.HasExited) exitedCode = sess.Proc.ExitCode; } catch { }
                    }
                    string partialOut, partialErr;
                    lock (sess.BufLock)
                    {
                        int relOut = (int)Math.Max(0L, Math.Min((long)sess.OutBuf.Length, startTotalOut - sess.DroppedOutChars));
                        int relErr = (int)Math.Max(0L, Math.Min((long)sess.ErrBuf.Length, startTotalErr - sess.DroppedErrChars));
                        partialOut = sess.OutBuf.Length > relOut ? sess.OutBuf.ToString(relOut, sess.OutBuf.Length - relOut) : "";
                        partialErr = sess.ErrBuf.Length > relErr ? sess.ErrBuf.ToString(relErr, sess.ErrBuf.Length - relErr) : "";
                    }
                    // Reset hung/exited persistent session so subsequent commands start clean
                    KillSession(sessionId);
                    Dictionary<string, object> toRes = new Dictionary<string, object>();
                    toRes["session_id"] = sessionId;
                    toRes["exit_code"] = exitedCode;
                    toRes["timed_out"] = !procExited;
                    toRes["exit_reason"] = procExited ? "process_exit" : "timeout";
                    toRes["stdout"] = TruncateSafe(partialOut, 16000);
                    toRes["stderr"] = TruncateSafe(partialErr, 8000);
                    toRes["shell_ms"] = totalSw.ElapsedMilliseconds;
                    return toRes;
                }

                // Wait briefly for any trailing async stderr pipe delivery (stderr was flushed before stdout sentinel)
                Thread.Sleep(foundExitCode != 0 ? 6 : 2);
                string errOut;
                lock (sess.BufLock)
                {
                    int relErr = (int)Math.Max(0L, Math.Min((long)sess.ErrBuf.Length, startTotalErr - sess.DroppedErrChars));
                    errOut = sess.ErrBuf.Length > relErr ? sess.ErrBuf.ToString(relErr, sess.ErrBuf.Length - relErr).TrimEnd('\r', '\n') : "";
                    sess.ReadPosOut = sess.OutBuf.Length;
                    sess.ReadPosErr = sess.ErrBuf.Length;
                    // Compact buffers if > 256 KB so long sessions never leak RAM
                    if (sess.OutBuf.Length > 262144) { sess.DroppedOutChars += sess.OutBuf.Length; sess.OutBuf.Clear(); sess.ReadPosOut = 0; }
                    if (sess.ErrBuf.Length > 131072) { sess.DroppedErrChars += sess.ErrBuf.Length; sess.ErrBuf.Clear(); sess.ReadPosErr = 0; }
                }

                if (procExited)
                {
                    KillSession(sessionId);
                }

                totalSw.Stop();
                Dictionary<string, object> res = new Dictionary<string, object>();
                res["session_id"] = sessionId;
                res["persistent"] = true;
                res["cold_start"] = coldBoot;
                res["exit_code"] = foundExitCode;
                res["timed_out"] = false;
                res["exit_reason"] = "command_done";
                res["first_byte_ms"] = firstByteAt >= 0 ? firstByteAt : cmdSw.ElapsedMilliseconds;
                res["stdout"] = TruncateSafe(rawOut, 16000);
                res["stderr"] = TruncateSafe(errOut, 8000);
                res["shell_ms"] = totalSw.ElapsedMilliseconds;
                return res;
            }
        }

        private static ManagedSession GetOrCreatePersistentPowerShell(string sessionId, out bool coldBoot)
        {
            coldBoot = false;
            lock (_poolLock)
            {
                ManagedSession existing;
                if (_sessions.TryGetValue(sessionId, out existing))
                {
                    if (existing != null && existing.IsPersistentPwsh && existing.Proc != null && !SafeHasExited(existing.Proc))
                    {
                        return existing;
                    }
                    DisposeSessionHandles(existing);
                    _sessions.Remove(sessionId);
                }

                EnsureSessionCapacityLocked(sessionId);

                try
                {
                    coldBoot = true;
                    ProcessStartInfo psi = new ProcessStartInfo();
                    psi.FileName = ResolveSystemExe("WindowsPowerShell\\v1.0\\powershell.exe", "powershell.exe");
                    psi.Arguments = "-NoLogo -NoProfile -ExecutionPolicy Bypass -Command -";
                    psi.UseShellExecute = false;
                    psi.CreateNoWindow = true;
                    psi.RedirectStandardInput = true;
                    psi.RedirectStandardOutput = true;
                    psi.RedirectStandardError = true;
                    psi.StandardOutputEncoding = Encoding.UTF8;
                    psi.StandardErrorEncoding = Encoding.UTF8;

                    ManagedSession s = new ManagedSession();
                    s.Id = sessionId;
                    s.Shell = "powershell";
                    s.IsPersistentPwsh = true;
                    s.SpawnClock = Stopwatch.StartNew();

                    Process p = new Process();
                    bool stored = false;
                    try
                    {
                        p.StartInfo = psi;
                        AttachStreamReaders(s, p);
                        p.Start();
                        AssignToKillOnCloseJob(p);
                        p.BeginOutputReadLine();
                        p.BeginErrorReadLine();
                        s.Proc = p;
                        s.Utf8Stdin = new StreamWriter(p.StandardInput.BaseStream, new UTF8Encoding(false), 4096, true);

                        // Configure UTF-8 console input + output once at session startup (ASCII-only command works under any initial CP)
                        s.Utf8Stdin.WriteLine("[Console]::InputEncoding = [System.Text.Encoding]::UTF8; [Console]::OutputEncoding = [System.Text.Encoding]::UTF8; $OutputEncoding = [System.Text.Encoding]::UTF8");
                        s.Utf8Stdin.Flush();

                        _sessions[sessionId] = s;
                        stored = true;
                        return s;
                    }
                    finally
                    {
                        if (!stored)
                        {
                            try { if (!SafeHasExited(p)) KillProcessTree(p); } catch { }
                            DisposeSessionHandles(s);
                            try { p.Dispose(); } catch { }
                        }
                    }
                }
                catch
                {
                    return null;
                }
            }
        }

        private static Dictionary<string, object> StartInteractiveOrBackgroundProcess(
            string command, string shell, string cwd, string requestedId, int waitMs, string earlyPattern, int quietMs)
        {
            string sid = string.IsNullOrEmpty(requestedId)
                ? ("proc_" + Interlocked.Increment(ref _seqCounter).ToString(CultureInfo.InvariantCulture))
                : requestedId;

            KillSession(sid);
            lock (_poolLock) { EnsureSessionCapacityLocked(sid); }

            ProcessStartInfo psi = new ProcessStartInfo();
            Encoding procOutEnc = Encoding.UTF8;
            bool useUtf8Stdin = false;
            if (shell == "cmd")
            {
                psi.FileName = ResolveSystemExe("cmd.exe", "cmd.exe");
                psi.Arguments = string.IsNullOrEmpty(command)
                    ? "/d /q"
                    : ("/d /s /c \"" + command + "\"");
                procOutEnc = GetCmdOemEncoding();
            }
            else if (shell == "raw" || shell == "exe")
            {
                if (NativeWin32.IsUncOrDevicePath(command))
                    throw new ArgumentException("Blocked UNC/device executable path in shell session");
                psi.FileName = command;
            }
            else
            {
                psi.FileName = ResolveSystemExe("WindowsPowerShell\\v1.0\\powershell.exe", "powershell.exe");
                if (string.IsNullOrEmpty(command))
                {
                    psi.Arguments = "-NoLogo -NoProfile -ExecutionPolicy Bypass -Command -";
                    useUtf8Stdin = true;
                }
                else
                {
                    string wrapped = "[Console]::InputEncoding = [System.Text.Encoding]::UTF8; [Console]::OutputEncoding = [System.Text.Encoding]::UTF8; $OutputEncoding = [System.Text.Encoding]::UTF8; " + command;
                    string b64 = Convert.ToBase64String(Encoding.Unicode.GetBytes(wrapped));
                    psi.Arguments = "-NoLogo -NoProfile -ExecutionPolicy Bypass -EncodedCommand " + b64;
                    useUtf8Stdin = true;
                }
            }

            if (!string.IsNullOrEmpty(cwd))
            {
                string exp = OsFusionEngine.ExpandSpecialPath(cwd);
                if (!Directory.Exists(exp))
                    throw new DirectoryNotFoundException("Working directory not found: " + exp);
                psi.WorkingDirectory = exp;
            }

            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            psi.RedirectStandardInput = true;
            psi.RedirectStandardOutput = true;
            psi.RedirectStandardError = true;
            psi.StandardOutputEncoding = procOutEnc;
            psi.StandardErrorEncoding = procOutEnc;

            ManagedSession s = new ManagedSession();
            s.Id = sid;
            s.Shell = shell;
            s.IsPersistentPwsh = false;
            s.SpawnClock = Stopwatch.StartNew();

            Process p = new Process();
            bool stored = false;
            try
            {
                p.StartInfo = psi;
                AttachStreamReaders(s, p);
                p.Start();
                AssignToKillOnCloseJob(p);
                p.BeginOutputReadLine();
                p.BeginErrorReadLine();
                s.Proc = p;
                if (useUtf8Stdin)
                {
                    s.Utf8Stdin = new StreamWriter(p.StandardInput.BaseStream, new UTF8Encoding(false), 4096, true);
                    if (shell != "cmd" && string.IsNullOrEmpty(command))
                    {
                        s.Utf8Stdin.WriteLine("[Console]::InputEncoding = [System.Text.Encoding]::UTF8; [Console]::OutputEncoding = [System.Text.Encoding]::UTF8; $OutputEncoding = [System.Text.Encoding]::UTF8");
                        s.Utf8Stdin.Flush();
                    }
                }

                lock (_poolLock)
                {
                    EnsureSessionCapacityLocked(sid);
                    _sessions[sid] = s;
                }
                stored = true;
            }
            finally
            {
                if (!stored)
                {
                    try { if (!SafeHasExited(p)) KillProcessTree(p); } catch { }
                    DisposeSessionHandles(s);
                    try { p.Dispose(); } catch { }
                }
            }

            int listenCap = Math.Max(0, Math.Min(waitMs, 30000));
            lock (s.SyncLock)
            {
                return WaitSessionWindow(s, listenCap, earlyPattern, quietMs > 0 ? quietMs : 280);
            }
        }

        private static Dictionary<string, object> InteractWithSession(string sid, string input, int timeoutMs, string earlyPattern, int quietMs)
        {
            ManagedSession s;
            lock (_poolLock)
            {
                if (!_sessions.TryGetValue(sid, out s) || s == null || s.Proc == null || SafeHasExited(s.Proc))
                    throw new InvalidOperationException("Session is not active: " + sid);
            }

            lock (s.SyncLock)
            {
                lock (s.BufLock)
                {
                    s.ReadPosOut = s.OutBuf.Length;
                    s.ReadPosErr = s.ErrBuf.Length;
                }
                WriteLineUtf8(s, input ?? "");
                return WaitSessionWindow(s, Math.Min(timeoutMs, 30000), earlyPattern, quietMs > 0 ? quietMs : 180);
            }
        }

        private static Dictionary<string, object> ReadSessionOutput(string sid, int waitMs, string earlyPattern)
        {
            ManagedSession s;
            lock (_poolLock)
            {
                if (!_sessions.TryGetValue(sid, out s) || s == null)
                    throw new InvalidOperationException("Session not found: " + sid);
            }
            lock (s.SyncLock)
            {
                return WaitSessionWindow(s, Math.Max(0, Math.Min(waitMs, 15000)), earlyPattern, 120);
            }
        }

        private static Dictionary<string, object> WaitSessionWindow(ManagedSession s, int maxWaitMs, string earlyPattern, int quietSettleMs)
        {
            Stopwatch sw = Stopwatch.StartNew();
            Regex rx = null;
            if (!string.IsNullOrEmpty(earlyPattern))
            {
                try { rx = new Regex(earlyPattern, RegexOptions.IgnoreCase, TimeSpan.FromMilliseconds(250)); } catch { rx = null; }
            }

            string exitReason = "timeout";
            long lastOutTotal = -1;
            long lastErrTotal = -1;
            while (sw.ElapsedMilliseconds < maxWaitMs)
            {
                if (SafeHasExited(s.Proc))
                {
                    Thread.Sleep(20);
                    exitReason = "process_exit";
                    break;
                }

                string curOut = null;
                string curErr = null;
                bool hasUnread;
                long outTotal, errTotal, lastTicks;
                lock (s.BufLock)
                {
                    outTotal = s.DroppedOutChars + s.OutBuf.Length;
                    errTotal = s.DroppedErrChars + s.ErrBuf.Length;
                    hasUnread = (s.OutBuf.Length > s.ReadPosOut || s.ErrBuf.Length > s.ReadPosErr);
                    lastTicks = s.LastByteUtcTicks;
                    if (rx != null && (outTotal != lastOutTotal || errTotal != lastErrTotal))
                    {
                        curOut = s.OutBuf.Length > s.ReadPosOut ? s.OutBuf.ToString(s.ReadPosOut, s.OutBuf.Length - s.ReadPosOut) : "";
                        curErr = s.ErrBuf.Length > s.ReadPosErr ? s.ErrBuf.ToString(s.ReadPosErr, s.ErrBuf.Length - s.ReadPosErr) : "";
                    }
                    else if (rx == null)
                    {
                        if (hasUnread && lastTicks > 0)
                        {
                            double idleMs = new TimeSpan(DateTime.UtcNow.Ticks - lastTicks).TotalMilliseconds;
                            if (idleMs >= quietSettleMs)
                            {
                                exitReason = "early_exit_quiet";
                                break;
                            }
                            int remWait = (int)(maxWaitMs - sw.ElapsedMilliseconds);
                            if (remWait <= 0) break;
                            int remQuiet = Math.Max(1, (int)Math.Ceiling(quietSettleMs - idleMs));
                            Monitor.Wait(s.BufLock, Math.Min(remWait, Math.Min(remQuiet, 50)));
                        }
                        else
                        {
                            int remWait = (int)(maxWaitMs - sw.ElapsedMilliseconds);
                            if (remWait <= 0) break;
                            Monitor.Wait(s.BufLock, Math.Min(remWait, 50));
                        }
                        continue;
                    }
                }

                if (rx != null && curOut != null)
                {
                    lastOutTotal = outTotal;
                    lastErrTotal = errTotal;
                    try
                    {
                        if (rx.IsMatch(curOut) || rx.IsMatch(curErr))
                        {
                            exitReason = "early_exit_pattern";
                            break;
                        }
                    }
                    catch (RegexMatchTimeoutException)
                    {
                        rx = null;
                    }
                }

                lock (s.BufLock)
                {
                    if ((s.DroppedOutChars + s.OutBuf.Length) != outTotal || (s.DroppedErrChars + s.ErrBuf.Length) != errTotal)
                        continue;
                    int remWait = (int)(maxWaitMs - sw.ElapsedMilliseconds);
                    if (remWait <= 0) break;
                    Monitor.Wait(s.BufLock, Math.Min(remWait, 50));
                }
            }

            string finalOut, finalErr;
            lock (s.BufLock)
            {
                finalOut = s.OutBuf.Length > s.ReadPosOut ? s.OutBuf.ToString(s.ReadPosOut, s.OutBuf.Length - s.ReadPosOut) : "";
                finalErr = s.ErrBuf.Length > s.ReadPosErr ? s.ErrBuf.ToString(s.ReadPosErr, s.ErrBuf.Length - s.ReadPosErr) : "";
                if (s.OutBuf.Length > 65536)
                {
                    s.DroppedOutChars += s.OutBuf.Length;
                    s.OutBuf.Clear();
                    s.OutBuf.Capacity = 4096;
                    s.ReadPosOut = 0;
                }
                else
                {
                    s.ReadPosOut = s.OutBuf.Length;
                }
                if (s.ErrBuf.Length > 65536)
                {
                    s.DroppedErrChars += s.ErrBuf.Length;
                    s.ErrBuf.Clear();
                    s.ErrBuf.Capacity = 4096;
                    s.ReadPosErr = 0;
                }
                else
                {
                    s.ReadPosErr = s.ErrBuf.Length;
                }
            }

            bool alive = false;
            int exitCode = 0;
            int pid = 0;
            try
            {
                alive = !SafeHasExited(s.Proc);
                pid = s.Proc.Id;
                if (!alive) exitCode = s.Proc.ExitCode;
            }
            catch { }

            Dictionary<string, object> res = new Dictionary<string, object>();
            res["session_id"] = s.Id;
            res["pid"] = pid;
            res["alive"] = alive;
            res["exit_code"] = exitCode;
            res["timed_out"] = (exitReason == "timeout" && alive);
            res["exit_reason"] = exitReason;
            res["first_byte_ms"] = Interlocked.Read(ref s.FirstByteMs);
            res["stdout"] = TruncateSafe(finalOut.TrimEnd('\r', '\n'), 16000);
            res["stderr"] = TruncateSafe(finalErr.TrimEnd('\r', '\n'), 8000);
            res["shell_ms"] = sw.ElapsedMilliseconds;
            return res;
        }

        private static void AttachStreamReaders(ManagedSession s, Process p)
        {
            p.OutputDataReceived += delegate(object sender, DataReceivedEventArgs e)
            {
                lock (s.BufLock)
                {
                    if (e.Data == null)
                    {
                        s.OutEof = true;
                        Monitor.PulseAll(s.BufLock);
                        return;
                    }
                    if (s.FirstByteMs < 0 && s.SpawnClock != null)
                        Interlocked.Exchange(ref s.FirstByteMs, s.SpawnClock.ElapsedMilliseconds);
                    s.LastByteUtcTicks = DateTime.UtcNow.Ticks;
                    if (s.OutBuf.Length > 0) s.OutBuf.Append('\n');
                    s.OutBuf.Append(e.Data);
                    if (s.OutBuf.Length > 524288)
                    {
                        int drop = s.OutBuf.Length - 262144;
                        s.OutBuf.Remove(0, drop);
                        s.DroppedOutChars += drop;
                        s.ReadPosOut = Math.Max(0, s.ReadPosOut - drop);
                    }
                    Monitor.PulseAll(s.BufLock);
                }
            };
            p.ErrorDataReceived += delegate(object sender, DataReceivedEventArgs e)
            {
                lock (s.BufLock)
                {
                    if (e.Data == null)
                    {
                        s.ErrEof = true;
                        Monitor.PulseAll(s.BufLock);
                        return;
                    }
                    if (s.FirstByteMs < 0 && s.SpawnClock != null)
                        Interlocked.Exchange(ref s.FirstByteMs, s.SpawnClock.ElapsedMilliseconds);
                    s.LastByteUtcTicks = DateTime.UtcNow.Ticks;
                    if (s.ErrBuf.Length > 0) s.ErrBuf.Append('\n');
                    s.ErrBuf.Append(e.Data);
                    if (s.ErrBuf.Length > 262144)
                    {
                        int drop = s.ErrBuf.Length - 131072;
                        s.ErrBuf.Remove(0, drop);
                        s.DroppedErrChars += drop;
                        s.ReadPosErr = Math.Max(0, s.ReadPosErr - drop);
                    }
                    Monitor.PulseAll(s.BufLock);
                }
            };
        }

        public static Dictionary<string, object> ListSessions()
        {
            List<object> rows = new List<object>();
            List<string> staleKeys = new List<string>();
            lock (_poolLock)
            {
                foreach (KeyValuePair<string, ManagedSession> kv in _sessions)
                {
                    ManagedSession s = kv.Value;
                    DateTime now = DateTime.UtcNow;
                    bool alive = false;
                    int pid = 0;
                    try { if (!HasSessionExited(s, now)) { alive = true; pid = s.Proc.Id; } } catch { }
                    if (!alive && (s == null || (now - s.ExitedUtc).TotalSeconds > 30.0))
                    {
                        staleKeys.Add(kv.Key);
                        continue;
                    }
                    Dictionary<string, object> r = new Dictionary<string, object>();
                    r["session_id"] = s.Id;
                    r["shell"] = s.Shell;
                    r["pid"] = pid;
                    r["alive"] = alive;
                    r["persistent_pwsh"] = s.IsPersistentPwsh;
                    r["uptime_sec"] = Math.Round((DateTime.UtcNow - s.CreatedUtc).TotalSeconds, 1);
                    rows.Add(r);
                }
                for (int i = 0; i < staleKeys.Count; i++)
                {
                    ManagedSession stale;
                    if (_sessions.TryGetValue(staleKeys[i], out stale) && stale != null)
                    {
                        DisposeSessionHandles(stale);
                    }
                    _sessions.Remove(staleKeys[i]);
                }
            }
            Dictionary<string, object> res = new Dictionary<string, object>();
            res["count"] = rows.Count;
            res["sessions"] = rows;
            return res;
        }

        internal static void KillProcessTree(Process proc)
        {
            if (proc == null) return;
            try
            {
                int pid = proc.Id;
                string taskkillPath = ResolveSystemExe("taskkill.exe", "taskkill.exe");
                ProcessStartInfo psi = new ProcessStartInfo(taskkillPath, "/PID " + pid.ToString(CultureInfo.InvariantCulture) + " /T /F");
                psi.UseShellExecute = false;
                psi.CreateNoWindow = true;
                using (Process tk = Process.Start(psi))
                {
                    if (tk != null) tk.WaitForExit(2000);
                }
            }
            catch { }
            try { if (!SafeHasExited(proc)) proc.Kill(); } catch { }
        }

        public static Dictionary<string, object> KillSession(string sessionId)
        {
            ManagedSession toKill = null;
            lock (_poolLock)
            {
                if (_sessions.TryGetValue(sessionId, out toKill))
                {
                    _sessions.Remove(sessionId);
                }
            }
            bool killed = false;
            if (toKill != null && toKill.Proc != null)
            {
                try
                {
                    if (!SafeHasExited(toKill.Proc))
                    {
                        KillProcessTree(toKill.Proc);
                        killed = true;
                    }
                    DisposeSessionHandles(toKill);
                }
                catch { }
            }
            Dictionary<string, object> res = new Dictionary<string, object>();
            res["session_id"] = sessionId;
            res["killed"] = killed;
            return res;
        }

        public static void KillAllSessions()
        {
            List<ManagedSession> toKill = new List<ManagedSession>();
            lock (_poolLock)
            {
                foreach (KeyValuePair<string, ManagedSession> kv in _sessions)
                {
                    if (kv.Value != null) toKill.Add(kv.Value);
                }
                _sessions.Clear();
            }
            for (int i = 0; i < toKill.Count; i++)
            {
                ManagedSession s = toKill[i];
                try
                {
                    if (s.Proc != null)
                    {
                        if (!SafeHasExited(s.Proc)) KillProcessTree(s.Proc);
                        DisposeSessionHandles(s);
                    }
                }
                catch { }
            }
        }

        private static string TruncateSafe(string s, int maxChars)
        {
            if (string.IsNullOrEmpty(s) || s.Length <= maxChars) return s ?? "";
            return s.Substring(0, maxChars) + "\n...[truncated]";
        }
    }
}
