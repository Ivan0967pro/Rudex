using System;
using System.Collections.Generic;
using System.IO;
using System.Text;

namespace WinPilot
{
    public static class McpServer
    {
        private static string ReadMcpMessage(Stream stdinStream, Encoding utf8NoBom, ref bool useContentLengthFraming)
        {
            while (true)
            {
                string line = ReadAsciiOrUtf8Line(stdinStream, utf8NoBom);
                if (line == null) return null;
                string trimmed = line.Trim();
                if (trimmed.Length == 0) continue;
                bool isHeader =
                    trimmed.StartsWith("Content-Length:", StringComparison.OrdinalIgnoreCase) ||
                    trimmed.StartsWith("Content-Type:", StringComparison.OrdinalIgnoreCase);
                if (isHeader)
                {
                    useContentLengthFraming = true;
                    int contentLen = -1;
                    bool validLen = false;
                    string hdrLine = trimmed;
                    while (true)
                    {
                        if (hdrLine.StartsWith("Content-Length:", StringComparison.OrdinalIgnoreCase))
                        {
                            string numStr = hdrLine.Substring("Content-Length:".Length).Trim();
                            validLen = int.TryParse(numStr, out contentLen) && contentLen >= 0 && contentLen <= 16 * 1024 * 1024;
                        }
                        string nextHdr = ReadAsciiOrUtf8Line(stdinStream, utf8NoBom);
                        if (nextHdr == null) return null;
                        hdrLine = nextHdr.Trim();
                        if (hdrLine.Length == 0) break;
                    }
                    if (!validLen || contentLen <= 0) continue;
                    byte[] body = new byte[contentLen];
                    int readTotal = 0;
                    while (readTotal < contentLen)
                    {
                        int n = stdinStream.Read(body, readTotal, contentLen - readTotal);
                        if (n <= 0) break;
                        readTotal += n;
                    }
                    if (readTotal < contentLen) return null;
                    return utf8NoBom.GetString(body, 0, readTotal);
                }
                return trimmed;
            }
        }

        private static string ReadAsciiOrUtf8Line(Stream s, Encoding enc)
        {
            List<byte> buf = new List<byte>(256);
            while (true)
            {
                int b = s.ReadByte();
                if (b < 0)
                {
                    if (buf.Count == 0) return null;
                    break;
                }
                if (b == '\n') break;
                if (b != '\r') buf.Add((byte)b);
            }
            return enc.GetString(buf.ToArray());
        }

