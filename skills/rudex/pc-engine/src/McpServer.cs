using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Text;

namespace WinPilot
{
    public static class McpServer
    {
        private const int MaxMessageBytes = 16 * 1024 * 1024;
        private const int MaxDrainBytes = 32 * 1024 * 1024;
        private const string ServerVersion = "6.3.0";
        private const string DefaultProtocolVersion = "2024-11-05";

        internal static bool IsAllowedMcpTool(string name)
        {
            return name == "desktop_run" ||
                   name == "desktop_observe" ||
                   name == "desktop_windows" ||
                   name == "desktop_paint" ||
                   name == "desktop_shell";
        }

        private static string NegotiateProtocolVersion(Dictionary<string, object> initParams)
        {
            if (initParams == null || !initParams.ContainsKey("protocolVersion"))
                return DefaultProtocolVersion;
            object rawObj = initParams["protocolVersion"];
            string reqProto = rawObj as string;
            if (string.IsNullOrWhiteSpace(reqProto))
                return DefaultProtocolVersion;
            reqProto = reqProto.Trim();
            if (reqProto == "2024-11-05" || reqProto == "2025-03-26" || reqProto == "2025-06-18" || reqProto == "2025-11-25")
                return reqProto;
            return "2025-06-18";
        }

        private static bool DrainBytes(Stream s, long count)
        {
            if (count > MaxDrainBytes) return false;
            byte[] discard = new byte[8192];
            long remaining = count;
            while (remaining > 0)
            {
                int chunk = remaining > discard.Length ? discard.Length : (int)remaining;
                int n = s.Read(discard, 0, chunk);
                if (n <= 0) return false;
                remaining -= n;
            }
            return true;
        }

        private static string ReadMcpMessage(Stream stdinStream, Encoding utf8NoBom, ref bool useContentLengthFraming, out bool oversized, out bool fatalFraming)
        {
            oversized = false;
            fatalFraming = false;
            while (true)
            {
                bool lineTooLong;
                bool lineDrainExceeded;
                string line = ReadAsciiOrUtf8Line(stdinStream, utf8NoBom, out lineTooLong, out lineDrainExceeded);
                if (line == null) return null;
                if (lineTooLong || lineDrainExceeded)
                {
                    oversized = true;
                    if (lineDrainExceeded) fatalFraming = true;
                    return "";
                }
                string trimmed = line.Trim();
                if (trimmed.Length == 0) continue;
                bool isHeader =
                    trimmed.StartsWith("Content-Length:", StringComparison.OrdinalIgnoreCase) ||
                    trimmed.StartsWith("Content-Type:", StringComparison.OrdinalIgnoreCase);
                if (isHeader)
                {
                    useContentLengthFraming = true;
                    long contentLen = -1;
                    bool hasLen = false;
                    bool seenContentLength = false;
                    bool invalidContentLength = false;
                    bool hdrOversized = false;
                    string hdrLine = trimmed;
                    while (true)
                    {
                        if (hdrLine.StartsWith("Content-Length:", StringComparison.OrdinalIgnoreCase))
                        {
                            string numStr = hdrLine.Substring("Content-Length:".Length).Trim();
                            long parsedLen;
                            if (seenContentLength)
                            {
                                invalidContentLength = true;
                                contentLen = -1;
                                hasLen = false;
                            }
                            else
                            {
                                seenContentLength = true;
                                if (long.TryParse(numStr, NumberStyles.None, CultureInfo.InvariantCulture, out parsedLen) && parsedLen >= 0)
                                {
                                    contentLen = parsedLen;
                                    hasLen = true;
                                }
                                else
                                {
                                    invalidContentLength = true;
                                    contentLen = -1;
                                    hasLen = false;
                                }
                            }
                        }
                        bool nextTooLong;
                        bool nextDrainExceeded;
                        string nextHdr = ReadAsciiOrUtf8Line(stdinStream, utf8NoBom, out nextTooLong, out nextDrainExceeded);
                        if (nextHdr == null) return null;
                        if (nextDrainExceeded)
                        {
                            oversized = true;
                            fatalFraming = true;
                            return "";
                        }
                        if (nextTooLong) { hdrOversized = true; continue; }
                        hdrLine = nextHdr.Trim();
                        if (hdrLine.Length == 0) break;
                    }
                    if (invalidContentLength)
                    {
                        fatalFraming = true;
                        return "";
                    }
                    if (!hasLen || contentLen <= 0)
                    {
                        if (hdrOversized) { oversized = true; return ""; }
                        continue;
                    }
                    if (contentLen > MaxMessageBytes)
                    {
                        oversized = true;
                        if (contentLen > MaxDrainBytes || !DrainBytes(stdinStream, contentLen))
                        {
                            fatalFraming = true;
                        }
                        return "";
                    }
                    int lenInt = (int)contentLen;
                    byte[] body = new byte[lenInt];
                    int readTotal = 0;
                    while (readTotal < lenInt)
                    {
                        int n = stdinStream.Read(body, readTotal, lenInt - readTotal);
                        if (n <= 0) break;
                        readTotal += n;
                    }
                    if (readTotal < lenInt) return null;
                    if (hdrOversized) { oversized = true; return ""; }
                    return utf8NoBom.GetString(body, 0, readTotal);
                }
                return trimmed;
            }
        }

