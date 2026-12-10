using System;
using System.Collections.Generic;
using System.Globalization;
using System.Reflection;
using System.Text;

[assembly: AssemblyTitle("rudex-pc")]
[assembly: AssemblyDescription("Rudex PC Desktop Automation Engine")]
[assembly: AssemblyProduct("Rudex PC Engine")]
[assembly: AssemblyVersion("6.3.0.0")]
[assembly: AssemblyFileVersion("6.3.0.0")]
[assembly: AssemblyInformationalVersion("6.3.0")]

namespace WinPilot
{
    public static class Program
    {
        [MTAThread]
        public static int Main(string[] args)
        {
            NativeWin32.InitDpiAwareness();
            try { Console.OutputEncoding = new UTF8Encoding(false); } catch { }
            CleanupStaleOldBinaries();

            if (args == null || args.Length == 0)
            {
                PrintHelp();
                return 0;
            }

            string first = args[0];
            if (first == "--mcp")
                return McpServer.Run();

            if (first == "--daemon")
                return PipeDaemon.RunServer();

            if (first == "--stop-daemon")
            {
                try
                {
                    Console.WriteLine(PipeDaemon.SendRequest("__shutdown", null));
                    return 0;
                }
                catch (Exception ex)
                {
                    Dictionary<string, object> err = new Dictionary<string, object>();
                    err["ok"] = false;
                    err["error"] = ex.Message;
                    Console.WriteLine(JsonLite.Serialize(err));
                    return 1;
                }
            }

            if (first == "--help" || first == "-h")
            {
                PrintHelp();
                return 0;
            }

            bool direct = false;
            int offset = 0;
            if (first == "--direct")
            {
                direct = true;
                offset = 1;
            }

            if (args.Length <= offset)
            {
                PrintHelp();
                return 1;
            }

            string tool = NormalizeToolName(args[offset]);
            string outFile = null;
            Dictionary<string, object> toolArgs = ParseCliArgs(args, offset + 1, out outFile);

            if (direct)
            {
                CommandRouter router = new CommandRouter();
                try
                {
                    Dictionary<string, object> res = router.Execute(tool, toolArgs);
                    string serialized = JsonLite.Serialize(res);
                    if (!string.IsNullOrEmpty(outFile))
                    {
                        if (!TryWriteOutFile(outFile, serialized)) return 1;
                    }
                    else
                    {
                        Console.WriteLine(serialized);
                    }
                    return JsonLite.GetBool(res, "ok", false) ? 0 : 1;
                }
                finally
                {
                    try { InputEngine.ReleaseAllHeldKeys(); } catch { }
                }
            }
            else
            {
                string resp;
                try
                {
                    resp = PipeDaemon.SendRequest(tool, toolArgs);
                }
                catch (Exception ex)
                {
                    Dictionary<string, object> err = new Dictionary<string, object>();
                    err["ok"] = false;
                    err["error"] = ex.Message;
                    resp = JsonLite.Serialize(err);
                }
                if (!string.IsNullOrEmpty(outFile))
                {
                    if (!TryWriteOutFile(outFile, resp)) return 1;
                }
                else
                {
                    Console.WriteLine(resp);
                }
                Dictionary<string, object> parsed = JsonLite.ParseObject(resp);
                return JsonLite.GetBool(parsed, "ok", false) ? 0 : 1;
            }
        }

        private static bool TryWriteOutFile(string outFile, string content)
        {
            try
            {
                System.IO.File.WriteAllText(outFile, content, new UTF8Encoding(false));
                return true;
            }
            catch (Exception ex)
            {
                try { Console.Error.WriteLine("[rudex-pc] Failed to write --out-file '" + outFile + "': " + ex.Message); } catch { }
                return false;
            }
        }

