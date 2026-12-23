using System;
using System.Collections.Generic;
using System.IO;

namespace WinPilot
{
    public class PcConfigState
    {
        public bool Enabled = true;
        public bool BackgroundMode = true;
        public bool ZeroTurnTelemetry = false;
        public bool AllowHostShell = false;
        public bool HudEnabled = false;
        public string CursorMode = "snappy";
        public bool SelfHealSynonyms = true;
        public bool SelfHealOcr = true;
        public bool GlobalSummonEnabled = false;
    }

    public static class PcConfig
    {
        private static readonly object _lock = new object();
        private static PcConfigState _cached = new PcConfigState();
        private static DateTime _lastCheckUtc = DateTime.MinValue;
        private static DateTime _lastFileMtimeUtc = DateTime.MinValue;

        public static string GetConfigPath()
        {
            string envDir = Environment.GetEnvironmentVariable("AGY_STUDIO_USER_DATA");
            if (string.IsNullOrEmpty(envDir))
            {
                envDir = Environment.GetEnvironmentVariable("RUDEX_USER_DATA_DIR");
            }
            if (!string.IsNullOrEmpty(envDir))
            {
                return Path.Combine(envDir.Trim(), "rudex_pc_config.json");
            }
            string appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
            return Path.Combine(Path.Combine(appData, "Antigravity"), "rudex_pc_config.json");
        }

        public static PcConfigState Current
        {
            get
            {
                DateTime now = DateTime.UtcNow;
                lock (_lock)
                {
                    if ((now - _lastCheckUtc).TotalMilliseconds < 800.0)
                    {
                        return _cached;
                    }
                    _lastCheckUtc = now;
                }

                try
                {
                    string p = GetConfigPath();
                    if (!File.Exists(p))
                    {
                        PcConfigState defState = new PcConfigState();
                        lock (_lock)
                        {
                            _cached = defState;
                            _lastFileMtimeUtc = DateTime.MinValue;
                        }
                        if (defState.HudEnabled)
                        {
                            SyncHudIfEnabled(defState);
                        }
                        return defState;
                    }

                    DateTime mtime = File.GetLastWriteTimeUtc(p);
                    lock (_lock)
                    {
                        if (mtime == _lastFileMtimeUtc && _cached != null)
                        {
                            return _cached;
                        }
                    }

                    string raw = File.ReadAllText(p, System.Text.Encoding.UTF8);
                    Dictionary<string, object> obj = JsonLite.ParseObject(raw);
                    PcConfigState next = new PcConfigState();
                    if (obj != null)
                    {
                        next.Enabled = JsonLite.GetBool(obj, "enabled", true);
                        next.BackgroundMode = true; // Always background-first without stealing mouse
                        next.ZeroTurnTelemetry = JsonLite.GetBool(obj, "zeroTurnTelemetry", false);
                        next.AllowHostShell = JsonLite.GetBool(obj, "allowHostShell", false);
                        next.HudEnabled = false; // Visual HUD overlay permanently disabled
                        string cm = (JsonLite.GetStr(obj, "cursorMode", "snappy") ?? "snappy").ToLowerInvariant();
                        next.CursorMode = (cm == "snappy" || cm == "human" || cm == "turbo") ? cm : "snappy";
                        next.SelfHealSynonyms = JsonLite.GetBool(obj, "selfHealSynonyms", true);
                        next.SelfHealOcr = JsonLite.GetBool(obj, "selfHealOcr", true);
                        next.GlobalSummonEnabled = false;
                    }

                    if (next.HudEnabled)
                    {
                        SyncHudIfEnabled(next);
                    }
                    lock (_lock)
                    {
                        _cached = next;
                        _lastFileMtimeUtc = mtime;
                    }
                    return next;
                }
                catch
                {
                    return _cached;
                }
            }
        }

        [System.Runtime.CompilerServices.MethodImpl(System.Runtime.CompilerServices.MethodImplOptions.NoInlining)]
        private static void SyncHudIfEnabled(PcConfigState state)
        {
            LiveHudOverlay.HudEnabled = state.Enabled && state.HudEnabled;
            LiveHudOverlay.SyncConfig(state);
        }
    }
}