        private static readonly object _schemaCacheLock = new object();
        private static List<object> _cachedSchemasStandard;
        private static List<object> _cachedSchemasWithShell;

        private static string ReadAsciiOrUtf8Line(Stream s, Encoding enc, out bool oversized, out bool drainExceeded)
        {
            oversized = false;
            drainExceeded = false;
            long discarded = 0;
            long totalRead = 0;
            using (MemoryStream buf = new MemoryStream(256))
            {
                while (true)
                {
                    int b = s.ReadByte();
                    if (b < 0)
                    {
                        if (buf.Length == 0 && !oversized) return null;
                        break;
                    }
                    if (b == '\n') break;
                    totalRead++;
                    if (oversized)
                    {
                        discarded++;
                        if (discarded > MaxDrainBytes)
                        {
                            drainExceeded = true;
                            return "";
                        }
                        continue;
                    }
                    if (totalRead > (long)MaxMessageBytes + (long)MaxDrainBytes)
                    {
                        oversized = true;
                        drainExceeded = true;
                        buf.SetLength(0);
                        return "";
                    }
                    if (b != '\r')
                    {
                        if (buf.Length >= MaxMessageBytes)
                        {
                            oversized = true;
                            discarded = 1;
                            buf.SetLength(0);
                        }
                        else
                        {
                            buf.WriteByte((byte)b);
                        }
                    }
                }
                return oversized ? "" : enc.GetString(buf.GetBuffer(), 0, (int)buf.Length);
            }
        }

