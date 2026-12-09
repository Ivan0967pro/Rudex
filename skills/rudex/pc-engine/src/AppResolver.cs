using System;
using System.Collections.Generic;
using System.IO;
using System.Text.RegularExpressions;
using Microsoft.Win32;

namespace WinPilot
{
    public sealed class AppEntry
    {
        public string Name;
        public string Target;
        public string Args;
        public string Source;
        public string LowerName;
        public string CompactName;
    }

    public sealed class AppMatch
    {
        public AppEntry Entry;
        public int Score;
        public string MatchedTerm;
    }

    public static class AppResolver
    {
        private static readonly object _cacheLock = new object();
        private static List<AppEntry> _cachedEntries = null;
        private static DateTime _cacheAt = DateTime.MinValue;

        private static readonly HashSet<string> BuiltinTargets = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "notepad", "notepad.exe", "calc", "calc.exe", "mspaint", "mspaint.exe",
            "explorer", "explorer.exe", "cmd", "cmd.exe", "powershell", "powershell.exe",
            "pwsh", "pwsh.exe", "wt", "wt.exe", "taskmgr", "taskmgr.exe",
            "control", "control.exe", "snippingtool", "snippingtool.exe",
            "mstsc", "mstsc.exe", "regedit", "regedit.exe", "devmgmt.msc", "services.msc"
        };

        private static readonly Dictionary<string, string[]> AliasTable = BuildAliasTable();

