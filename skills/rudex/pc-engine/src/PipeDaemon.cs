using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Pipes;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.AccessControl;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Text;
using System.Threading;
using Microsoft.Win32.SafeHandles;

namespace WinPilot
{
    public static class PipeDaemon
    {
        public static readonly string PipeName = BuildPipeName();
        private static readonly string PipeMutexName = "Local\\" + PipeName + "_mtx";
        private static readonly TimeSpan IdleTimeout = TimeSpan.FromMinutes(15);
        private const int ClientReadTimeoutMs = 5000;
        private const int ClientResponseTimeoutMs = 60000;
        private const int MaxPipeLineBytes = 16 * 1024 * 1024;
        private const int MaxServerInstances = 8;
        private const int PipeBufferBytes = 65536;

        private const uint PIPE_ACCESS_DUPLEX = 0x00000003;
        private const uint FILE_FLAG_OVERLAPPED = 0x40000000;
        private const uint FILE_FLAG_FIRST_PIPE_INSTANCE = 0x00080000;
        private const uint PIPE_TYPE_BYTE = 0x00000000;
        private const uint PIPE_READMODE_BYTE = 0x00000000;
        private const uint PIPE_WAIT = 0x00000000;
        private const uint PIPE_REJECT_REMOTE_CLIENTS = 0x00000008;

        private sealed class DaemonState
        {
            public readonly CommandRouter Router;
            public readonly object RouterLock = new object();
            public int StoppingFlag;
            public long LastActivityTicks;
            public readonly ManualResetEventSlim StopEvent = new ManualResetEventSlim(false);

            public DaemonState(CommandRouter router)
            {
                Router = router;
                LastActivityTicks = DateTime.UtcNow.Ticks;
            }
        }

        private static string GetCurrentUserSidString()
        {
            try
            {
                using (WindowsIdentity identity = WindowsIdentity.GetCurrent())
                {
                    if (identity != null && identity.User != null)
                        return identity.User.Value ?? "";
                }
            }
            catch { }
            return Environment.UserDomainName + "\\" + Environment.UserName;
        }

        private static string BuildPipeName()
        {
            int sessionId = 0;
            try
            {
                using (Process cur = Process.GetCurrentProcess())
                {
                    sessionId = cur.SessionId;
                }
            }
            catch { sessionId = 0; }
            string sidHash = ShortSha256Hex(GetCurrentUserSidString(), 8);
            return "rudex_pc_v2_s" + sessionId.ToString() + "_" + SanitizePipeToken(Environment.UserName) + "_" + sidHash;
        }

        private static string ShortSha256Hex(string input)
        {
            return ShortSha256Hex(input, 4);
        }

        private static string ShortSha256Hex(string input, int byteCount)
        {
            using (SHA256 sha = SHA256.Create())
            {
                byte[] hash = sha.ComputeHash(Encoding.UTF8.GetBytes(input ?? ""));
                int count = byteCount > hash.Length ? hash.Length : byteCount;
                StringBuilder hex = new StringBuilder(count * 2);
                for (int i = 0; i < count; i++)
                    hex.Append(hash[i].ToString("x2"));
                return hex.ToString();
            }
        }

        private static string SanitizePipeToken(string raw)
        {
            if (string.IsNullOrEmpty(raw)) return "user";
            StringBuilder sb = new StringBuilder(raw.Length);
            bool stripped = false;
            for (int i = 0; i < raw.Length; i++)
            {
                char c = raw[i];
                if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '_' || c == '-')
                {
                    if (sb.Length < 32) sb.Append(c);
                    else stripped = true;
                }
                else
                {
                    stripped = true;
                }
            }
            if (!stripped && sb.Length > 0) return sb.ToString();
            string hash8 = ShortSha256Hex(raw);
            string prefix = sb.Length > 0 ? (sb.Length > 23 ? sb.ToString(0, 23) : sb.ToString()) : "user";
            return prefix + "_" + hash8;
        }

