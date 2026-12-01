using System;
using System.Collections.Generic;
using System.IO;
using System.Text;

namespace WinPilot
{
    public static class McpServer
    {
        public static int Run()
        {
            UTF8Encoding utf8NoBom = new UTF8Encoding(false);
            CommandRouter router = new CommandRouter();
            router.InitRuntimeIfConfigured();
            TextReader stdin = new StreamReader(Console.OpenStandardInput(), utf8NoBom);
            TextWriter stdout = new StreamWriter(Console.OpenStandardOutput(), utf8NoBom);

            string line;
            try
            {
            while ((line = stdin.ReadLine()) != null)
            {
                if (string.IsNullOrWhiteSpace(line)) continue;
                Dictionary<string, object> msg = null;
                object id = null;
                try
                {
                    msg = JsonLite.ParseObject(line);
                    if (msg == null) continue;
                    msg.TryGetValue("id", out id);
                    string method = JsonLite.GetStr(msg, "method", "");

                    // Notifications have no id or start with notifications/
                    if (id == null && method.StartsWith("notifications/", StringComparison.Ordinal))
                        continue;

                    if (method == "initialize")
                    {
                        Dictionary<string, object> initParams = msg.ContainsKey("params")
                            ? (msg["params"] as Dictionary<string, object>)
                            : null;
                        string reqProto = JsonLite.GetStr(initParams, "protocolVersion", "2024-11-05");
                        if (string.IsNullOrEmpty(reqProto)) reqProto = "2024-11-05";

                        Dictionary<string, object> serverInfo = new Dictionary<string, object>();
                        serverInfo["name"] = "rudex-pc";
                        serverInfo["version"] = "7.2.0";

                        Dictionary<string, object> toolsCap = new Dictionary<string, object>();
                        Dictionary<string, object> caps = new Dictionary<string, object>();
                        caps["tools"] = toolsCap;

                        Dictionary<string, object> result = new Dictionary<string, object>();
                        result["protocolVersion"] = reqProto;
                        result["capabilities"] = caps;
                        result["serverInfo"] = serverInfo;
                        result["instructions"] = BuildServerInstructions();
                        WriteResponse(stdout, id, result);
                    }
                    else if (method == "ping")
                    {
                        WriteResponse(stdout, id, new Dictionary<string, object>());
                    }
                    else if (method == "tools/list")
                    {
                        Dictionary<string, object> result = new Dictionary<string, object>();
                        result["tools"] = BuildToolSchemas();
                        WriteResponse(stdout, id, result);
                    }
                    else if (method == "tools/call")
                    {
                        Dictionary<string, object> p = msg.ContainsKey("params")
                            ? (msg["params"] as Dictionary<string, object>)
                            : null;
                        string name = JsonLite.GetStr(p, "name", "");
                        Dictionary<string, object> args = (p != null && p.ContainsKey("arguments"))
                            ? (p["arguments"] as Dictionary<string, object>)
                            : null;
                        if (args == null) args = new Dictionary<string, object>();

                        Dictionary<string, object> execRes = router.Execute(name, args);
                        bool ok = JsonLite.GetBool(execRes, "ok", false);
                        string inlineB64 = JsonLite.GetStr(execRes, "_inline_image_base64", null);
                        if (execRes.ContainsKey("_inline_image_base64")) execRes.Remove("_inline_image_base64");

                        List<object> content = new List<object>();
                        Dictionary<string, object> textItem = new Dictionary<string, object>();
                        textItem["type"] = "text";
                        textItem["text"] = JsonLite.Serialize(execRes);
                        content.Add(textItem);

                        if (!string.IsNullOrEmpty(inlineB64))
                        {
                            Dictionary<string, object> imgItem = new Dictionary<string, object>();
                            imgItem["type"] = "image";
                            imgItem["data"] = inlineB64;
                            imgItem["mimeType"] = "image/jpeg";
                            content.Add(imgItem);
                        }

                        Dictionary<string, object> callResult = new Dictionary<string, object>();
                        callResult["content"] = content;
                        callResult["isError"] = !ok;
                        WriteResponse(stdout, id, callResult);
                    }
                    else
                    {
                        if (id != null)
                        {
                            WriteError(stdout, id, -32601, "Method not found: " + method);
                        }
                    }
                }
                catch (Exception ex)
                {
                    if (id != null)
                    {
                        WriteError(stdout, id, -32603, ex.Message);
                    }
                    else
                    {
                        Console.Error.WriteLine("[rudex-pc-mcp] " + ex.Message);
                    }
                }
            }
            }
            finally
            {
                try { ShellSessionManager.KillAllSessions(); } catch { }
                try { router.StopRadar(); } catch { }
                try { LiveHudOverlay.Hide(); } catch { }
            }
            return 0;
        }