        public static int Run()
        {
            UTF8Encoding utf8NoBom = new UTF8Encoding(false);
            CommandRouter router = new CommandRouter();
            router.InitRuntimeIfConfigured();
            Stream stdinStream = new BufferedStream(Console.OpenStandardInput(), 65536);
            Stream stdoutStream = new BufferedStream(Console.OpenStandardOutput(), 65536);
            bool useContentLengthFraming = false;
            bool lastAllowHostShell = PcConfig.Current.AllowHostShell;
            bool initialized = false;

            string line;
            bool msgOversized;
            bool fatalFraming;
            try
            {
            while ((line = ReadMcpMessage(stdinStream, utf8NoBom, ref useContentLengthFraming, out msgOversized, out fatalFraming)) != null)
            {
                if (msgOversized)
                {
                    WriteError(stdoutStream, utf8NoBom, useContentLengthFraming, null, -32600, "Invalid Request: message exceeds 16 MiB limit");
                    if (fatalFraming) break;
                    continue;
                }
                if (fatalFraming)
                {
                    WriteError(stdoutStream, utf8NoBom, useContentLengthFraming, null, -32600, "Invalid Request: invalid or duplicate Content-Length header");
                    break;
                }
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
                    if (msg.ContainsKey("jsonrpc") && JsonLite.GetStr(msg, "jsonrpc", "") != "2.0")
                    {
                        if (hasIdKey)
                            WriteError(stdoutStream, utf8NoBom, useContentLengthFraming, id, -32600, "Invalid Request: jsonrpc must be \"2.0\"");
                        continue;
                    }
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
                        string reqProto = NegotiateProtocolVersion(initParams);

                        Dictionary<string, object> serverInfo = new Dictionary<string, object>();
                        serverInfo["name"] = "rudex-pc";
                        serverInfo["version"] = ServerVersion;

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

                        Dictionary<string, object> execRes;
                        if (!IsAllowedMcpTool(name))
                        {
                            execRes = new Dictionary<string, object>();
                            execRes["ok"] = false;
                            execRes["error"] = "Unknown or disabled MCP tool: " + name + " (allowed: desktop_run, desktop_observe, desktop_windows, desktop_paint" + (PcConfig.Current.AllowHostShell ? ", desktop_shell" : "") + ")";
                        }
                        else
                        {
                            execRes = router.Execute(name, args);
                        }
                        bool ok = JsonLite.GetBool(execRes, "ok", false);
                        List<KeyValuePair<string, string>> inlineImages = new List<KeyValuePair<string, string>>();
                        ExtractInlineImagesRecursive(execRes, inlineImages, 0);

                        List<object> content = new List<object>();
                        Dictionary<string, object> textItem = new Dictionary<string, object>();
                        textItem["type"] = "text";
                        string textJson = JsonLite.Serialize(execRes);
                        textItem["text"] = textJson;
                        content.Add(textItem);

                        int estCap = textJson.Length + 512;
                        for (int imgIdx = 0; imgIdx < inlineImages.Count; imgIdx++)
                        {
                            string b64 = inlineImages[imgIdx].Key;
                            string mime = inlineImages[imgIdx].Value;
                            Dictionary<string, object> imgItem = new Dictionary<string, object>();
                            imgItem["type"] = "image";
                            imgItem["data"] = b64;
                            imgItem["mimeType"] = string.IsNullOrEmpty(mime) ? "image/jpeg" : mime;
                            content.Add(imgItem);
                            estCap += b64.Length + 128;
                        }

                        Dictionary<string, object> callResult = new Dictionary<string, object>();
                        callResult["content"] = content;
                        callResult["isError"] = !ok;
                        WriteResponse(stdoutStream, utf8NoBom, useContentLengthFraming, id, callResult, estCap);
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
                try { InputEngine.ReleaseAllHeldKeys(); } catch { }
                try { ShellSessionManager.KillAllSessions(); } catch { }
                try { router.StopRadar(); } catch { }
                if (PcConfig.Current.HudEnabled) { try { HideHudIfLoaded(); } catch { } }
            }
            return 0;
        }

        [System.Runtime.CompilerServices.MethodImpl(System.Runtime.CompilerServices.MethodImplOptions.NoInlining)]
        private static void HideHudIfLoaded()
        {
            LiveHudOverlay.Hide();
        }

        private static void WriteFramed(Stream stdoutStream, Encoding utf8NoBom, bool useContentLength, string json)
        {
            byte[] payload = utf8NoBom.GetBytes(json);
            if (useContentLength)
            {
                byte[] header = Encoding.ASCII.GetBytes("Content-Length: " + payload.Length.ToString(System.Globalization.CultureInfo.InvariantCulture) + "\r\n\r\n");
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
            WriteResponse(stdoutStream, utf8NoBom, useContentLength, id, result, 4096);
        }

        private static void WriteResponse(Stream stdoutStream, Encoding utf8NoBom, bool useContentLength, object id, object result, int initialCapacity)
        {
            Dictionary<string, object> resp = new Dictionary<string, object>();
            resp["jsonrpc"] = "2.0";
            resp["id"] = id;
            resp["result"] = result;
            WriteFramed(stdoutStream, utf8NoBom, useContentLength, JsonLite.Serialize(resp, initialCapacity));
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
            return "Rudex PC v6.3.0 (Windows, zero-hijack background-first). Supplement ONLY for desktop apps/games, OS state, MS Paint/editors, and live local GUI E2E verification — never replace native CLI/code/browser/image-generator/animation tools. " +
                   "Fast loop: (1) Call desktop_observe() once (format defaults to 'compact': e1 Btn Save 420,180) with short semantic @eN refs (~25-35% fewer bytes); " +
                   "(2) Bind hwnd and batch actions + expect_text/expect_element with timeout in ONE desktop_run, after:'observe' for fresh UI. Use wait_settle only for visual checks; timed_out is not success. Never replay completed steps after after_error. " +
                   "(3) Re-check screenshots with only_if_changed:true (plus since_hash/frame_hash) to skip redundant JPEG encoding; inline defaults to true on screenshot/crop (1 call, no extra read_file turn; pass inline:false to write temp disk file only); " +
                   "(4) Use annotated:true (SoM e1/e2 badges), zoom_rect:[x,y,w,h], max_width/quality, or coord_space:'norm1000'|'image' only when visual precision is required. " +
                   "Keep background:true (default); pass background:false with hwnd/window for modifier hotkeys (Ctrl+S/C/L), drag, move, hold, or unfocused Electron/Canvas/game/mirrored phone windows that ignore background input.";
        }

        private static List<object> BuildToolSchemas()
        {
            bool allowShell = PcConfig.Current.AllowHostShell;
            lock (_schemaCacheLock)
            {
                if (allowShell && _cachedSchemasWithShell != null) return _cachedSchemasWithShell;
                if (!allowShell && _cachedSchemasStandard != null) return _cachedSchemasStandard;
            }
            List<object> tools = new List<object>();

            tools.Add(Tool("desktop_run",
                "Execute a batched Windows GUI script (DSL `script` or JSON `actions`) with optional post-action verify (`after`). Background-first (UIA3 semantic patterns + Win32 PostMessage, zero cursor/focus hijack) unless `background: false`. Supports short `@eN` refs (`click @e12`, `dblclick @e12`, `rclick @e12`, `hover @e12`, `type @e12 \"text\"`, `focus @e12`, `toggle @e12`, `select @e12`, `read @e12`, `drag @e1 @e2`, `scroll @e5 -3`), adaptive `wait_change [ms]`, atomic assertions (`expect_text \"Saved\" [ms]`, `expect_element \"Submit\" [ms]`, `expect_window \"Notepad\" [ms]`), multi-space `coord_space`, and top-3 fuzzy recovery `@eN` suggestions on miss. Legacy verbs: switch, open, click_name, click_id, click_ocr, click, type, keys, hotkey, scroll, scroll_into_view, fill_dialog, goto, new_tab, explorer, select_file, media, volume, mute, clip_get, clip_set, wait, wait_ocr, wait_settle, wait_text_gone.",
                Props(
                    Prop("script", "string", "Semicolon-separated DSL, e.g. click @e3; expect_text \"Properties\" 1500. For a visual-only check use wait_settle 2000."),
                    PropArray("actions", "object", "For live use one {op:click_exact,name:button,before:priorLabel} with live_expect or a single click/scroll. Batch: [{op, ref?, id?, name?, text?, x?, y?, x2?, y2?, delta_y?, timeout_ms?, coord_space?}]"),
                    Prop("window", "string", "Optional window title/process to bind before running"),
                    Prop("hwnd", "integer", "Optional exact window handle to bind before running"),
                    PropEnum("coord_space", "Coordinate space for raw x/y: screen (default) | window | image | norm1000", "screen", "window", "image", "norm1000"),
                    Prop("background", "boolean", "Default true: background-only UIA3/PostMessage with zero cursor/focus hijack. Set false only if foreground physical input is explicitly required."),
                    PropEnum("after", "Use live for a single background click/scroll with exact hwnd: event-driven fresh UIA. Check live_status; event alone is not success. Other modes default to none.", "none", "live", "observe", "colors", "ocr", "som", "scan", "screenshot", "diff", "snapshot"),
                    Prop("inline", "boolean", "For after='screenshot'/'som': attach base64 JPEG inline (default true)"),
                    PropEnum("format", "For after=observe, compact returns short refs and coordinates (default full)", "compact", "full"),
                    Prop("live_expect", "string", "after=live: optional exact UI name expected after click, max 240 chars. Never repeat an unconfirmed action."),
                    Prop("after_wait_ms", "integer", "Visual wait before after-verify. Terminal waits and successful same-window text/element name assertions skip the implicit delay."),
                    Prop("only_if_changed", "boolean", "For after=screenshot, omit similar images (dHash distance <= 2). Not proof of success."),
                    Prop("since_hash", "string", "Prior screenshot frame_hash for only_if_changed, same window"),
                    Prop("max_width", "integer", "For after=screenshot, max width (inline default 768)"),
                    Prop("quality", "integer", "For after=screenshot, JPEG 20-100 (inline default 55)"),
                    Prop("save_to_disk", "boolean", "For after=screenshot/som, also save inline image to disk (default false)"),
                    Prop("compact_trace", "boolean", "Return compact summary + data step outputs (default true)")
                ), null,
                Annotations("Run Desktop Actions", false, true, false, true)));

            tools.Add(Tool("desktop_observe",
                "Observe a Windows desktop window (works on covered/background windows without stealing focus), screen region, or OS state. Assigns short sequential `@e1`/`e1` refs per HWND snapshot and computes 64-bit perceptual `frame_hash` (dHash) on screenshots. Views: `uia` (default), `ocr` (WinRT RU/EN text with O1..On), `screenshot` (JPEG + frame_hash + scale), `crop` (1:1 region), `context`, `snapshot`, `clipboard`, `audio`, `system`.",
                Props(
                    PropEnum("view", "uia (default) | ocr | screenshot | crop | context | snapshot | clipboard | audio | system", "uia", "ocr", "screenshot", "crop", "context", "snapshot", "clipboard", "audio", "system"),
                    Prop("window", "string", "Window title or process substring (supports RU/EN aliases)"),
                    Prop("hwnd", "integer", "Exact window handle"),
                    Prop("mode", "string", "For uia: all | interactive_only"),
                    PropEnum("format", "For uia: compact (default; e1 Btn Save 420,180) | full", "compact", "full"),
                    Prop("filter", "string", "Optional substring filter on element Name/Type/Value"),
                    Prop("diff", "boolean", "For uia: return only changed elements since last observe"),
                    Prop("fresh", "boolean", "For uia: bypass short 300ms UIA cache and force live tree walk (default false)"),
                    Prop("engine", "string", "For uia: auto (default) | uia3 | win32"),
                    Prop("auto_ocr_fallback", "boolean", "For uia: run WinRT OCR automatically when interactive_count < 4 (default true)"),
                    Prop("sample_colors", "boolean", "For uia: sample element background coarse color tag"),
                    Prop("max_elements", "integer", "Max elements to return (default 150)"),
                    Prop("lang", "string", "For ocr: ru (default) | en-US"),
                    Prop("include_items", "boolean", "For ocr: include structured items array with rects alongside dsl (default false)"),
                    Prop("x", "integer", "Region X (for ocr/crop)"),
                    Prop("y", "integer", "Region Y (for ocr/crop)"),
                    Prop("width", "integer", "Region width (for ocr/crop)"),
                    Prop("height", "integer", "Region height (for ocr/crop)"),
                    PropArray("zoom_rect", "number", "Native full-detail region inspection [x, y, w, h] (also accepts {x,y,w,h}); returns crop + origin metadata"),
                    Prop("full_screen", "boolean", "For screenshot: capture full virtual desktop"),
                    Prop("max_width", "integer", "For screenshot: max output width in px (default 1280)"),
                    Prop("quality", "integer", "For screenshot: JPEG quality 20..100 (default 78)"),
                    Prop("som", "boolean", "For screenshot: overlay Set-of-Mark e1/e2 badges (default false)"),
                    Prop("annotated", "boolean", "Alias for som=true: draw collision-free numbered e1/e2 pill badges & boxes on screenshot (default false)"),
                    Prop("only_if_changed", "boolean", "For screenshot: skip JPEG encode & return {changed:false, frame_hash} when dHash Hamming distance <= 2 (default false)"),
                    Prop("since_hash", "string", "Optional previous 16-hex 64-bit dHash to compare against when only_if_changed=true"),
                    Prop("grid", "boolean", "For screenshot/crop: overlay coordinate grid (default false)"),
                    Prop("grid_step", "integer", "For crop: optional coordinate grid step in px (default 0 = off)"),
                    Prop("path", "string", "For screenshot/crop: optional output path inside TEMP (.png/.jpg/.jpeg); implies save_to_disk:true"),
                    Prop("inline", "boolean", "For screenshot/crop: attach base64 JPEG inline in 1 call (default true; skips temp disk write unless save_to_disk:true or path set)"),
                    Prop("save_to_disk", "boolean", "For screenshot/crop: force writing temp file even when inline:true (default: false when inline:true, true when inline:false)"),
                    Prop("save_image", "boolean", "For clipboard: save clipboard image to deduplicated temp PNG (default true; set false for instant metadata only)")
                ), null,
                Annotations("Observe Desktop Window / OS", true, false, true, false)));

            tools.Add(Tool("desktop_windows",
                "Manage Windows desktop windows, apps, processes, monitors, clipboard, and system audio cleanly in the background.",
                Props(
                    PropEnum("action", "list (default) | find_app | launch | processes | kill_process | focus | minimize | maximize | restore | close | move | snap | monitors | clipboard | audio", "list", "find_app", "launch", "processes", "kill_process", "focus", "minimize", "maximize", "restore", "close", "move", "snap", "monitors", "clipboard", "audio"),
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
                    PropEnum("background_style", "When background=true on launch: behind (default) | minimized", "behind", "minimized")
                ), null,
                Annotations("Manage Desktop Windows & Apps", false, true, false, true)));

            tools.Add(Tool("desktop_paint",
                "MS Paint & desktop graphics editor controller (Windows): render an image onto Paint canvas (action='paint'), open quietly in Paint or target_app (Krita/Photoshop/GIMP/Paint.NET/Clip Studio) (action='open'), feathered region replacement / layer blend (action='composite'), or vector primitives (action='draw'). Use only for MS Paint / desktop graphics apps or compositing.",
                Props(
                    PropEnum("action", "paint (default) | composite | preview | status | open | draw | inspect | clear | setup", "paint", "composite", "preview", "status", "open", "draw", "inspect", "clear", "setup"),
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
                    Prop("tool", "string", "For setup/draw: ink | curve | bezier | svg_path | airbrush | blush | hatch | ellipse | circle | arc | rect | polygon | shape | heart | star | gradient | brush | pencil | fill | eraser"),
                    Prop("size", "integer", "Stroke/brush size in px (1..80)"),
                    Prop("opacity", "integer", "Opacity % (1..100)"),
                    Prop("hex", "string", "Hex color '#RRGGBB' or '#AARRGGBB'"),
                    Prop("commands_file", "string", "Path to .json file containing commands array [...] or {\"commands\":[...]} (recommended for 10+ draw commands)"),
                    Prop("commands_json", "string", "JSON string of commands array [...]"),
                    PropArray("commands", "object", "Small batch of draw commands: [{tool, color?, fill?, stroke?, size?, opacity?, taper?, jitter?, points?, d?, x?, y?, cx?, cy?, rx?, ry?, r?, w?, h?, angle?, start_angle?, sweep_angle?, spacing?, from?, to?, kind?, closed?, flip_x?, mirror_x?}]")
                ), null,
                Annotations("Desktop Paint & Layer Compositor", false, true, false, true)));

            if (allowShell)
            {
                tools.Add(Tool("desktop_shell",
                    "Unsandboxed opt-in persistent Windows Host Shell (only exposed when allowHostShell is explicitly enabled in Rudex PC settings).",
                    Props(
                        Prop("command", "string", "PowerShell/CMD command to run"),
                        Prop("action", "string", "exec (default) | start | interact | read | list | kill"),
                        Prop("session", "string", "Session ID (default 'default')"),
                        Prop("input", "string", "Input line for action='interact'"),
                        Prop("cwd", "string", "Optional working directory"),
                        Prop("timeout_ms", "integer", "Timeout in ms (default 15000)")
                    ), null,
                    Annotations("Windows Host Shell", false, true, false, true)));
            }

            lock (_schemaCacheLock)
            {
                if (allowShell) _cachedSchemasWithShell = tools;
                else _cachedSchemasStandard = tools;
            }
            return tools;
        }

        private static Dictionary<string, object> Annotations(string title, bool readOnly, bool destructive, bool idempotent, bool openWorld)
        {
            Dictionary<string, object> a = new Dictionary<string, object>();
            a["title"] = title;
            a["readOnlyHint"] = readOnly;
            a["destructiveHint"] = destructive;
            a["idempotentHint"] = idempotent;
            a["openWorldHint"] = openWorld;
            return a;
        }

        private static Dictionary<string, object> Tool(string name, string desc, Dictionary<string, object> props, string[] req, Dictionary<string, object> annotations)
        {
            Dictionary<string, object> schema = new Dictionary<string, object>();
            schema["type"] = "object";
            schema["properties"] = props;
            if (req != null && req.Length > 0) schema["required"] = req;

            Dictionary<string, object> t = new Dictionary<string, object>();
            t["name"] = name;
            t["description"] = desc;
            t["inputSchema"] = schema;
            if (annotations != null) t["annotations"] = annotations;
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

        private static void ExtractInlineImagesRecursive(object node, List<KeyValuePair<string, string>> images, int depth)
        {
            if (node == null || depth > 12) return;
            Dictionary<string, object> dict = node as Dictionary<string, object>;
            if (dict != null)
            {
                string b64 = JsonLite.GetStr(dict, "_inline_image_base64", null);
                string mime = JsonLite.GetStr(dict, "_inline_image_mime", "image/jpeg");
                if (dict.ContainsKey("_inline_image_base64")) dict.Remove("_inline_image_base64");
                if (dict.ContainsKey("_inline_image_mime")) dict.Remove("_inline_image_mime");
                if (!string.IsNullOrEmpty(b64))
                {
                    images.Add(new KeyValuePair<string, string>(b64, string.IsNullOrEmpty(mime) ? "image/jpeg" : mime));
                }
                List<object> vals = new List<object>(dict.Values);
                for (int i = 0; i < vals.Count; i++) ExtractInlineImagesRecursive(vals[i], images, depth + 1);
                return;
            }
            System.Collections.IList list = node as System.Collections.IList;
            if (list != null)
            {
                for (int i = 0; i < list.Count; i++) ExtractInlineImagesRecursive(list[i], images, depth + 1);
            }
        }

        private static KeyValuePair<string, object> PropEnum(string name, string desc, params string[] values)
        {
            Dictionary<string, object> p = new Dictionary<string, object>();
            p["type"] = "string";
            p["enum"] = values;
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