        private static Dictionary<string, string[]> BuildAliasTable()
        {
            Dictionary<string, string[]> map = new Dictionary<string, string[]>(StringComparer.OrdinalIgnoreCase);

            string[] minecraftTerms = new string[]
            {
                "minecraft", "minecraft launcher", "prism launcher", "prismlauncher",
                "modrinth", "modrinth app", "multimc", "curseforge", "atlauncher",
                "gdlauncher", "sklauncher", "tlauncher", "lunar client", "badlion",
                "legacy launcher", "xmcl", "pollymc", "hmcl", "feather launcher"
            };
            AddAliases(map, new string[] { "minecraft", "mc", "майнкрафт", "майн", "майнкрафт лаунчер", "minecraft launcher" }, minecraftTerms);

            AddAliases(map, new string[] { "prism", "призм", "prism launcher", "призм лаунчер" }, new string[] { "prism launcher", "prismlauncher" });
            AddAliases(map, new string[] { "telegram", "tg", "телеграм", "телега", "тг" }, new string[] { "telegram", "telegram desktop", "ayugram", "kotatogram", "unigram" });
            AddAliases(map, new string[] { "discord", "ds", "дискорд", "дс" }, new string[] { "discord", "vesktop", "legcord", "vencord" });
            AddAliases(map, new string[] { "steam", "стим" }, new string[] { "steam" });
            AddAliases(map, new string[] { "epic", "epic games", "эпик", "эпик геймс" }, new string[] { "epic games launcher", "epicgameslauncher", "heroic" });
            AddAliases(map, new string[] { "chrome", "хром", "google chrome" }, new string[] { "google chrome", "chrome" });
            AddAliases(map, new string[] { "edge", "эдж", "microsoft edge" }, new string[] { "microsoft edge", "msedge" });
            AddAliases(map, new string[] { "firefox", "фаерфокс", "лиса" }, new string[] { "mozilla firefox", "firefox" });
            AddAliases(map, new string[] { "yandex", "яндекс", "яндекс браузер" }, new string[] { "yandex", "yandex browser" });
            AddAliases(map, new string[] { "browser", "браузер" }, new string[] { "google chrome", "chrome", "yandex", "microsoft edge", "firefox", "brave", "opera", "vivaldi", "arc" });
            AddAliases(map, new string[] { "spotify", "спотифай", "спотик" }, new string[] { "spotify" });
            AddAliases(map, new string[] { "vscode", "vs code", "вскод", "вс код", "код" }, new string[] { "visual studio code", "code" });
            AddAliases(map, new string[] { "obsidian", "обсидиан" }, new string[] { "obsidian" });
            AddAliases(map, new string[] { "obs", "обс" }, new string[] { "obs studio", "obs64", "obs" });
            AddAliases(map, new string[] { "paint", "пейнт", "пэйнт", "паинт", "ms paint" }, new string[] { "mspaint", "paint" });
            AddAliases(map, new string[] { "notepad", "блокнот" }, new string[] { "notepad", "notepad++" });
            AddAliases(map, new string[] { "calculator", "calc", "калькулятор" }, new string[] { "calc", "calculator" });
            AddAliases(map, new string[] { "explorer", "проводник", "файлы" }, new string[] { "explorer" });
            AddAliases(map, new string[] { "terminal", "терминал", "консоль" }, new string[] { "windows terminal", "wt", "powershell", "cmd" });
            AddAliases(map, new string[] { "photoshop", "фотошоп" }, new string[] { "adobe photoshop", "photoshop" });
            AddAliases(map, new string[] { "paintdotnet", "paint.net", "paintnet", "пейнтнет" }, new string[] { "paint.net", "paintdotnet" });
            AddAliases(map, new string[] { "krita", "крита" }, new string[] { "krita" });
            AddAliases(map, new string[] { "gimp", "гимп" }, new string[] { "gimp", "gimp-2.10", "gimp-3" });
            AddAliases(map, new string[] { "clipstudio", "clip studio", "clip studio paint", "csp" }, new string[] { "clip studio paint", "clipstudiopaint", "clip studio" });
            AddAliases(map, new string[] { "blender", "блендер" }, new string[] { "blender" });
            AddAliases(map, new string[] { "capcut", "капкат" }, new string[] { "capcut" });
            AddAliases(map, new string[] { "word", "ворд" }, new string[] { "microsoft word", "winword", "word" });
            AddAliases(map, new string[] { "excel", "эксель" }, new string[] { "microsoft excel", "excel" });
            AddAliases(map, new string[] { "cs2", "csgo", "кс", "кс2", "counter-strike" }, new string[] { "counter-strike 2", "counter-strike" });
            AddAliases(map, new string[] { "dota", "dota 2", "дота", "дота 2" }, new string[] { "dota 2" });
            AddAliases(map, new string[] { "roblox", "роблокс" }, new string[] { "roblox", "roblox player", "bloxstrap" });
            AddAliases(map, new string[] { "scrcpy", "android mirror" }, new string[] { "scrcpy" });
            AddAliases(map, new string[] { "phone link", "phonelink", "your phone", "связь с телефоном", "телефон" }, new string[] { "phone link", "phoneexperiencehost", "связь с телефоном" });
            AddAliases(map, new string[] { "whatsapp", "ватсап", "вотсап" }, new string[] { "whatsapp" });
            AddAliases(map, new string[] { "notion", "ноушн" }, new string[] { "notion" });
            AddAliases(map, new string[] { "slack", "слак" }, new string[] { "slack" });
            AddAliases(map, new string[] { "zoom", "зум" }, new string[] { "zoom", "zoom workplace" });
            AddAliases(map, new string[] { "vlc" }, new string[] { "vlc", "vlc media player" });
            AddAliases(map, new string[] { "teams", "тимс" }, new string[] { "microsoft teams", "teams" });
            AddAliases(map, new string[] { "antigravity", "антигравити" }, new string[] { "antigravity" });

            return map;
        }

        private static void AddAliases(Dictionary<string, string[]> map, string[] keys, string[] targets)
        {
            for (int i = 0; i < keys.Length; i++)
            {
                map[keys[i]] = targets;
            }
        }