        public static int Run()
        {
            UTF8Encoding utf8NoBom = new UTF8Encoding(false);
            CommandRouter router = new CommandRouter();
            router.InitRuntimeIfConfigured();
            Stream stdinStream = Console.OpenStandardInput();
            Stream stdoutStream = Console.OpenStandardOutput();
            bool useContentLengthFraming = false;
            bool lastAllowHostShell = PcConfig.Current.AllowHostShell;
            bool initialized = false;

            string line;
            try
            {
            while ((line = ReadMcpMessage(stdinStream, utf8NoBom, ref useContentLengthFraming)) != null)
            {
                if (string.IsNullOrWhiteSpace(line)) continue;
                Dictionary<string, object> msg = null;
                object id = null;
                bool hasIdKey = false;
                try
                {
                    msg = JsonLite.ParseObject(line);
                    if (msg == null)
                    {
                        WriteError(stdoutStream, utf8NoBom, useContentLengthFraming, null, -32700, "Parse error: invalid JSON");
                        continue;
                    }
                    hasIdKey = msg.TryGetValue("id", out id);
                    string method = JsonLite.GetStr(msg, "method", "");

                    // Emit notifications/tools/list_changed if allowHostShell changed live between calls
                    bool curAllowHostShell = PcConfig.Current.AllowHostShell;
                    if (initialized && curAllowHostShell != lastAllowHostShell)
                    {
                        lastAllowHostShell = curAllowHostShell;
                        WriteNotification(stdoutStream, utf8NoBom, useContentLengthFraming, "notifications/tools/list_changed");
                    }

                    // JSON-RPC 2.0 notifications omit "id" (or use notifications/* with null id) and must NOT receive a response
                    if (!hasIdKey || (id == null && method.StartsWith("notifications/", StringComparison.Ordinal)))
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
                        toolsCap["listChanged"] = true;
                        Dictionary<string, object> caps = new Dictionary<string, object>();
                        caps["tools"] = toolsCap;

                        Dictionary<string, object> result = new Dictionary<string, object>();
                        result["protocolVersion"] = reqProto;
                        result["capabilities"] = caps;
                        result["serverInfo"] = serverInfo;
                        result["instructions"] = BuildServerInstructions();
                        initialized = true;
                        lastAllowHostShell = PcConfig.Current.AllowHostShell;
                        WriteResponse(stdoutStream, utf8NoBom, useContentLengthFraming, id, result);
                    }
                    else if (method == "ping")
                    {
                        WriteResponse(stdoutStream, utf8NoBom, useContentLengthFraming, id, new Dictionary<string, object>());
                    }
                    else if (method == "tools/list")
                    {
                        Dictionary<string, object> result = new Dictionary<string, object>();
                        result["tools"] = BuildToolSchemas();
                        WriteResponse(stdoutStream, utf8NoBom, useContentLengthFraming, id, result);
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
                        WriteResponse(stdoutStream, utf8NoBom, useContentLengthFraming, id, callResult);
                    }
                    else
                    {
                        if (hasIdKey)
                        {
                            WriteError(stdoutStream, utf8NoBom, useContentLengthFraming, id, -32601, "Method not found: " + method);
                        }
                    }
                }
                catch (Exception ex)
                {
                    if (hasIdKey)
                    {
                        WriteError(stdoutStream, utf8NoBom, useContentLengthFraming, id, -32603, ex.Message);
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

        private static void WriteFramed(Stream stdoutStream, Encoding utf8NoBom, bool useContentLength, string json)
        {
            byte[] payload = utf8NoBom.GetBytes(json);
            if (useContentLength)
            {
                byte[] header = Encoding.ASCII.GetBytes("Content-Length: " + payload.Length.ToString() + "\r\n\r\n");
                stdoutStream.Write(header, 0, header.Length);
                stdoutStream.Write(payload, 0, payload.Length);
            }
            else
            {
                stdoutStream.Write(payload, 0, payload.Length);
                stdoutStream.WriteByte((byte)'\n');
            }
            stdoutStream.Flush();
        }

        private static void WriteResponse(Stream stdoutStream, Encoding utf8NoBom, bool useContentLength, object id, object result)
        {
            Dictionary<string, object> resp = new Dictionary<string, object>();
            resp["jsonrpc"] = "2.0";
            resp["id"] = id;
            resp["result"] = result;
            WriteFramed(stdoutStream, utf8NoBom, useContentLength, JsonLite.Serialize(resp));
        }

        private static void WriteNotification(Stream stdoutStream, Encoding utf8NoBom, bool useContentLength, string method)
        {
            Dictionary<string, object> notif = new Dictionary<string, object>();
            notif["jsonrpc"] = "2.0";
            notif["method"] = method;
            WriteFramed(stdoutStream, utf8NoBom, useContentLength, JsonLite.Serialize(notif));
        }

        private static void WriteError(Stream stdoutStream, Encoding utf8NoBom, bool useContentLength, object id, int code, string message)
        {
            Dictionary<string, object> err = new Dictionary<string, object>();
            err["code"] = code;
            err["message"] = message;
            Dictionary<string, object> resp = new Dictionary<string, object>();
            resp["jsonrpc"] = "2.0";
            resp["id"] = id;
            resp["error"] = err;
            WriteFramed(stdoutStream, utf8NoBom, useContentLength, JsonLite.Serialize(resp));
        }

        private static string BuildServerInstructions()
        {
            return "Rudex PC v7.2 (Windows, zero-hijack background-first). Supplement ONLY for desktop apps/games, OS state (windows/processes/audio/clipboard/monitors), MS Paint/desktop editors, and live verification/E2E testing of local desktop GUI apps. Never replace native CLI/code/browser/image-generator/custom-animation workflows. Keep background:true (default) for zero mouse/focus steal; pass background:false with hwnd/window only when unfocused Electron/Canvas/game input requires foreground focus.";
        }

        private static List<object> BuildToolSchemas()
        {
            List<object> tools = new List<object>();

            tools.Add(Tool("desktop_run",
                "Execute a semicolon-separated Windows GUI DSL script with optional post-action verify (`after`). Strictly background-first (UIA3 + Win32 PostMessage, zero physical mouse/focus hijack) unless `background: false`. Verbs: switch \"app\"; open <app|url>; click_name \"Label\"; click_id <id>; click_ocr \"Text\"; click x y; double_click x y; right_click x y; type \"text\" [clear] [enter]; keys \"text\" [enter]; hotkey <key>; scroll <dy>; scroll_into_view <id>; fill_dialog \"<path>\"; goto \"url\"; new_tab \"url\"; explorer <path>; select_file <path>; media <play|pause|next|prev|mute|unmute|vol_up|vol_down>; volume <0..100>; mute <on|off|toggle>; clip_get; clip_set \"txt\"; wait \"win\" [ms]; wait_ocr \"text\" [ms]; wait_settle [ms].",
                Props(
                    Prop("script", "string", "Semicolon-separated DSL script, e.g. switch \"notepad\"; type \"hello\" enter"),
                    Prop("window", "string", "Optional window title/process to bind before running script"),
                    Prop("hwnd", "integer", "Optional exact window handle to bind before running script"),
                    Prop("background", "boolean", "Default true: background-only UIA3/PostMessage with zero cursor/focus hijack. Set false only if foreground physical input is explicitly required."),
                    Prop("after", "string", "Optional post-action verify: none (default) | observe | colors | ocr | som | scan | screenshot | diff | snapshot"),
                    Prop("after_wait_ms", "integer", "Max wait_visual_change ms before after-verify"),
                    Prop("compact_trace", "boolean", "Return compact summary + data step outputs (default true)")
                ), new string[] { "script" }));

            tools.Add(Tool("desktop_observe",
                "Observe a Windows desktop window (works on covered/background windows without stealing focus), screen region, or OS state. Views: `uia` (default, UIA3 element tree with [1..N] IDs), `ocr` (WinRT RU/EN text with [O1..On]), `screenshot` (JPEG + coord_scale when scaled), `crop` (1:1 region), `context` (active window, Explorer, Chrome CDP ready, clipboard), `snapshot`, `clipboard` (full text, files, image PNG), `audio` (master volume %, muted), `system` (battery, RAM, CPU, disks, monitors).",
                Props(
                    Prop("view", "string", "uia (default) | ocr | screenshot | crop | context | snapshot | clipboard | audio | system"),
                    Prop("window", "string", "Window title or process substring (supports RU/EN aliases)"),
                    Prop("hwnd", "integer", "Exact window handle"),
                    Prop("mode", "string", "For uia: all | interactive_only"),
                    Prop("filter", "string", "Optional substring filter on element Name/Type/Value"),
                    Prop("diff", "boolean", "For uia: return only changed elements since last observe"),
                    Prop("sample_colors", "boolean", "For uia: sample element background coarse color tag"),
                    Prop("max_elements", "integer", "Max elements to return (default 150)"),
                    Prop("lang", "string", "For ocr: ru (default) | en-US"),
                    Prop("x", "integer", "Region X (for ocr/crop)"),
                    Prop("y", "integer", "Region Y (for ocr/crop)"),
                    Prop("width", "integer", "Region width (for ocr/crop)"),
                    Prop("height", "integer", "Region height (for ocr/crop)"),
                    Prop("full_screen", "boolean", "For screenshot: capture full virtual desktop"),
                    Prop("som", "boolean", "For screenshot: overlay Set-of-Mark badges (default false)"),
                    Prop("grid", "boolean", "For screenshot/crop: overlay coordinate grid (default false)"),
                    Prop("grid_step", "integer", "For crop: optional coordinate grid step in px (default 0 = off)"),
                    Prop("inline", "boolean", "For screenshot/crop: attach base64 JPEG inline (default false)")
                ), null));

            tools.Add(Tool("desktop_windows",
                "Manage Windows desktop windows, apps, processes, monitors, clipboard, and system audio cleanly in the background.",
                Props(
                    Prop("action", "string", "list (default) | find_app | launch | processes | kill_process | focus | minimize | maximize | restore | close | move | snap | monitors | clipboard | audio"),
                    Prop("window", "string", "Substring of window title or process name"),
                    Prop("hwnd", "integer", "Exact window handle"),
                    Prop("pid", "integer", "Process ID (for kill_process)"),
                    Prop("target", "string", "App/game name (auto-resolves Start Menu, Steam & launchers), exe path, URL, or process name"),
                    Prop("args", "string", "Optional launch arguments"),
                    Prop("limit", "integer", "Max items for find_app/processes"),
                    Prop("x", "integer", "Window X position (for move)"),
                    Prop("y", "integer", "Window Y position (for move)"),
                    Prop("width", "integer", "Window width in px (for move)"),
                    Prop("height", "integer", "Window height in px (for move)"),
                    Prop("position", "string", "For snap: left | right | top | bottom | top_left | top_right | bottom_left | bottom_right | center | maximize"),
                    Prop("side", "string", "Alias for position on snap"),
                    Prop("monitor", "integer", "Optional 0-based monitor index (for snap)"),
                    Prop("volume", "integer", "Master volume percent 0..100 (for audio)"),
                    Prop("mute", "boolean", "Mute state true/false (for audio)"),
                    Prop("toggle_mute", "boolean", "Toggle master mute state (for audio)"),
                    Prop("text", "string", "Clipboard text to set (for clipboard)"),
                    Prop("clear", "boolean", "Clear clipboard contents (for clipboard)"),
                    PropArray("files", "string", "Clipboard file paths to set (for clipboard)"),
                    Prop("background", "boolean", "Keep focus on user's current window without stealing focus (default true)"),
                    Prop("background_style", "string", "When background=true on launch: behind (default) | minimized")
                ), null));

            tools.Add(Tool("desktop_paint",
                "MS Paint & desktop graphics editor controller (Windows): render an image onto Paint canvas (action='paint'), open quietly in Paint or target_app (Krita/Photoshop/GIMP/Paint.NET/Clip Studio) (action='open'), feathered region replacement / layer blend (action='composite'), or vector primitives (action='draw'). Use only for MS Paint / desktop graphics apps or compositing.",
                Props(
                    Prop("action", "string", "paint (default) | composite | preview | status | open | draw | inspect | clear | setup"),
                    Prop("mode", "string", "auto (default: background) | background (zero mouse hijack) | live_strokes (physical cursor)"),
                    Prop("image_path", "string", "Input/overlay image path (or base layer when action='draw' & clear=false)"),
                    Prop("base_image_path", "string", "Frozen untouched base PNG for surgical regional edits or layer stacking"),
                    PropArray("layers", "object", "For composite: [{image_path, blend_mode?: normal|multiply|darken|screen, opacity?: 1..100, region?: [x,y,w,h], feather?, mask_shape?, x?, y?, width?, height?}]"),
                    PropArray("region", "number", "Surgical edit box [x,y,w,h] in px or 0..1 fractions; outside stays identical to base_image_path"),
                    Prop("feather", "number", "Soft feather radius in px (default 18 when region is set)"),
                    Prop("mask_shape", "string", "rounded (default) | ellipse | rect"),
                    Prop("blend_mode", "string", "normal (default) | multiply | darken | screen"),
                    Prop("target_app", "string", "Editor to open result in instead of MS Paint (krita, photoshop, gimp, paintdotnet, clipstudio, or exe path)"),
                    Prop("output_path", "string", "Optional output PNG path"),
                    Prop("background_color", "string", "Canvas hex color when clear=true (e.g. '#FAF7F2')"),
                    Prop("finish", "string", "For draw: clean (default) | hand_drawn | painterly"),
                    Prop("style", "string", "For paint / painterly finish: masterpiece (default) | pure_color | sketch"),
                    Prop("detail", "string", "high (default) | ultra | normal"),
                    Prop("palette_size", "integer", "CIELAB palette size (12..96, default 56)"),
                    Prop("width", "integer", "Canvas width in background draw mode (default 1280)"),
                    Prop("height", "integer", "Canvas height in background draw mode (default 760)"),
                    Prop("open_in_paint", "boolean", "Open finished PNG quietly in MS Paint / target_app (default true)"),
                    Prop("async", "string", "auto (default) | true | false"),
                    Prop("clear", "boolean", "Clear canvas before draw (default true; pass false with image_path for delta edits)"),
                    Prop("tool", "string", "For setup/draw: ink | curve | bezier | svg_path | airbrush | blush | hatch | ellipse | circle | arc | rect | polygon | heart | star | gradient | brush | pencil | fill | eraser"),
                    Prop("size", "integer", "Stroke/brush size in px (1..80)"),
                    Prop("opacity", "integer", "Opacity % (1..100)"),
                    Prop("hex", "string", "Hex color '#RRGGBB' or '#AARRGGBB'"),
                    Prop("commands_file", "string", "Path to .json file containing commands array [...] or {\"commands\":[...]} (recommended for 10+ draw commands)"),
                    Prop("commands_json", "string", "JSON string of commands array [...]"),
                    PropArray("commands", "object", "Small batch of draw commands: [{tool, color?, fill?, stroke?, size?, opacity?, taper?, jitter?, points?, d?, x?, y?, cx?, cy?, rx?, ry?, r?, w?, h?, angle?, start_angle?, sweep_angle?, spacing?, from?, to?, kind?, closed?, flip_x?, mirror_x?}]")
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