        private static void WriteResponse(TextWriter stdout, object id, object result)
        {
            Dictionary<string, object> resp = new Dictionary<string, object>();
            resp["jsonrpc"] = "2.0";
            resp["id"] = id;
            resp["result"] = result;
            stdout.WriteLine(JsonLite.Serialize(resp));
            stdout.Flush();
        }

        private static void WriteError(TextWriter stdout, object id, int code, string message)
        {
            Dictionary<string, object> err = new Dictionary<string, object>();
            err["code"] = code;
            err["message"] = message;
            Dictionary<string, object> resp = new Dictionary<string, object>();
            resp["jsonrpc"] = "2.0";
            resp["id"] = id;
            resp["error"] = err;
            stdout.WriteLine(JsonLite.Serialize(resp));
            stdout.Flush();
        }

        private static string BuildServerInstructions()
        {
            return "Rudex PC Windows Desktop Automation v7.2 (Background-First — does NOT hijack user's physical mouse by default). Use ONLY when the user explicitly asks to interact with Windows desktop apps, GUI windows, processes, or MS Paint.\n" +
                   "- `desktop_run`: chained DSL (`switch`, `open`, `click_name`, `click_id`, `click_ocr`, `click x y`, `type`, `keys`, `hotkey`, `scroll`, `explorer`, `media`, `wait_settle`) with optional `background` (default from user config: true -> uses UIA3 + Win32 PostMessage without stealing cursor/focus; pass `background: false` only when foreground physical input is explicitly needed) and `after` verify.\n" +
                   "- `desktop_observe`: inspect ANY window (even covered/background via PrintWindow + UIA3) via `view` (`uia` default | `ocr` | `screenshot` | `crop` | `context` | `snapshot`).\n" +
                   "- `desktop_windows`: list windows/processes (`list`|`processes`|`kill_process`), or `launch`, `focus`, `minimize`, `maximize`, `restore`, `move`, `close`.\n" +
                   "- `desktop_paint`: draw or paint in Windows MS Paint. Default `mode: \"background\"` renders the full painterly/vector artwork off-screen and opens it directly in MS Paint with ZERO cursor hijack (~1s); pass `mode: \"live_strokes\"` only if the user explicitly wants to watch live physical mouse strokes.";
        }