        private static void CleanupStaleOldBinaries()
        {
            // Sweep leftover *.old* files created by live Windows binary swaps (install.js rename-aside on EBUSY/EPERM).
            try
            {
                string selfPath = null;
                try { selfPath = Assembly.GetExecutingAssembly().Location; } catch { selfPath = null; }
                string dir = !string.IsNullOrEmpty(selfPath)
                    ? System.IO.Path.GetDirectoryName(selfPath)
                    : AppDomain.CurrentDomain.BaseDirectory;
                if (string.IsNullOrEmpty(dir) || !System.IO.Directory.Exists(dir)) return;
                string[] stale = System.IO.Directory.GetFiles(dir, "*.old*");
                for (int i = 0; i < stale.Length; i++)
                {
                    string f = stale[i];
                    if (!string.IsNullOrEmpty(selfPath) &&
                        string.Equals(f, selfPath, StringComparison.OrdinalIgnoreCase))
                        continue;
                    string name = System.IO.Path.GetFileName(f);
                    if (string.IsNullOrEmpty(name)) continue;
                    bool isKnown = name.StartsWith("rudex-pc", StringComparison.OrdinalIgnoreCase) ||
                                   name.StartsWith("Interop.UIAutomationClient", StringComparison.OrdinalIgnoreCase);
                    if (!isKnown) continue;
                    try { System.IO.File.Delete(f); } catch { }
                }
            }
            catch { }
        }

        private static string NormalizeToolName(string name)
        {
            string n = name.ToLowerInvariant().Replace('-', '_');
            if (n.StartsWith("desktop_", StringComparison.Ordinal)) return n;
            return "desktop_" + n;
        }

        private static Dictionary<string, object> ParseCliArgs(string[] args, int start, out string outFile)
        {
            outFile = null;
            if (start >= args.Length) return new Dictionary<string, object>();
            string maybeJson = args[start].Trim();
            if (maybeJson == "--stdin")
            {
                using (System.IO.StreamReader sr = new System.IO.StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false)))
                {
                    string stdinJson = sr.ReadToEnd();
                    Dictionary<string, object> parsedStdin = JsonLite.ParseObject(stdinJson);
                    if (parsedStdin != null) return parsedStdin;
                }
            }
            if (maybeJson == "--req-file" && start + 1 < args.Length)
            {
                string reqFile = args[start + 1];
                for (int k = start + 2; k < args.Length - 1; k++)
                {
                    if (args[k] == "--out-file") { outFile = args[k + 1]; break; }
                }
                if (System.IO.File.Exists(reqFile))
                {
                    string fileJson = System.IO.File.ReadAllText(reqFile, new UTF8Encoding(false));
                    Dictionary<string, object> parsedFile = JsonLite.ParseObject(fileJson);
                    if (parsedFile != null) return parsedFile;
                }
                return new Dictionary<string, object>();
            }
            if (maybeJson.StartsWith("{", StringComparison.Ordinal))
            {
                Dictionary<string, object> parsed = JsonLite.ParseObject(maybeJson);
                if (parsed != null) return parsed;
            }

            Dictionary<string, object> map = new Dictionary<string, object>(StringComparer.Ordinal);
            for (int i = start; i < args.Length; i++)
            {
                string a = args[i];
                if (!a.StartsWith("--", StringComparison.Ordinal)) continue;
                string key = a.Substring(2).Replace('-', '_');
                if (i + 1 < args.Length && !args[i + 1].StartsWith("--", StringComparison.Ordinal))
                {
                    string val = args[++i];
                    long lv;
                    bool bv;
                    if (val == "true" || val == "false")
                    {
                        bool.TryParse(val, out bv);
                        map[key] = bv;
                    }
                    else if (long.TryParse(val, NumberStyles.Integer, CultureInfo.InvariantCulture, out lv))
                    {
                        map[key] = lv;
                    }
                    else
                    {
                        map[key] = val;
                    }
                }
                else
                {
                    map[key] = true;
                }
            }
            return map;
        }

        private static void PrintHelp()
        {
            Console.WriteLine("Rudex PC Desktop Automation Engine v6.3.0");
            Console.WriteLine("Usage:");
            Console.WriteLine("  rudex-pc.exe --mcp                  Run MCP JSON-RPC 2.0 stdio server");
            Console.WriteLine("  rudex-pc.exe --daemon               Run warm Named Pipe daemon");
            Console.WriteLine("  rudex-pc.exe --stop-daemon          Stop running daemon");
            Console.WriteLine("  rudex-pc.exe [--direct] <tool> [json | --flag val ...]");
            Console.WriteLine("Tools: run, observe, windows, paint, status");
        }
    }
}