        public static bool IsDirectLaunchTarget(string target)
        {
            if (string.IsNullOrWhiteSpace(target)) return false;
            string t = target.Trim().Trim('"');
            if (t.IndexOf("://", StringComparison.Ordinal) > 0) return true;
            if (t.StartsWith("ms-", StringComparison.OrdinalIgnoreCase) && t.IndexOf(':') > 0) return true;
            if (t.StartsWith("shell:", StringComparison.OrdinalIgnoreCase)) return true;
            if (BuiltinTargets.Contains(t)) return true;
            if (t.IndexOf('\\') >= 0 || t.IndexOf('/') >= 0 || (t.Length >= 2 && t[1] == ':'))
            {
                if (File.Exists(t) || Directory.Exists(t)) return true;
            }
            return false;
        }

        public static List<AppMatch> FindApps(string query, int limit, bool forceRefresh)
        {
            List<AppEntry> all = GetIndexedApps(forceRefresh);
            string q = (query ?? "").Trim();
            if (limit <= 0) limit = 10;
            if (limit > 50) limit = 50;

            List<AppMatch> results = new List<AppMatch>();
            if (string.IsNullOrEmpty(q))
            {
                for (int i = 0; i < all.Count && results.Count < limit; i++)
                {
                    AppMatch m = new AppMatch();
                    m.Entry = all[i];
                    m.Score = 50;
                    m.MatchedTerm = "";
                    results.Add(m);
                }
                return results;
            }

            string qLower = q.ToLowerInvariant();
            string qCompact = CompactStr(qLower);

            // Build ordered search terms: original query first, then alias expansions if any
            List<string> terms = new List<string>();
            terms.Add(qLower);

            string[] directAliases;
            if (AliasTable.TryGetValue(qLower, out directAliases))
            {
                for (int i = 0; i < directAliases.Length; i++)
                {
                    if (!terms.Contains(directAliases[i])) terms.Add(directAliases[i]);
                }
            }
            else
            {
                foreach (KeyValuePair<string, string[]> kv in AliasTable)
                {
                    if (kv.Key.Length >= 4 && (qLower.Contains(kv.Key) || kv.Key.Contains(qLower)))
                    {
                        for (int i = 0; i < kv.Value.Length; i++)
                        {
                            if (!terms.Contains(kv.Value[i])) terms.Add(kv.Value[i]);
                        }
                    }
                }
            }

            // Precompute compacted search terms once instead of inside all.Count inner loop
            string[] termCompacts = new string[terms.Count];
            for (int t = 0; t < terms.Count; t++) termCompacts[t] = CompactStr(terms[t]);

            // Also include individual meaningful tokens from query (length >= 3)
            string[] tokens = qLower.Split(new char[] { ' ', '-', '_', '.', '/' }, StringSplitOptions.RemoveEmptyEntries);

            for (int i = 0; i < all.Count; i++)
            {
                AppEntry e = all[i];
                int bestScore = 0;
                string bestTerm = "";

                for (int t = 0; t < terms.Count; t++)
                {
                    string term = terms[t];
                    bool isPrimary = (t == 0);
                    int s = ScoreEntry(e, term, termCompacts[t], isPrimary);
                    if (s > bestScore)
                    {
                        bestScore = s;
                        bestTerm = term;
                    }
                }

                // Multi-word partial overlap fallback
                if (bestScore == 0 && tokens.Length >= 2)
                {
                    int hits = 0;
                    for (int k = 0; k < tokens.Length; k++)
                    {
                        if (tokens[k].Length >= 3 && e.LowerName.Contains(tokens[k])) hits++;
                    }
                    if (hits > 0)
                    {
                        bestScore = 40 + (hits * 20) / tokens.Length;
                        bestTerm = qLower;
                    }
                }

                if (bestScore > 0)
                {
                    // Prefer Start Menu shortcuts & Steam games & direct Programs exe slightly
                    if (e.Source == "start_menu") bestScore += 6;
                    else if (e.Source == "steam") bestScore += 5;
                    else if (e.Source == "local_programs") bestScore += 4;
                    else if (e.Source == "app_paths") bestScore += 3;

                    AppMatch m = new AppMatch();
                    m.Entry = e;
                    m.Score = bestScore;
                    m.MatchedTerm = bestTerm;
                    results.Add(m);
                }
            }

            results.Sort(delegate (AppMatch a, AppMatch b)
            {
                int cmp = b.Score.CompareTo(a.Score);
                if (cmp != 0) return cmp;
                return string.Compare(a.Entry.Name, b.Entry.Name, StringComparison.OrdinalIgnoreCase);
            });

            if (results.Count > limit) results.RemoveRange(limit, results.Count - limit);
            return results;
        }