        private static List<object> BuildToolSchemas()
        {
            List<object> tools = new List<object>();

            tools.Add(Tool("desktop_run",
                "Execute a semicolon-separated Windows GUI DSL script with optional post-action verification (`after`). Respects user's Background-First setting (UIA3 + Win32 PostMessage without stealing physical mouse) unless `background: false` is passed. Verbs: switch \"app\"; open <app|url>; click_name \"Label\"; click_id <id>; click_ocr \"Text\"; click x y; double_click x y; right_click x y; drag x1 y1 x2 y2; type \"text\" [clear] [enter]; keys \"text\" [enter]; hotkey Ctrl+L; scroll -8; goto \"url\"; new_tab \"url\"; explorer <path>; select_file <path>; media <play|pause|next|prev|mute|vol_up|vol_down>; wait \"win\" [ms]; wait_ocr \"text\" [ms]; wait_settle [ms]; hold Ctrl+W 1000; look dx dy [ms].",
                Props(
                    Prop("script", "string", "Semicolon-separated DSL script, e.g. switch \"notepad\"; type \"hello\" enter"),
                    Prop("background", "boolean", "If true (default when Background Mode is enabled), acts on target window via UIA3/PostMessage without stealing user's mouse or focus. Set false only if foreground physical cursor is explicitly required."),
                    Prop("after", "string", "Optional verification in same call: none (default) | observe | colors | ocr | som | scan | screenshot | diff | snapshot"),
                    Prop("after_wait_ms", "integer", "Max wait_visual_change ms before after-verify"),
                    Prop("compact_trace", "boolean", "Return compact summary stats (default true)")
                ), new string[] { "script" }));

            tools.Add(Tool("desktop_observe",
                "Observe a Windows desktop window (works even on background/unfocused windows without stealing focus) or screen region. Supports `view`: `uia` (default, fast UIA3 element tree with [1..N] IDs), `ocr` (WinRT RU/EN text with [O1..On] IDs), `screenshot` (JPEG with optional Set-of-Mark & grid), `crop` (1:1 zoomed region), `context` (active window, Explorer folders, clipboard), or `snapshot` (windows list + UIA + preview).",
                Props(
                    Prop("view", "string", "uia (default) | ocr | screenshot | crop | context | snapshot"),
                    Prop("window", "string", "Window title or process substring (supports RU/EN aliases)"),
                    Prop("hwnd", "integer", "Exact window handle"),
                    Prop("mode", "string", "For uia: all | interactive_only"),
                    Prop("filter", "string", "Optional substring filter on element Name/Type/Value"),
                    Prop("diff", "boolean", "For uia: return only changed elements since last observe"),
                    Prop("sample_colors", "boolean", "For uia: sample element background RGB hex"),
                    Prop("max_elements", "integer", "Max elements to return (default 150)"),
                    Prop("lang", "string", "For ocr: ru (default) | en-US"),
                    Prop("x", "integer", "Region X (for ocr/crop)"),
                    Prop("y", "integer", "Region Y (for ocr/crop)"),
                    Prop("width", "integer", "Region width (for ocr/crop)"),
                    Prop("height", "integer", "Region height (for ocr/crop)"),
                    Prop("full_screen", "boolean", "For screenshot: capture full virtual desktop"),
                    Prop("som", "boolean", "For screenshot: overlay Set-of-Mark badges"),
                    Prop("grid", "boolean", "For screenshot: overlay coordinate grid"),
                    Prop("inline", "boolean", "For screenshot: return inline JPEG image in MCP response")
                ), null));

            tools.Add(Tool("desktop_windows",
                "List visible Windows desktop windows or running processes, smart-find/launch installed apps, games & launchers (Start Menu, Programs, Registry, Steam, Minecraft/Prism/Modrinth aliases), focus/minimize/maximize/restore/move/close a window, or terminate a user process.",
                Props(
                    Prop("action", "string", "list (default) | find_app | launch | processes | kill_process | focus | minimize | maximize | restore | close | move"),
                    Prop("window", "string", "Substring of window title or process name"),
                    Prop("hwnd", "integer", "Exact window handle"),
                    Prop("pid", "integer", "Process ID (for kill_process)"),
                    Prop("target", "string", "App/game name (auto-resolves Start Menu, Steam & launchers e.g. 'Minecraft' -> Prism Launcher), executable path, URL, or process name"),
                    Prop("args", "string", "Optional launch arguments"),
                    Prop("limit", "integer", "Max items for find_app/processes"),
                    Prop("x", "integer", "Window X position (for action='move')"),
                    Prop("y", "integer", "Window Y position (for action='move')"),
                    Prop("width", "integer", "Window width in px (for action='move')"),
                    Prop("height", "integer", "Window height in px (for action='move')"),
                    Prop("background", "boolean", "When launching, keep focus on user's current window (e.g. Telegram) without stealing focus"),
                    Prop("background_style", "string", "When background=true on launch: behind (default, tucked behind user's active window and still UIA-clickable) | minimized (starts minimized)")
                ), null));

            tools.Add(Tool("desktop_paint",
                "Windows 11 Microsoft Paint controller: paint reference images, render previews, or execute vector strokes. In default `mode: \"background\"`, paints completely off-screen and opens the finished artwork in MS Paint without stealing user's mouse cursor! Use `mode: \"live_strokes\"` only if the user explicitly asks to watch physical cursor painting.",
                Props(
                    Prop("action", "string", "paint | status | preview | inspect | clear | setup | draw"),
                    Prop("mode", "string", "auto (default: background if Background Mode enabled) | background (zero mouse hijack, opens finished canvas in MS Paint) | live_strokes (physical animated cursor drawing)"),
                    Prop("image_path", "string", "Absolute path to reference image for paint/preview"),
                    Prop("style", "string", "masterpiece (default) | pure_color | sketch"),
                    Prop("detail", "string", "high (default) | ultra | normal"),
                    Prop("palette_size", "integer", "CIELAB K-Means++ palette size (12..96, default 56)"),
                    Prop("width", "integer", "Canvas width in background draw mode (default 1280)"),
                    Prop("height", "integer", "Canvas height in background draw mode (default 760)"),
                    Prop("open_in_paint", "boolean", "In background mode, open the finished artwork in Microsoft Paint (default true)"),
                    Prop("async", "string", "auto (default) | true | false"),
                    Prop("clear", "boolean", "Clear canvas before painting (default true for paint)"),
                    Prop("tool", "string", "For setup/draw: brush | pencil | fill | eraser"),
                    Prop("size", "integer", "Brush size in px (1..50)"),
                    Prop("opacity", "integer", "Brush opacity % (5..100)"),
                    Prop("hex", "string", "24-bit hex color e.g. '#F4A27E'"),
                    PropArray("commands", "object", "For draw: array of {tool?, color?, size?, opacity?, x?, y?, points?}")
                ), null));

            if (PcConfig.Current.AllowHostShell)
            {
                tools.Add(Tool("desktop_shell",
                    "Opt-in persistent Windows Host Shell (only exposed when allowHostShell is explicitly enabled in Rudex PC settings).",
                    Props(
                        Prop("command", "string", "PowerShell/CMD command to run"),
                        Prop("action", "string", "exec (default) | start | interact | read | list | kill"),
                        Prop("session", "string", "Session ID (default 'default')"),
                        Prop("input", "string", "Input line for action='interact'"),
                        Prop("cwd", "string", "Optional working directory"),
                        Prop("timeout_ms", "integer", "Timeout in ms (default 15000)")
                    ), null));
            }

            return tools;
        }