        private static PipeSecurity BuildUserOnlyPipeSecurity()
        {
            PipeSecurity ps = new PipeSecurity();
            ps.SetAccessRuleProtection(true, false);
            try
            {
                SecurityIdentifier networkSid = new SecurityIdentifier(WellKnownSidType.NetworkSid, null);
                ps.AddAccessRule(new PipeAccessRule(networkSid, PipeAccessRights.FullControl, AccessControlType.Deny));
            }
            catch { }
            using (WindowsIdentity identity = WindowsIdentity.GetCurrent())
            {
                if (identity != null && identity.User != null)
                {
                    ps.AddAccessRule(new PipeAccessRule(identity.User, PipeAccessRights.FullControl, AccessControlType.Allow));
                    ps.SetOwner(identity.User);
                }
            }
            return ps;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct SECURITY_ATTRIBUTES
        {
            public int nLength;
            public IntPtr lpSecurityDescriptor;
            [MarshalAs(UnmanagedType.Bool)]
            public bool bInheritHandle;
        }

        [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        private static extern SafePipeHandle CreateNamedPipeW(
            string lpName,
            uint dwOpenMode,
            uint dwPipeMode,
            uint nMaxInstances,
            uint nOutBufferSize,
            uint nInBufferSize,
            uint nDefaultTimeOut,
            ref SECURITY_ATTRIBUTES lpSecurityAttributes);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool CancelIoEx(SafeHandle hFile, IntPtr lpOverlapped);

        private static NamedPipeServerStream CreateSecuredPipeServer(PipeSecurity pipeSecurity, bool firstInstance)
        {
            byte[] sdBytes = pipeSecurity.GetSecurityDescriptorBinaryForm();
            GCHandle sdPin = GCHandle.Alloc(sdBytes, GCHandleType.Pinned);
            try
            {
                SECURITY_ATTRIBUTES sa = new SECURITY_ATTRIBUTES();
                sa.nLength = Marshal.SizeOf(typeof(SECURITY_ATTRIBUTES));
                sa.lpSecurityDescriptor = sdPin.AddrOfPinnedObject();
                sa.bInheritHandle = false;
                uint openMode = PIPE_ACCESS_DUPLEX | FILE_FLAG_OVERLAPPED | (firstInstance ? FILE_FLAG_FIRST_PIPE_INSTANCE : 0u);
                uint pipeMode = PIPE_TYPE_BYTE | PIPE_READMODE_BYTE | PIPE_WAIT | PIPE_REJECT_REMOTE_CLIENTS;
                SafePipeHandle handle = CreateNamedPipeW(
                    "\\\\.\\pipe\\" + PipeName,
                    openMode,
                    pipeMode,
                    (uint)MaxServerInstances,
                    (uint)PipeBufferBytes,
                    (uint)PipeBufferBytes,
                    0,
                    ref sa);
                if (handle == null || handle.IsInvalid)
                {
                    int err = Marshal.GetLastWin32Error();
                    if (handle != null) handle.Dispose();
                    throw new IOException("CreateNamedPipeW failed (firstInstance=" + firstInstance + ", err=" + err + ")");
                }
                return new NamedPipeServerStream(PipeDirection.InOut, true, false, handle);
            }
            finally
            {
                sdPin.Free();
            }
        }

        private static void PokePipeToWake()
        {
            try
            {
                using (NamedPipeClientStream poke = new NamedPipeClientStream(".", PipeName, PipeDirection.InOut, PipeOptions.None, TokenImpersonationLevel.None))
                {
                    poke.Connect(200);
                }
            }
            catch { }
        }

        private static bool IsDaemonMutexHeld()
        {
            Mutex existing = null;
            try
            {
                if (Mutex.TryOpenExisting(PipeMutexName, out existing))
                {
                    return true;
                }
            }
            catch { }
            finally
            {
                if (existing != null)
                {
                    try { existing.Dispose(); } catch { }
                }
            }
            return false;
        }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        private struct STARTUPINFO
        {
            public int cb;
            public string lpReserved;
            public string lpDesktop;
            public string lpTitle;
            public int dwX;
            public int dwY;
            public int dwXSize;
            public int dwYSize;
            public int dwXCountChars;
            public int dwYCountChars;
            public int dwFillAttribute;
            public int dwFlags;
            public short wShowWindow;
            public short cbReserved2;
            public IntPtr lpReserved2;
            public IntPtr hStdInput;
            public IntPtr hStdOutput;
            public IntPtr hStdError;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct PROCESS_INFORMATION
        {
            public IntPtr hProcess;
            public IntPtr hThread;
            public int dwProcessId;
            public int dwThreadId;
        }

        [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        private static extern bool CreateProcess(
            string lpApplicationName,
            StringBuilder lpCommandLine,
            IntPtr lpProcessAttributes,
            IntPtr lpThreadAttributes,
            bool bInheritHandles,
            uint dwCreationFlags,
            IntPtr lpEnvironment,
            string lpCurrentDirectory,
            ref STARTUPINFO lpStartupInfo,
            out PROCESS_INFORMATION lpProcessInformation);

        [DllImport("kernel32.dll")]
        private static extern bool CloseHandle(IntPtr hObject);

        private static void SpawnDetachedDaemon(string exe)
        {
            STARTUPINFO si = new STARTUPINFO();
            si.cb = Marshal.SizeOf(typeof(STARTUPINFO));
            si.dwFlags = 0x00000001; // STARTF_USESHOWWINDOW
            si.wShowWindow = 0; // SW_HIDE
            PROCESS_INFORMATION pi;
            // CREATE_NO_WINDOW (0x08000000), bInheritHandles = false (does not inherit caller stdout/stderr pipes)
            StringBuilder cmd = new StringBuilder("\"" + exe + "\" --daemon");
            if (CreateProcess(exe, cmd, IntPtr.Zero, IntPtr.Zero, false, 0x08000000, IntPtr.Zero, null, ref si, out pi))
            {
                CloseHandle(pi.hThread);
                CloseHandle(pi.hProcess);
            }
            else
            {
                int err = Marshal.GetLastWin32Error();
                Console.Error.WriteLine("[rudex-pc] CreateProcess(--daemon) failed err=" + err);
            }
        }

        public static int RunServer()
        {
            bool createdNew = false;
            Mutex instanceMutex = null;
            try
            {
                instanceMutex = new Mutex(true, PipeMutexName, out createdNew);
                if (!createdNew)
                {
                    return 0;
                }
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine("[rudex-pc] Failed to acquire daemon mutex: " + ex.Message);
                if (instanceMutex != null)
                {
                    try { instanceMutex.Dispose(); } catch { }
                    instanceMutex = null;
                }
                return 1;
            }

            CommandRouter router = new CommandRouter();
            router.InitRuntimeIfConfigured();
            DaemonState state = new DaemonState(router);
            PipeSecurity pipeSecurity = BuildUserOnlyPipeSecurity();

            NamedPipeServerStream listener = null;
            try
            {
                listener = CreateSecuredPipeServer(pipeSecurity, true);
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine("[rudex-pc] Refusing to start competing/squatted pipe server: " + ex.Message);
                if (instanceMutex != null)
                {
                    if (createdNew) { try { instanceMutex.ReleaseMutex(); } catch { } }
                    try { instanceMutex.Dispose(); } catch { }
                }
                return 1;
            }

            Thread watchdog = new Thread(delegate()
            {
                while (Volatile.Read(ref state.StoppingFlag) == 0)
                {
                    long last = Interlocked.Read(ref state.LastActivityTicks);
                    TimeSpan remaining = IdleTimeout - (DateTime.UtcNow - new DateTime(last, DateTimeKind.Utc));
                    if (remaining <= TimeSpan.Zero)
                    {
                        Volatile.Write(ref state.StoppingFlag, 1);
                        PokePipeToWake();
                        break;
                    }
                    int waitMs = (int)Math.Min(60000.0, Math.Max(1000.0, remaining.TotalMilliseconds));
                    try
                    {
                        if (state.StopEvent.Wait(waitMs)) break;
                    }
                    catch (ObjectDisposedException)
                    {
                        break;
                    }
                }
            });
            watchdog.IsBackground = true;
            watchdog.Start();

            try
            {
                while (Volatile.Read(ref state.StoppingFlag) == 0)
                {
                    NamedPipeServerStream server = listener;
                    listener = null;

                    try
                    {
                        if (server == null)
                        {
                            server = CreateSecuredPipeServer(pipeSecurity, false);
                        }
                        server.WaitForConnection();
                        Interlocked.Exchange(ref state.LastActivityTicks, DateTime.UtcNow.Ticks);
                        if (Volatile.Read(ref state.StoppingFlag) != 0)
                        {
                            server.Dispose();
                            break;
                        }

                        // Pre-create next listener BEFORE handling client so the pipe stays continuously owned and never drops concurrent callers
                        try
                        {
                            listener = CreateSecuredPipeServer(pipeSecurity, false);
                        }
                        catch
                        {
                            listener = null;
                        }

                        NamedPipeServerStream clientPipe = server;
                        ThreadPool.QueueUserWorkItem(delegate(object unused)
                        {
                            try { HandleClient(clientPipe, state); }
                            catch { try { clientPipe.Dispose(); } catch { } }
                        });
                        server = null;
                    }
                    catch (IOException)
                    {
                        if (server != null) { try { server.Dispose(); } catch { } }
                        if (Volatile.Read(ref state.StoppingFlag) == 0)
                            Thread.Sleep(25);
                    }
                    catch
                    {
                        bool failedCreate = (server == null);
                        if (server != null) { try { server.Dispose(); } catch { } }
                        if (failedCreate && Volatile.Read(ref state.StoppingFlag) == 0)
                            Thread.Sleep(25);
                    }
                }
            }
            finally
            {
                Volatile.Write(ref state.StoppingFlag, 1);
                try { state.StopEvent.Set(); } catch { }
                try { watchdog.Join(150); } catch { }
                try { state.StopEvent.Dispose(); } catch { }
                if (listener != null) { try { listener.Dispose(); } catch { } }
                bool routerLockTaken = false;
                try
                {
                    Monitor.TryEnter(state.RouterLock, TimeSpan.FromSeconds(2), ref routerLockTaken);
                    try { InputEngine.ReleaseAllHeldKeys(); } catch { }
                    try { ShellSessionManager.KillAllSessions(); } catch { }
                    try { router.StopRadar(); } catch { }
                }
                finally
                {
                    if (routerLockTaken) { try { Monitor.Exit(state.RouterLock); } catch { } }
                }
                if (PcConfig.Current.HudEnabled) { try { HideHudIfLoaded(); } catch { } }
                if (instanceMutex != null)
                {
                    if (createdNew) { try { instanceMutex.ReleaseMutex(); } catch { } }
                    try { instanceMutex.Dispose(); } catch { }
                }
            }
            return 0;
        }

        [System.Runtime.CompilerServices.MethodImpl(System.Runtime.CompilerServices.MethodImplOptions.NoInlining)]
        private static void HideHudIfLoaded()
        {
            LiveHudOverlay.Hide();
        }

        private static string ReadLineWithTimeout(PipeStream stream, Encoding enc, int timeoutMs, out bool timedOut, out bool oversized)
        {
            timedOut = false;
            oversized = false;
            byte[] chunk = new byte[PipeBufferBytes];
            using (MemoryStream buf = new MemoryStream(1024))
            {
                Stopwatch sw = Stopwatch.StartNew();
                while (true)
                {
                    int remaining = timeoutMs - (int)sw.ElapsedMilliseconds;
                    if (remaining <= 0)
                    {
                        timedOut = true;
                        return null;
                    }
                    IAsyncResult ar = stream.BeginRead(chunk, 0, chunk.Length, null, null);
                    WaitHandle wh = ar.AsyncWaitHandle;
                    if (!wh.WaitOne(remaining))
                    {
                        timedOut = true;
                        try
                        {
                            SafePipeHandle sph = stream.SafePipeHandle;
                            if (sph != null && !sph.IsClosed && !sph.IsInvalid)
                                CancelIoEx(sph, IntPtr.Zero);
                        }
                        catch { }
                        try { stream.Close(); } catch { }
                        try
                        {
                            if (wh.WaitOne(200))
                            {
                                try { stream.EndRead(ar); } catch { }
                                try { wh.Close(); } catch { }
                            }
                            else
                            {
                                object regGate = new object();
                                RegisteredWaitHandle regHandle = null;
                                bool callbackRan = false;
                                RegisteredWaitHandle registered = ThreadPool.RegisterWaitForSingleObject(
                                    wh,
                                    delegate(object state, bool waitTimedOut)
                                    {
                                        try { if (!waitTimedOut) stream.EndRead(ar); } catch { }
                                        try { wh.Close(); } catch { }
                                        lock (regGate)
                                        {
                                            callbackRan = true;
                                            if (regHandle != null)
                                            {
                                                try { regHandle.Unregister(null); } catch { }
                                                regHandle = null;
                                            }
                                        }
                                    },
                                    null,
                                    30000,
                                    true);
                                lock (regGate)
                                {
                                    if (callbackRan)
                                    {
                                        try { registered.Unregister(null); } catch { }
                                    }
                                    else
                                    {
                                        regHandle = registered;
                                    }
                                }
                            }
                        }
                        catch { }
                        return null;
                    }
                    int n;
                    try { n = stream.EndRead(ar); }
                    catch { try { wh.Close(); } catch { } return null; }
                    try { wh.Close(); } catch { }
                    if (n <= 0)
                    {
                        return buf.Length > 0 ? enc.GetString(buf.GetBuffer(), 0, (int)buf.Length) : null;
                    }
                    int segStart = 0;
                    for (int i = 0; i < n; i++)
                    {
                        byte b = chunk[i];
                        if (b == (byte)'\n' || b == (byte)'\r')
                        {
                            int segLen = i - segStart;
                            if (segLen > 0)
                            {
                                if (buf.Length + segLen > MaxPipeLineBytes)
                                {
                                    oversized = true;
                                    return null;
                                }
                                buf.Write(chunk, segStart, segLen);
                            }
                            if (b == (byte)'\n')
                            {
                                return enc.GetString(buf.GetBuffer(), 0, (int)buf.Length);
                            }
                            segStart = i + 1;
                        }
                    }
                    int tailLen = n - segStart;
                    if (tailLen > 0)
                    {
                        if (buf.Length + tailLen > MaxPipeLineBytes)
                        {
                            oversized = true;
                            return null;
                        }
                        buf.Write(chunk, segStart, tailLen);
                    }
                }
            }
        }

        private static bool IsAllowedPipeTool(string tool)
        {
            return McpServer.IsAllowedMcpTool(tool) || tool == "desktop_status";
        }

        private static int ComputeClientResponseTimeoutMs(string tool, Dictionary<string, object> args)
        {
            int maxReq = 0;
            if (args != null)
            {
                int timeoutMs = JsonLite.GetInt(args, "timeout_ms", 0);
                int waitMs = JsonLite.GetInt(args, "wait_ms", 0);
                maxReq = Math.Max(timeoutMs, waitMs);
            }
            if (maxReq <= 0 && tool == "desktop_paint") maxReq = 75000;
            if (maxReq <= 0) return ClientResponseTimeoutMs;
            int withBuffer = maxReq > 180000 ? 190000 : maxReq + 10000;
            return Math.Max(ClientResponseTimeoutMs, Math.Min(190000, withBuffer));
        }

        private static void ThrowPipeRequestFailure(bool timedOut, bool oversized, int responseTimeoutMs)
        {
            if (timedOut)
                throw new TimeoutException("rudex-pc daemon response timeout after " + responseTimeoutMs.ToString() + "ms");
            if (oversized)
                throw new IOException("rudex-pc daemon response oversize (exceeds 16 MiB limit)");
            throw new IOException("rudex-pc daemon closed connection after receiving request");
        }

        private static void HandleClient(NamedPipeServerStream server, DaemonState state)
        {
            UTF8Encoding utf8NoBom = new UTF8Encoding(false);
            using (server)
            using (StreamWriter writer = new StreamWriter(server, utf8NoBom, PipeBufferBytes, true))
            {
                writer.AutoFlush = true;
                bool timedOut;
                bool oversized;
                string line = ReadLineWithTimeout(server, utf8NoBom, ClientReadTimeoutMs, out timedOut, out oversized);
                Interlocked.Exchange(ref state.LastActivityTicks, DateTime.UtcNow.Ticks);
                if (oversized)
                {
                    Dictionary<string, object> oErr = new Dictionary<string, object>();
                    oErr["ok"] = false;
                    oErr["error"] = "Pipe request exceeds 16 MiB limit";
                    try { writer.WriteLine(JsonLite.Serialize(oErr)); } catch { }
                    return;
                }
                if (timedOut || string.IsNullOrEmpty(line)) return;

                Dictionary<string, object> req = JsonLite.ParseObject(line);
                if (req == null)
                {
                    Dictionary<string, object> pErr = new Dictionary<string, object>();
                    pErr["ok"] = false;
                    pErr["error"] = "Invalid JSON pipe request";
                    writer.WriteLine(JsonLite.Serialize(pErr));
                    return;
                }
                string tool = JsonLite.GetStr(req, "tool", "");
                if (tool == "__shutdown")
                {
                    Volatile.Write(ref state.StoppingFlag, 1);
                    try { state.StopEvent.Set(); } catch { }
                    Dictionary<string, object> ack = new Dictionary<string, object>();
                    ack["ok"] = true;
                    ack["stopping"] = true;
                    try { writer.WriteLine(JsonLite.Serialize(ack)); } catch { }
                    PokePipeToWake();
                    return;
                }
                if (!IsAllowedPipeTool(tool))
                {
                    Dictionary<string, object> tErr = new Dictionary<string, object>();
                    tErr["ok"] = false;
                    tErr["error"] = "Unknown or disallowed pipe tool: " + tool;
                    try { writer.WriteLine(JsonLite.Serialize(tErr)); } catch { }
                    return;
                }

                Dictionary<string, object> args = (req.ContainsKey("args")
                    ? (req["args"] as Dictionary<string, object>)
                    : null) ?? new Dictionary<string, object>();

                Dictionary<string, object> resp;
                try
                {
                    lock (state.RouterLock)
                    {
                        resp = state.Router.Execute(tool, args);
                    }
                }
                catch (Exception ex)
                {
                    resp = new Dictionary<string, object>();
                    resp["ok"] = false;
                    resp["error"] = ex.Message;
                }
                finally
                {
                    Interlocked.Exchange(ref state.LastActivityTicks, DateTime.UtcNow.Ticks);
                }
                writer.WriteLine(JsonLite.Serialize(resp));
            }
        }

        public static string SendRequest(string tool, Dictionary<string, object> args)
        {
            Dictionary<string, object> req = new Dictionary<string, object>();
            req["tool"] = tool;
            req["args"] = args ?? new Dictionary<string, object>();
            string payload = JsonLite.Serialize(req);

            int responseTimeoutMs = ComputeClientResponseTimeoutMs(tool, args);

            string resp;
            bool requestSent;
            bool timedOut;
            bool oversized;
            if (TryCallPipe(payload, 200, responseTimeoutMs, out resp, out requestSent, out timedOut, out oversized)) return resp;
            if (requestSent)
                ThrowPipeRequestFailure(timedOut, oversized, responseTimeoutMs);

            // Spawn background daemon only if no daemon instance mutex is held
            if (tool == "__shutdown")
            {
                if (!IsDaemonMutexHeld()) return "{\"ok\":true,\"already_stopped\":true}";
            }
            else if (!IsDaemonMutexHeld())
            {
                string exe = Assembly.GetExecutingAssembly().Location;
                SpawnDetachedDaemon(exe);
            }

            Stopwatch sw = Stopwatch.StartNew();
            while (sw.ElapsedMilliseconds < 2500)
            {
                if (TryCallPipe(payload, 200, responseTimeoutMs, out resp, out requestSent, out timedOut, out oversized)) return resp;
                if (requestSent)
                    ThrowPipeRequestFailure(timedOut, oversized, responseTimeoutMs);
                Thread.Sleep(35);
            }
            throw new TimeoutException("Timed out waiting for rudex-pc daemon pipe");
        }

        private static bool VerifyPipeOwnedByCurrentUser(NamedPipeClientStream client)
        {
            try
            {
                using (WindowsIdentity identity = WindowsIdentity.GetCurrent())
                {
                    if (identity == null || identity.User == null) return false;
                    PipeSecurity acl = client.GetAccessControl();
                    IdentityReference owner = acl.GetOwner(typeof(SecurityIdentifier));
                    SecurityIdentifier ownerSid = owner as SecurityIdentifier;
                    if (ownerSid == null) return false;
                    return ownerSid.Equals(identity.User);
                }
            }
            catch
            {
                return false;
            }
        }

        private static bool TryCallPipe(string payload, int timeoutMs, int responseTimeoutMs, out string response, out bool requestSent, out bool timedOut, out bool oversized)
        {
            response = null;
            requestSent = false;
            timedOut = false;
            oversized = false;
            try
            {
                using (NamedPipeClientStream client = new NamedPipeClientStream(".", PipeName, PipeDirection.InOut, PipeOptions.Asynchronous, TokenImpersonationLevel.None))
                {
                    client.Connect(timeoutMs);
                    if (!VerifyPipeOwnedByCurrentUser(client))
                        return false;
                    UTF8Encoding utf8NoBom = new UTF8Encoding(false);
                    using (StreamWriter writer = new StreamWriter(client, utf8NoBom, PipeBufferBytes, true))
                    {
                        writer.AutoFlush = true;
                        writer.WriteLine(payload);
                        requestSent = true;
                        response = ReadLineWithTimeout(client, utf8NoBom, responseTimeoutMs, out timedOut, out oversized);
                        if (timedOut || oversized) return false;
                        return !string.IsNullOrEmpty(response);
                    }
                }
            }
            catch
            {
                return false;
            }
        }
    }
}