        public static AppMatch ResolveBest(string query)
        {
            List<AppMatch> matches = FindApps(query, 5, false);
            if (matches.Count > 0 && matches[0].Score >= 55)
            {
                return matches[0];
            }
            // Retry with fresh index once in case app was just installed (skip if index was just built <5s ago)
            bool recentlyIndexed;
            lock (_cacheLock)
            {
                recentlyIndexed = (_cachedEntries != null && (DateTime.UtcNow - _cacheAt).TotalSeconds < 5.0);
            }
            if (!recentlyIndexed)
            {
                matches = FindApps(query, 5, true);
                if (matches.Count > 0 && matches[0].Score >= 55)
                {
                    return matches[0];
                }
            }
            return null;
        }

        private static int ScoreEntry(AppEntry e, string term, string termCompact, bool isPrimary)
        {
            if (string.IsNullOrEmpty(term)) return 0;
            int baseBonus = isPrimary ? 10 : 0;

            if (e.LowerName == term || (!string.IsNullOrEmpty(termCompact) && e.CompactName == termCompact))
                return 95 + baseBonus;

            if (e.LowerName.StartsWith(term, StringComparison.Ordinal))
                return 84 + baseBonus;

            if (!string.IsNullOrEmpty(termCompact) && termCompact.Length >= 4 && e.CompactName.StartsWith(termCompact, StringComparison.Ordinal))
                return 80 + baseBonus;

            if (e.LowerName.Contains(term))
                return 74 + baseBonus;

            if (!string.IsNullOrEmpty(termCompact) && termCompact.Length >= 4 && e.CompactName.Contains(termCompact))
                return 68 + baseBonus;

            return 0;
        }