        private static Dictionary<string, object> Tool(string name, string desc, Dictionary<string, object> props, string[] req)
        {
            Dictionary<string, object> schema = new Dictionary<string, object>();
            schema["type"] = "object";
            schema["properties"] = props;
            if (req != null && req.Length > 0) schema["required"] = req;

            Dictionary<string, object> t = new Dictionary<string, object>();
            t["name"] = name;
            t["description"] = desc;
            t["inputSchema"] = schema;
            return t;
        }

        private static Dictionary<string, object> Props(params KeyValuePair<string, object>[] items)
        {
            Dictionary<string, object> d = new Dictionary<string, object>();
            for (int i = 0; i < items.Length; i++) d[items[i].Key] = items[i].Value;
            return d;
        }

        private static KeyValuePair<string, object> Prop(string name, string type, string desc)
        {
            Dictionary<string, object> p = new Dictionary<string, object>();
            p["type"] = type;
            p["description"] = desc;
            return new KeyValuePair<string, object>(name, p);
        }

        private static KeyValuePair<string, object> PropArray(string name, string itemType, string desc)
        {
            Dictionary<string, object> items = new Dictionary<string, object>();
            items["type"] = itemType;
            Dictionary<string, object> p = new Dictionary<string, object>();
            p["type"] = "array";
            p["items"] = items;
            p["description"] = desc;
            return new KeyValuePair<string, object>(name, p);
        }
    }
}
