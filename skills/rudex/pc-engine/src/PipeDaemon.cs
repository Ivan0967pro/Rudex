using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Pipes;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

namespace WinPilot
{
    public static class PipeDaemon
    {
        public static readonly string PipeName = "rudex_pc_v1_" + SanitizePipeToken(Environment.UserName);
        private static readonly TimeSpan IdleTimeout = TimeSpan.FromMinutes(15);

        private static string SanitizePipeToken(string raw)
        {
            if (string.IsNullOrEmpty(raw)) return "user";
            StringBuilder sb = new StringBuilder(raw.Length);
            for (int i = 0; i < raw.Length && sb.Length < 32; i++)
            {
                char c = raw[i];
                if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '_' || c == '-')
                    sb.Append(c);
            }
            return sb.Length > 0 ? sb.ToString() : "user";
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
            string lpCommandLine,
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
            string cmd = "\"" + exe + "\" --daemon";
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
            CommandRouter router = new CommandRouter();
            router.InitRuntimeIfConfigured();
            long lastActivityTicks = DateTime.UtcNow.Ticks;
            int stoppingFlag = 0;

            Thread watchdog = new Thread(delegate()
            {
                while (Volatile.Read(ref stoppingFlag) == 0)
                {
                    Thread.Sleep(5000);
                    long last = Interlocked.Read(ref lastActivityTicks);
                    if (DateTime.UtcNow - new DateTime(last, DateTimeKind.Utc) > IdleTimeout)
                    {
                        Volatile.Write(ref stoppingFlag, 1);
                        try
                        {
                            using (NamedPipeClientStream poke = new NamedPipeClientStream(".", PipeName, PipeDirection.InOut))
                            {
                                poke.Connect(200);
                            }
                        }
                        catch { }
                        break;
                    }
                }
            });
            watchdog.IsBackground = true;
            watchdog.Start();

            try
            {
                while (Volatile.Read(ref stoppingFlag) == 0)
                {
                    NamedPipeServerStream server = new NamedPipeServerStream(
                        PipeName,
                        PipeDirection.InOut,
                        NamedPipeServerStream.MaxAllowedServerInstances,
                        PipeTransmissionMode.Byte,
                        PipeOptions.Asynchronous);

                    try
                    {
                        server.WaitForConnection();
                        Interlocked.Exchange(ref lastActivityTicks, DateTime.UtcNow.Ticks);
                        if (Volatile.Read(ref stoppingFlag) != 0)
                        {
                            server.Dispose();
                            break;
                        }

                        // Handle client inline or on pool thread; serialize COM-friendly work cleanly
                        HandleClient(server, router, ref stoppingFlag, ref lastActivityTicks);
                    }
                    catch
                    {
                        try { server.Dispose(); } catch { }
                    }
                }
            }
            finally
            {
                Volatile.Write(ref stoppingFlag, 1);
                try { ShellSessionManager.KillAllSessions(); } catch { }
                try { router.StopRadar(); } catch { }
                try { LiveHudOverlay.Hide(); } catch { }
            }
            return 0;
        }

        private static void HandleClient(NamedPipeServerStream server, CommandRouter router, ref int stoppingFlag, ref long lastActivityTicks)
        {
            using (server)
            using (StreamReader reader = new StreamReader(server, new UTF8Encoding(false), false, 4096, true))
            using (StreamWriter writer = new StreamWriter(server, new UTF8Encoding(false), 4096, true))
            {
                writer.AutoFlush = true;
                string line = reader.ReadLine();
                Interlocked.Exchange(ref lastActivityTicks, DateTime.UtcNow.Ticks);
                if (string.IsNullOrEmpty(line)) return;

                Dictionary<string, object> req = JsonLite.ParseObject(line);
                string tool = JsonLite.GetStr(req, "tool", "");
                if (tool == "__shutdown")
                {
                    Volatile.Write(ref stoppingFlag, 1);
                    Dictionary<string, object> ack = new Dictionary<string, object>();
                    ack["ok"] = true;
                    ack["stopping"] = true;
                    writer.WriteLine(JsonLite.Serialize(ack));
                    return;
                }

                Dictionary<string, object> args = req != null && req.ContainsKey("args")
                    ? (req["args"] as Dictionary<string, object>)
                    : new Dictionary<string, object>();

                Dictionary<string, object> resp = router.Execute(tool, args);
                writer.WriteLine(JsonLite.Serialize(resp));
            }
        }

        public static string SendRequest(string tool, Dictionary<string, object> args)
        {
            Dictionary<string, object> req = new Dictionary<string, object>();
            req["tool"] = tool;
            req["args"] = args ?? new Dictionary<string, object>();
            string payload = JsonLite.Serialize(req);

            string resp;
            if (TryCallPipe(payload, 120, out resp)) return resp;

            // Spawn background daemon if not running
            if (tool == "__shutdown") return "{\"ok\":true,\"already_stopped\":true}";

            string exe = Assembly.GetExecutingAssembly().Location;
            SpawnDetachedDaemon(exe);

            Stopwatch sw = Stopwatch.StartNew();
            while (sw.ElapsedMilliseconds < 2500)
            {
                if (TryCallPipe(payload, 150, out resp)) return resp;
                Thread.Sleep(35);
            }
            throw new TimeoutException("Timed out waiting for rudex-pc daemon pipe");
        }

        private static bool TryCallPipe(string payload, int timeoutMs, out string response)
        {
            response = null;
            try
            {
                using (NamedPipeClientStream client = new NamedPipeClientStream(".", PipeName, PipeDirection.InOut))
                {
                    client.Connect(timeoutMs);
                    using (StreamWriter writer = new StreamWriter(client, new UTF8Encoding(false), 4096, true))
                    using (StreamReader reader = new StreamReader(client, new UTF8Encoding(false), false, 4096, true))
                    {
                        writer.AutoFlush = true;
                        writer.WriteLine(payload);
                        response = reader.ReadLine();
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