        private static List<AppEntry> GetIndexedApps(bool forceRefresh)
        {
            lock (_cacheLock)
            {
                if (!forceRefresh && _cachedEntries != null && (DateTime.UtcNow - _cacheAt).TotalSeconds < 300.0)
                {
                    return _cachedEntries;
                }
            }

            List<AppEntry> list = new List<AppEntry>();
            HashSet<string> seenKeys = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

            // 1. Start Menu shortcuts (Current User & All Users)
            string appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
            string commonStart = Environment.GetFolderPath(Environment.SpecialFolder.CommonStartMenu);
            if (!string.IsNullOrEmpty(appData))
                ScanShortcuts(Path.Combine(appData, @"Microsoft\Windows\Start Menu\Programs"), "start_menu", 4, list, seenKeys);
            if (!string.IsNullOrEmpty(commonStart))
                ScanShortcuts(Path.Combine(commonStart, "Programs"), "start_menu", 4, list, seenKeys);

            // 2. Desktop shortcuts
            string userDesktop = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
            string publicDesktop = Environment.GetFolderPath(Environment.SpecialFolder.CommonDesktopDirectory);
            if (!string.IsNullOrEmpty(userDesktop))
                ScanShortcuts(userDesktop, "desktop", 1, list, seenKeys);
            if (!string.IsNullOrEmpty(publicDesktop))
                ScanShortcuts(publicDesktop, "desktop", 1, list, seenKeys);

            // 3. %LOCALAPPDATA%\Programs\<App>\<*.exe> (VS Code, PrismLauncher, Obsidian, Antigravity, Python, etc.)
            string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            if (!string.IsNullOrEmpty(localAppData))
            {
                ScanProgramsDir(Path.Combine(localAppData, "Programs"), "local_programs", list, seenKeys);
                // Common per-user app folders in LocalAppData / AppData
                TryAddKnownExe(Path.Combine(localAppData, @"Discord\Update.exe"), "Discord", "--processStart Discord.exe", "local_programs", list, seenKeys);
                TryAddKnownExe(Path.Combine(localAppData, @"Modrinth App\Modrinth App.exe"), "Modrinth App", "", "local_programs", list, seenKeys);
            }
            if (!string.IsNullOrEmpty(appData))
            {
                TryAddKnownExe(Path.Combine(appData, @"Telegram Desktop\Telegram.exe"), "Telegram Desktop", "", "local_programs", list, seenKeys);
                TryAddKnownExe(Path.Combine(appData, @"Spotify\Spotify.exe"), "Spotify", "", "local_programs", list, seenKeys);
                TryAddKnownExe(Path.Combine(appData, @".tlauncher\TLauncher.exe"), "TLauncher", "", "local_programs", list, seenKeys);
            }

            // 4. Windows Registry App Paths
            ScanRegistryAppPaths(Registry.CurrentUser, list, seenKeys);
            ScanRegistryAppPaths(Registry.LocalMachine, list, seenKeys);

            // 5. Windows Registry Uninstall DisplayName + executable icon/location
            ScanRegistryUninstall(Registry.CurrentUser, @"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall", list, seenKeys);
            ScanRegistryUninstall(Registry.LocalMachine, @"SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall", list, seenKeys);
            ScanRegistryUninstall(Registry.LocalMachine, @"SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall", list, seenKeys);

            // 6. Installed Steam Games (reads appmanifest_*.acf -> steam://rungameid/<id>)
            ScanSteamGames(list, seenKeys);

            lock (_cacheLock)
            {
                _cachedEntries = list;
                _cacheAt = DateTime.UtcNow;
            }
            return list;
        }

        private static bool IsJunkName(string name)
        {
            if (string.IsNullOrWhiteSpace(name)) return true;
            string low = name.ToLowerInvariant();
            if (low.Contains("uninstall") || low.Contains("деинстал") || low.Contains("удалить") || low.Contains("удаление")) return true;
            if (low.Contains("support center") || low.Contains("readme") || low.Contains("help") || low.Contains("manual")) return true;
            if (low.Contains("documentation") || low.Contains("release notes") || low.Contains("website") || low.Contains("web site")) return true;
            if (low.Contains("crash") || low.Contains("updater") || low.Contains("unins000") || low.Contains("setup")) return true;
            if (low.Contains("redistributable") || low.Contains("runtime") || low.Contains("sdk")) return true;
            return false;
        }

        private static void AddEntry(string name, string target, string args, string source, List<AppEntry> list, HashSet<string> seenKeys)
        {
            if (string.IsNullOrWhiteSpace(name) || string.IsNullOrWhiteSpace(target)) return;
            string cleanName = name.Trim();
            if (IsJunkName(cleanName)) return;

            string key = CompactStr(cleanName.ToLowerInvariant()) + "|" + target.Trim().ToLowerInvariant();
            if (seenKeys.Contains(key)) return;
            seenKeys.Add(key);

            AppEntry e = new AppEntry();
            e.Name = cleanName;
            e.Target = target.Trim();
            e.Args = args ?? "";
            e.Source = source;
            e.LowerName = cleanName.ToLowerInvariant();
            e.CompactName = CompactStr(e.LowerName);
            list.Add(e);
        }

        private static void TryAddKnownExe(string exePath, string name, string args, string source, List<AppEntry> list, HashSet<string> seenKeys)
        {
            try
            {
                if (File.Exists(exePath))
                {
                    AddEntry(name, exePath, args, source, list, seenKeys);
                }
            }
            catch { }
        }

