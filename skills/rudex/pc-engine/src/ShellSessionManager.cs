using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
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
            public long LastByteUtcTicks;
            public long FirstByteMs = -1;
            public Stopwatch SpawnClock;
            public readonly DateTime CreatedUtc = DateTime.UtcNow;
            public bool IsPersistentPwsh;
        }

        private static readonly object _poolLock = new object();
        private static readonly Dictionary<string, ManagedSession> _sessions = new Dictionary<string, ManagedSession>(StringComparer.OrdinalIgnoreCase);
        private static long _seqCounter;

        public static Dictionary<string, object> Execute(Dictionary<string, object> args)
        {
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

        private static Dictionary<string, object> ExecuteInPersistentPowerShell(string sessionId, string command, string cwd, int timeoutMs)
        {
            Stopwatch totalSw = Stopwatch.StartNew();
            bool coldBoot = false;
            ManagedSession sess = GetOrCreatePersistentPowerShell(sessionId, out coldBoot);
            if (sess == null || sess.Proc == null || sess.Proc.HasExited) return null;

            long seq = Interlocked.Increment(ref _seqCounter);
            string donePrefix = "__RUDEX_DONE_" + seq.ToString(CultureInfo.InvariantCulture) + "_";

            StringBuilder wrapped = new StringBuilder();
            if (!string.IsNullOrEmpty(cwd))
            {
                string expCwd = OsFusionEngine.ExpandSpecialPath(cwd);
                if (Directory.Exists(expCwd))
                {
                    wrapped.Append("Set-Location -LiteralPath '").Append(expCwd.Replace("'", "''")).Append("'; ");
                }
            }
            wrapped.Append("$global:LASTEXITCODE = 0; ");
            wrapped.Append(command);

            string b64 = Convert.ToBase64String(Encoding.UTF8.GetBytes(wrapped.ToString()));
            // Put try/catch and done sentinel OUTSIDE Invoke-Expression so PowerShell parse errors ALWAYS emit donePrefix (zero 15s hangs!)
            string oneLiner = "try { Invoke-Expression ([System.Text.Encoding]::UTF8.GetString([System.Convert]::FromBase64String('" + b64 + "'))) } catch { [Console]::Error.WriteLine($_.Exception.Message); $global:LASTEXITCODE = 1 }; [Console]::Out.WriteLine('" + donePrefix + "' + ([int]$global:LASTEXITCODE) + '__')";

            lock (sess.SyncLock)
            {
                int startOut, startErr;
                lock (sess.BufLock)
                {
                    startOut = sess.OutBuf.Length;
                    startErr = sess.ErrBuf.Length;
                }

                Stopwatch cmdSw = Stopwatch.StartNew();
                long firstByteAt = -1;
                try
                {
                    sess.Proc.StandardInput.WriteLine(oneLiner);
                    sess.Proc.StandardInput.Flush();
                }
                catch
                {
                    KillSession(sessionId);
                    return null;
                }

                int foundExitCode = 0;
                bool completed = false;
                string rawOut = "";

                while (cmdSw.ElapsedMilliseconds < timeoutMs)
                {
                    if (sess.Proc.HasExited) break;
                    lock (sess.BufLock)
                    {
                        if (firstByteAt < 0 && (sess.OutBuf.Length > startOut || sess.ErrBuf.Length > startErr))
                        {
                            firstByteAt = cmdSw.ElapsedMilliseconds;
                        }
                        if (sess.OutBuf.Length > startOut)
                        {
                            rawOut = sess.OutBuf.ToString(startOut, sess.OutBuf.Length - startOut);
                            int markerIdx = rawOut.IndexOf(donePrefix, StringComparison.Ordinal);
                            if (markerIdx >= 0)
                            {
                                int endMarker = rawOut.IndexOf("__", markerIdx + donePrefix.Length, StringComparison.Ordinal);
                                if (endMarker > markerIdx)
                                {
                                    string codeStr = rawOut.Substring(markerIdx + donePrefix.Length, endMarker - (markerIdx + donePrefix.Length));
                                    int parsedCode;
                                    if (int.TryParse(codeStr, NumberStyles.Integer, CultureInfo.InvariantCulture, out parsedCode))
                                        foundExitCode = parsedCode;
                                    rawOut = rawOut.Substring(0, markerIdx).TrimEnd('\r', '\n');
                                    completed = true;
                                    break;
                                }
                            }
                        }
                    }
                    if (cmdSw.ElapsedMilliseconds < 25) Thread.Sleep(2);
                    else Thread.Sleep(8);
                }

                if (!completed)
                {
                    string partialOut, partialErr;
                    lock (sess.BufLock)
                    {
                        partialOut = sess.OutBuf.Length > startOut ? sess.OutBuf.ToString(startOut, sess.OutBuf.Length - startOut) : "";
                        partialErr = sess.ErrBuf.Length > startErr ? sess.ErrBuf.ToString(startErr, sess.ErrBuf.Length - startErr) : "";
                    }
                    // Reset hung persistent session so subsequent commands start clean
                    KillSession(sessionId);
                    Dictionary<string, object> toRes = new Dictionary<string, object>();
                    toRes["session_id"] = sessionId;
                    toRes["exit_code"] = -1;
                    toRes["timed_out"] = true;
                    toRes["exit_reason"] = "timeout";
                    toRes["stdout"] = TruncateSafe(partialOut, 16000);
                    toRes["stderr"] = TruncateSafe(partialErr, 8000);
                    toRes["shell_ms"] = totalSw.ElapsedMilliseconds;
                    return toRes;
                }

                // Wait up to 6ms for any trailing stderr line flush
                string errOut;
                lock (sess.BufLock)
                {
                    errOut = sess.ErrBuf.Length > startErr ? sess.ErrBuf.ToString(startErr, sess.ErrBuf.Length - startErr).TrimEnd('\r', '\n') : "";
                    sess.ReadPosOut = sess.OutBuf.Length;
                    sess.ReadPosErr = sess.ErrBuf.Length;
                    // Compact buffers if > 256 KB so long sessions never leak RAM
                    if (sess.OutBuf.Length > 262144) { sess.OutBuf.Clear(); sess.ReadPosOut = 0; }
                    if (sess.ErrBuf.Length > 131072) { sess.ErrBuf.Clear(); sess.ReadPosErr = 0; }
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
                    if (existing != null && existing.IsPersistentPwsh && existing.Proc != null && !existing.Proc.HasExited)
                    {
                        return existing;
                    }
                    if (existing != null && existing.Proc != null) { try { existing.Proc.Dispose(); } catch { } }
                    _sessions.Remove(sessionId);
                }

                try
                {
                    coldBoot = true;
                    ProcessStartInfo psi = new ProcessStartInfo();
                    psi.FileName = "powershell.exe";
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
                    p.StartInfo = psi;
                    AttachStreamReaders(s, p);
                    p.Start();
                    p.BeginOutputReadLine();
                    p.BeginErrorReadLine();
                    s.Proc = p;

                    // Configure UTF-8 console output once at session startup
                    p.StandardInput.WriteLine("[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; $OutputEncoding = [System.Text.Encoding]::UTF8");
                    p.StandardInput.Flush();

                    _sessions[sessionId] = s;
                    return s;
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

            ProcessStartInfo psi = new ProcessStartInfo();
            if (shell == "cmd")
            {
                psi.FileName = "cmd.exe";
                psi.Arguments = string.IsNullOrEmpty(command) ? "/q" : ("/d /s /c \"" + command + "\"");
            }
            else if (shell == "raw" || shell == "exe")
            {
                psi.FileName = command;
            }
            else
            {
                psi.FileName = "powershell.exe";
                if (string.IsNullOrEmpty(command))
                {
                    psi.Arguments = "-NoLogo -NoProfile -ExecutionPolicy Bypass -Command -";
                }
                else
                {
                    string wrapped = "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; $OutputEncoding = [System.Text.Encoding]::UTF8; " + command;
                    string b64 = Convert.ToBase64String(Encoding.Unicode.GetBytes(wrapped));
                    psi.Arguments = "-NoLogo -NoProfile -ExecutionPolicy Bypass -EncodedCommand " + b64;
                }
            }

            if (!string.IsNullOrEmpty(cwd))
            {
                string exp = OsFusionEngine.ExpandSpecialPath(cwd);
                if (Directory.Exists(exp)) psi.WorkingDirectory = exp;
            }

            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            psi.RedirectStandardInput = true;
            psi.RedirectStandardOutput = true;
            psi.RedirectStandardError = true;
            psi.StandardOutputEncoding = Encoding.UTF8;
            psi.StandardErrorEncoding = Encoding.UTF8;

            ManagedSession s = new ManagedSession();
            s.Id = sid;
            s.Shell = shell;
            s.IsPersistentPwsh = false;
            s.SpawnClock = Stopwatch.StartNew();

            Process p = new Process();
            p.StartInfo = psi;
            AttachStreamReaders(s, p);
            p.Start();
            p.BeginOutputReadLine();
            p.BeginErrorReadLine();
            s.Proc = p;

            lock (_poolLock)
            {
                _sessions[sid] = s;
            }

            int listenCap = Math.Min(waitMs, 8000);
            return WaitSessionWindow(s, listenCap, earlyPattern, quietMs > 0 ? quietMs : 280);
        }

        private static Dictionary<string, object> InteractWithSession(string sid, string input, int timeoutMs, string earlyPattern, int quietMs)
        {
            ManagedSession s;
            lock (_poolLock)
            {
                if (!_sessions.TryGetValue(sid, out s) || s == null || s.Proc == null || s.Proc.HasExited)
                    throw new InvalidOperationException("Session is not active: " + sid);
            }

            lock (s.SyncLock)
            {
                lock (s.BufLock)
                {
                    s.ReadPosOut = s.OutBuf.Length;
                    s.ReadPosErr = s.ErrBuf.Length;
                }
                s.Proc.StandardInput.WriteLine(input ?? "");
                s.Proc.StandardInput.Flush();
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
            return WaitSessionWindow(s, Math.Max(0, Math.Min(waitMs, 15000)), earlyPattern, 120);
        }

        private static Dictionary<string, object> WaitSessionWindow(ManagedSession s, int maxWaitMs, string earlyPattern, int quietSettleMs)
        {
            Stopwatch sw = Stopwatch.StartNew();
            Regex rx = null;
            if (!string.IsNullOrEmpty(earlyPattern))
            {
                try { rx = new Regex(earlyPattern, RegexOptions.IgnoreCase); } catch { rx = null; }
            }

            string exitReason = "timeout";
            while (sw.ElapsedMilliseconds < maxWaitMs)
            {
                if (s.Proc.HasExited)
                {
                    Thread.Sleep(20);
                    exitReason = "process_exit";
                    break;
                }

                string curOut, curErr;
                long lastTicks;
                lock (s.BufLock)
                {
                    curOut = s.OutBuf.Length > s.ReadPosOut ? s.OutBuf.ToString(s.ReadPosOut, s.OutBuf.Length - s.ReadPosOut) : "";
                    curErr = s.ErrBuf.Length > s.ReadPosErr ? s.ErrBuf.ToString(s.ReadPosErr, s.ErrBuf.Length - s.ReadPosErr) : "";
                    lastTicks = s.LastByteUtcTicks;
                }

                if (rx != null && (rx.IsMatch(curOut) || rx.IsMatch(curErr)))
                {
                    exitReason = "early_exit_pattern";
                    break;
                }

                if ((curOut.Length > 0 || curErr.Length > 0) && lastTicks > 0)
                {
                    double idleMs = new TimeSpan(DateTime.UtcNow.Ticks - lastTicks).TotalMilliseconds;
                    if (idleMs >= quietSettleMs && rx == null)
                    {
                        exitReason = "early_exit_quiet";
                        break;
                    }
                }

                Thread.Sleep(12);
            }

            string finalOut, finalErr;
            lock (s.BufLock)
            {
                finalOut = s.OutBuf.Length > s.ReadPosOut ? s.OutBuf.ToString(s.ReadPosOut, s.OutBuf.Length - s.ReadPosOut) : "";
                finalErr = s.ErrBuf.Length > s.ReadPosErr ? s.ErrBuf.ToString(s.ReadPosErr, s.ErrBuf.Length - s.ReadPosErr) : "";
                s.ReadPosOut = s.OutBuf.Length;
                s.ReadPosErr = s.ErrBuf.Length;
            }

            bool alive = false;
            int exitCode = 0;
            int pid = 0;
            try
            {
                alive = !s.Proc.HasExited;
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
                if (e.Data == null) return;
                lock (s.BufLock)
                {
                    if (s.FirstByteMs < 0 && s.SpawnClock != null)
                        Interlocked.Exchange(ref s.FirstByteMs, s.SpawnClock.ElapsedMilliseconds);
                    s.LastByteUtcTicks = DateTime.UtcNow.Ticks;
                    if (s.OutBuf.Length > 0) s.OutBuf.Append('\n');
                    s.OutBuf.Append(e.Data);
                    if (s.OutBuf.Length > 524288)
                    {
                        int drop = s.OutBuf.Length - 262144;
                        s.OutBuf.Remove(0, drop);
                        s.ReadPosOut = Math.Max(0, s.ReadPosOut - drop);
                    }
                }
            };
            p.ErrorDataReceived += delegate(object sender, DataReceivedEventArgs e)
            {
                if (e.Data == null) return;
                lock (s.BufLock)
                {
                    if (s.FirstByteMs < 0 && s.SpawnClock != null)
                        Interlocked.Exchange(ref s.FirstByteMs, s.SpawnClock.ElapsedMilliseconds);
                    s.LastByteUtcTicks = DateTime.UtcNow.Ticks;
                    if (s.ErrBuf.Length > 0) s.ErrBuf.Append('\n');
                    s.ErrBuf.Append(e.Data);
                    if (s.ErrBuf.Length > 262144)
                    {
                        int drop = s.ErrBuf.Length - 131072;
                        s.ErrBuf.Remove(0, drop);
                        s.ReadPosErr = Math.Max(0, s.ReadPosErr - drop);
                    }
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
                    bool alive = false;
                    int pid = 0;
                    try { if (s.Proc != null && !s.Proc.HasExited) { alive = true; pid = s.Proc.Id; } } catch { }
                    if (!alive && (DateTime.UtcNow - s.CreatedUtc).TotalSeconds > 30.0)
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
                    if (_sessions.TryGetValue(staleKeys[i], out stale) && stale != null && stale.Proc != null)
                    {
                        try { stale.Proc.Dispose(); } catch { }
                    }
                    _sessions.Remove(staleKeys[i]);
                }
            }
            Dictionary<string, object> res = new Dictionary<string, object>();
            res["count"] = rows.Count;
            res["sessions"] = rows;
            return res;
        }

        private static void KillProcessTree(Process proc)
        {
            if (proc == null) return;
            try
            {
                int pid = proc.Id;
                ProcessStartInfo psi = new ProcessStartInfo("taskkill", "/PID " + pid.ToString(CultureInfo.InvariantCulture) + " /T /F");
                psi.UseShellExecute = false;
                psi.CreateNoWindow = true;
                using (Process tk = Process.Start(psi))
                {
                    if (tk != null) tk.WaitForExit(2000);
                }
            }
            catch { }
            try { if (!proc.HasExited) proc.Kill(); } catch { }
        }

        public static Dictionary<string, object> KillSession(string sessionId)
        {
            bool killed = false;
            lock (_poolLock)
            {
                ManagedSession s;
                if (_sessions.TryGetValue(sessionId, out s))
                {
                    _sessions.Remove(sessionId);
                    try
                    {
                        if (s != null && s.Proc != null)
                        {
                            if (!s.Proc.HasExited)
                            {
                                KillProcessTree(s.Proc);
                                killed = true;
                            }
                            try { s.Proc.Dispose(); } catch { }
                        }
                    }
                    catch { }
                }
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
                        if (!s.Proc.HasExited) KillProcessTree(s.Proc);
                        try { s.Proc.Dispose(); } catch { }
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