        private static void ScanShortcuts(string rootDir, string source, int maxDepth, List<AppEntry> list, HashSet<string> seenKeys)
        {
            if (!Directory.Exists(rootDir)) return;
            ScanShortcutsRecursive(rootDir, source, 0, maxDepth, list, seenKeys);
        }

        private static void ScanShortcutsRecursive(string dir, string source, int depth, int maxDepth, List<AppEntry> list, HashSet<string> seenKeys)
        {
            try
            {
                string[] files = Directory.GetFiles(dir, "*.lnk");
                for (int i = 0; i < files.Length; i++)
                {
                    string name = Path.GetFileNameWithoutExtension(files[i]);
                    AddEntry(name, files[i], "", source, list, seenKeys);
                }
                string[] urls = Directory.GetFiles(dir, "*.url");
                for (int i = 0; i < urls.Length; i++)
                {
                    string name = Path.GetFileNameWithoutExtension(urls[i]);
                    // Keep game .url shortcuts (e.g. Steam/Epic desktop shortcuts), skip Support/Help URLs
                    AddEntry(name, urls[i], "", source, list, seenKeys);
                }
            }
            catch { }

            if (depth >= maxDepth) return;
            try
            {
                string[] subdirs = Directory.GetDirectories(dir);
                for (int i = 0; i < subdirs.Length; i++)
                {
                    ScanShortcutsRecursive(subdirs[i], source, depth + 1, maxDepth, list, seenKeys);
                }
            }
            catch { }
        }

        private static void ScanProgramsDir(string rootDir, string source, List<AppEntry> list, HashSet<string> seenKeys)
        {
            if (!Directory.Exists(rootDir)) return;
            try
            {
                string[] subdirs = Directory.GetDirectories(rootDir);
                for (int i = 0; i < subdirs.Length; i++)
                {
                    string folderName = Path.GetFileName(subdirs[i]);
                    if (string.IsNullOrEmpty(folderName)) continue;
                    string[] exes;
                    try { exes = Directory.GetFiles(subdirs[i], "*.exe"); }
                    catch { continue; }

                    for (int j = 0; j < exes.Length; j++)
                    {
                        string baseName = Path.GetFileNameWithoutExtension(exes[j]);
                        if (IsJunkName(baseName)) continue;
                        if (baseName.IndexOf("elevate", StringComparison.OrdinalIgnoreCase) >= 0) continue;
                        if (baseName.IndexOf("helper", StringComparison.OrdinalIgnoreCase) >= 0) continue;
                        if (baseName.IndexOf("filelink", StringComparison.OrdinalIgnoreCase) >= 0) continue;
                        if (baseName.IndexOf("qtwebengine", StringComparison.OrdinalIgnoreCase) >= 0) continue;
                        if (baseName.IndexOf("service", StringComparison.OrdinalIgnoreCase) >= 0) continue;

                        string displayName = baseName;
                        if (CompactStr(folderName.ToLowerInvariant()) == CompactStr(baseName.ToLowerInvariant()))
                        {
                            displayName = folderName;
                        }
                        AddEntry(displayName, exes[j], "", source, list, seenKeys);
                    }
                }
            }
            catch { }
        }

        private static void ScanRegistryAppPaths(RegistryKey root, List<AppEntry> list, HashSet<string> seenKeys)
        {
            try
            {
                using (RegistryKey key = root.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths"))
                {
                    if (key == null) return;
                    string[] subNames = key.GetSubKeyNames();
                    for (int i = 0; i < subNames.Length; i++)
                    {
                        try
                        {
                            using (RegistryKey sub = key.OpenSubKey(subNames[i]))
                            {
                                if (sub == null) continue;
                                string val = sub.GetValue(null) as string;
                                if (string.IsNullOrWhiteSpace(val)) continue;
                                string exePath = val.Trim().Trim('"');
                                if (!File.Exists(exePath)) continue;
                                string name = Path.GetFileNameWithoutExtension(subNames[i]);
                                AddEntry(name, exePath, "", "app_paths", list, seenKeys);
                            }
                        }
                        catch { }
                    }
                }
            }
            catch { }
        }

        private static void ScanRegistryUninstall(RegistryKey root, string subPath, List<AppEntry> list, HashSet<string> seenKeys)
        {
            try
            {
                using (RegistryKey key = root.OpenSubKey(subPath))
                {
                    if (key == null) return;
                    string[] subNames = key.GetSubKeyNames();
                    for (int i = 0; i < subNames.Length; i++)
                    {
                        try
                        {
                            using (RegistryKey sub = key.OpenSubKey(subNames[i]))
                            {
                                if (sub == null) continue;
                                string displayName = sub.GetValue("DisplayName") as string;
                                if (string.IsNullOrWhiteSpace(displayName) || IsJunkName(displayName)) continue;

                                string exePath = ExtractExeFromIcon(sub.GetValue("DisplayIcon") as string);
                                bool verifiedExists = !string.IsNullOrEmpty(exePath);
                                if (!verifiedExists)
                                {
                                    string loc = sub.GetValue("InstallLocation") as string;
                                    if (!string.IsNullOrWhiteSpace(loc))
                                    {
                                        loc = loc.Trim().Trim('"');
                                        if (Directory.Exists(loc))
                                        {
                                            exePath = FindMainExeInDir(loc, displayName);
                                            verifiedExists = !string.IsNullOrEmpty(exePath);
                                        }
                                    }
                                }
                                if (verifiedExists)
                                {
                                    AddEntry(displayName, exePath, "", "registry", list, seenKeys);
                                }
                            }
                        }
                        catch { }
                    }
                }
            }
            catch { }
        }

        private static string ExtractExeFromIcon(string rawIcon)
        {
            if (string.IsNullOrWhiteSpace(rawIcon)) return null;
            string s = rawIcon.Trim();
            int comma = s.LastIndexOf(',');
            if (comma > 0) s = s.Substring(0, comma);
            s = s.Trim().Trim('"');
            if (!s.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) return null;
            string baseName = Path.GetFileNameWithoutExtension(s);
            if (IsJunkName(baseName)) return null;
            return File.Exists(s) ? s : null;
        }

        private static string FindMainExeInDir(string dir, string displayName)
        {
            try
            {
                string[] exes = Directory.GetFiles(dir, "*.exe");
                if (exes.Length == 0) return null;
                string targetCompact = CompactStr(displayName.ToLowerInvariant());
                string fallback = null;
                for (int i = 0; i < exes.Length; i++)
                {
                    string bn = Path.GetFileNameWithoutExtension(exes[i]);
                    if (IsJunkName(bn)) continue;
                    string c = CompactStr(bn.ToLowerInvariant());
                    if (c == targetCompact || targetCompact.Contains(c) || c.Contains(targetCompact))
                    {
                        return exes[i];
                    }
                    if (fallback == null) fallback = exes[i];
                }
                return exes.Length == 1 ? fallback : null;
            }
            catch
            {
                return null;
            }
        }

        private static void ScanSteamGames(List<AppEntry> list, HashSet<string> seenKeys)
        {
            try
            {
                string steamPath = null;
                using (RegistryKey key = Registry.CurrentUser.OpenSubKey(@"Software\Valve\Steam"))
                {
                    if (key != null) steamPath = key.GetValue("SteamPath") as string;
                }
                if (string.IsNullOrWhiteSpace(steamPath))
                {
                    string p86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);
                    string cand = Path.Combine(p86, "Steam");
                    if (Directory.Exists(cand)) steamPath = cand;
                }
                if (string.IsNullOrWhiteSpace(steamPath)) return;
                steamPath = steamPath.Replace('/', '\\');

                List<string> libDirs = new List<string>();
                libDirs.Add(steamPath);

                string vdfPath = Path.Combine(steamPath, @"steamapps\libraryfolders.vdf");
                if (File.Exists(vdfPath))
                {
                    string vdf = File.ReadAllText(vdfPath);
                    MatchCollection matches = Regex.Matches(vdf, "\"path\"\\s+\"([^\"]+)\"");
                    for (int i = 0; i < matches.Count; i++)
                    {
                        string p = matches[i].Groups[1].Value.Replace("\\\\", "\\");
                        if (!string.IsNullOrWhiteSpace(p) && Directory.Exists(p) && !libDirs.Contains(p))
                        {
                            libDirs.Add(p);
                        }
                    }
                }

                for (int i = 0; i < libDirs.Count; i++)
                {
                    string appsDir = Path.Combine(libDirs[i], "steamapps");
                    if (!Directory.Exists(appsDir)) continue;
                    string[] acfs;
                    try { acfs = Directory.GetFiles(appsDir, "appmanifest_*.acf"); }
                    catch { continue; }

                    for (int j = 0; j < acfs.Length; j++)
                    {
                        try
                        {
                            string txt = File.ReadAllText(acfs[j]);
                            Match mId = Regex.Match(txt, "\"appid\"\\s+\"(\\d+)\"");
                            Match mName = Regex.Match(txt, "\"name\"\\s+\"([^\"]+)\"");
                            if (mId.Success && mName.Success)
                            {
                                string appId = mId.Groups[1].Value;
                                string gameName = mName.Groups[1].Value;
                                if (appId == "228980") continue; // Steamworks Common Redistributables
                                AddEntry(gameName, "steam://rungameid/" + appId, "", "steam", list, seenKeys);
                            }
                        }
                        catch { }
                    }
                }
            }
            catch { }
        }

        public static bool ResolveShortcutTarget(string lnkPath, out string targetPath, out string args, out string workDir)
        {
            targetPath = null;
            args = "";
            workDir = "";
            if (string.IsNullOrEmpty(lnkPath) || !lnkPath.EndsWith(".lnk", StringComparison.OrdinalIgnoreCase) || !File.Exists(lnkPath))
                return false;
            object wsh = null;
            object shortcut = null;
            try
            {
                Type wshType = Type.GetTypeFromProgID("WScript.Shell");
                if (wshType == null) return false;
                wsh = Activator.CreateInstance(wshType);
                shortcut = wshType.InvokeMember("CreateShortcut", System.Reflection.BindingFlags.InvokeMethod, null, wsh, new object[] { lnkPath });
                if (shortcut == null) return false;
                Type scType = shortcut.GetType();
                string tp = scType.InvokeMember("TargetPath", System.Reflection.BindingFlags.GetProperty, null, shortcut, null) as string;
                string ar = scType.InvokeMember("Arguments", System.Reflection.BindingFlags.GetProperty, null, shortcut, null) as string;
                string wd = scType.InvokeMember("WorkingDirectory", System.Reflection.BindingFlags.GetProperty, null, shortcut, null) as string;
                if (!string.IsNullOrEmpty(tp) && File.Exists(tp))
                {
                    targetPath = tp;
                    args = ar ?? "";
                    workDir = wd ?? "";
                    return true;
                }
            }
            catch { }
            finally
            {
                if (shortcut != null && System.Runtime.InteropServices.Marshal.IsComObject(shortcut))
                {
                    try { System.Runtime.InteropServices.Marshal.ReleaseComObject(shortcut); } catch { }
                }
                if (wsh != null && System.Runtime.InteropServices.Marshal.IsComObject(wsh))
                {
                    try { System.Runtime.InteropServices.Marshal.ReleaseComObject(wsh); } catch { }
                }
            }
            return false;
        }

        private static string CompactStr(string s)
        {
            if (string.IsNullOrEmpty(s)) return "";
            char[] buf = new char[s.Length];
            int n = 0;
            for (int i = 0; i < s.Length; i++)
            {
                char ch = s[i];
                if (char.IsLetterOrDigit(ch)) buf[n++] = ch;
            }
            return new string(buf, 0, n);
        }
    }
}
