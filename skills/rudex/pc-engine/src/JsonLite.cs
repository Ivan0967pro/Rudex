using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.Text;

namespace WinPilot
{
    public static class JsonLite
    {
        private const int MaxDepth = 64;

        public static object Parse(string json)
        {
            if (string.IsNullOrEmpty(json)) return null;
            int idx = 0;
            bool invalid = false;
            object val = ParseValue(json, ref idx, 0, ref invalid);
            if (invalid) return null;
            SkipWs(json, ref idx);
            return idx == json.Length ? val : null;
        }

        public static Dictionary<string, object> ParseObject(string json)
        {
            object v = Parse(json);
            return v as Dictionary<string, object>;
        }

        private static void SkipWs(string s, ref int i)
        {
            while (i < s.Length)
            {
                char c = s[i];
                if (c == ' ' || c == '\t' || c == '\r' || c == '\n' || c == '\uFEFF') i++;
                else break;
            }
        }

        private static bool IsAsciiHexDigit(char c)
        {
            return (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F');
        }

        private static bool MatchLiteral(string s, ref int i, string literal)
        {
            if (i + literal.Length > s.Length) return false;
            if (string.CompareOrdinal(s, i, literal, 0, literal.Length) != 0) return false;
            i += literal.Length;
            return true;
        }

        private static object ParseValue(string s, ref int i, int depth, ref bool invalid)
        {
            if (invalid || depth > MaxDepth) { invalid = true; return null; }
            SkipWs(s, ref i);
            if (i >= s.Length) { invalid = true; return null; }
            char c = s[i];
            if (c == '{') return ParseObj(s, ref i, depth + 1, ref invalid);
            if (c == '[') return ParseArr(s, ref i, depth + 1, ref invalid);
            if (c == '"') return ParseStr(s, ref i, ref invalid);
            if (c == 't') { if (MatchLiteral(s, ref i, "true")) return true; invalid = true; return null; }
            if (c == 'f') { if (MatchLiteral(s, ref i, "false")) return false; invalid = true; return null; }
            if (c == 'n') { if (MatchLiteral(s, ref i, "null")) return null; invalid = true; return null; }
            return ParseNum(s, ref i, ref invalid);
        }

        private static Dictionary<string, object> ParseObj(string s, ref int i, int depth, ref bool invalid)
        {
            if (invalid || depth > MaxDepth) { invalid = true; return null; }
            Dictionary<string, object> map = new Dictionary<string, object>(StringComparer.Ordinal);
            i++; // '{'
            SkipWs(s, ref i);
            if (i < s.Length && s[i] == '}') { i++; return map; }
            while (i < s.Length)
            {
                SkipWs(s, ref i);
                if (i >= s.Length || s[i] != '"') { invalid = true; return null; }
                string key = ParseStr(s, ref i, ref invalid);
                if (invalid) return null;
                SkipWs(s, ref i);
                if (i >= s.Length || s[i] != ':') { invalid = true; return null; }
                i++;
                object val = ParseValue(s, ref i, depth, ref invalid);
                if (invalid) return null;
                map[key] = val;
                SkipWs(s, ref i);
                if (i < s.Length && s[i] == ',') { i++; continue; }
                if (i < s.Length && s[i] == '}') { i++; return map; }
                invalid = true;
                return null;
            }
            invalid = true;
            return null;
        }

        private static List<object> ParseArr(string s, ref int i, int depth, ref bool invalid)
        {
            if (invalid || depth > MaxDepth) { invalid = true; return null; }
            List<object> list = new List<object>();
            i++; // '['
            SkipWs(s, ref i);
            if (i < s.Length && s[i] == ']') { i++; return list; }
            while (i < s.Length)
            {
                SkipWs(s, ref i);
                if (i >= s.Length) { invalid = true; return null; }
                object val = ParseValue(s, ref i, depth, ref invalid);
                if (invalid) return null;
                list.Add(val);
                SkipWs(s, ref i);
                if (i < s.Length && s[i] == ',') { i++; continue; }
                if (i < s.Length && s[i] == ']') { i++; return list; }
                invalid = true;
                return null;
            }
            invalid = true;
            return null;
        }

        private static string ParseStr(string s, ref int i, ref bool invalid)
        {
            if (i >= s.Length || s[i] != '"') { invalid = true; return null; }
            i++;
            int start = i;
            int len = s.Length;
            while (i < len)
            {
                char c = s[i];
                if (c == '"')
                {
                    string plain = s.Substring(start, i - start);
                    i++;
                    return plain;
                }
                if (c < 0x20) { invalid = true; return null; }
                if (c == '\\') break;
                i++;
            }
            if (i >= len) { invalid = true; return null; }

            StringBuilder sb = new StringBuilder(Math.Max(16, (i - start) + 16));
            if (i > start) sb.Append(s, start, i - start);
            while (i < len)
            {
                char c = s[i++];
                if (c == '"') return sb.ToString();
                if (c == '\\')
                {
                    if (i >= len) { invalid = true; return null; }
                    char e = s[i++];
                    switch (e)
                    {
                        case '"': sb.Append('"'); break;
                        case '\\': sb.Append('\\'); break;
                        case '/': sb.Append('/'); break;
                        case 'b': sb.Append('\b'); break;
                        case 'f': sb.Append('\f'); break;
                        case 'n': sb.Append('\n'); break;
                        case 'r': sb.Append('\r'); break;
                        case 't': sb.Append('\t'); break;
                        case 'u':
                            if (i + 4 > len || !IsAsciiHexDigit(s[i]) || !IsAsciiHexDigit(s[i + 1]) || !IsAsciiHexDigit(s[i + 2]) || !IsAsciiHexDigit(s[i + 3]))
                            {
                                invalid = true;
                                return null;
                            }
                            int code;
                            if (!int.TryParse(s.Substring(i, 4), NumberStyles.AllowHexSpecifier, CultureInfo.InvariantCulture, out code))
                            {
                                invalid = true;
                                return null;
                            }
                            sb.Append((char)code);
                            i += 4;
                            break;
                        default:
                            invalid = true;
                            return null;
                    }
                }
                else
                {
                    if (c < 0x20) { invalid = true; return null; }
                    int runStart = i - 1;
                    while (i < len)
                    {
                        char nc = s[i];
                        if (nc == '"' || nc == '\\') break;
                        if (nc < 0x20) { invalid = true; return null; }
                        i++;
                    }
                    sb.Append(s, runStart, i - runStart);
                }
            }
            invalid = true;
            return null;
        }

        private static object ParseNum(string s, ref int i, ref bool invalid)
        {
            if (i >= s.Length || ((s[i] < '0' || s[i] > '9') && s[i] != '-'))
            {
                invalid = true;
                return null;
            }
            int start = i;
            bool isFloat = false;
            while (i < s.Length)
            {
                char c = s[i];
                if ((c >= '0' && c <= '9') || c == '-' || c == '+') i++;
                else if (c == '.' || c == 'e' || c == 'E') { isFloat = true; i++; }
                else break;
            }
            if (i == start) { invalid = true; return null; }
            string raw = s.Substring(start, i - start);
            if (!isFloat)
            {
                long lv;
                if (long.TryParse(raw, NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture, out lv))
                    return lv;
            }
            double dv;
            if (double.TryParse(raw, NumberStyles.AllowLeadingSign | NumberStyles.AllowDecimalPoint | NumberStyles.AllowExponent, CultureInfo.InvariantCulture, out dv) &&
                !double.IsNaN(dv) && !double.IsInfinity(dv))
                return dv;
            invalid = true;
            return null;
        }

        public static string Serialize(object obj)
        {
            return Serialize(obj, 4096);
        }

        public static string Serialize(object obj, int initialCapacity)
        {
            if (initialCapacity < 256) initialCapacity = 256;
            StringBuilder sb = new StringBuilder(initialCapacity);
            WriteValue(sb, obj, 0);
            return sb.ToString();
        }

        private static void WriteValue(StringBuilder sb, object val, int depth)
        {
            if (val == null || depth > MaxDepth)
            {
                sb.Append("null");
                return;
            }
            if (val is bool)
            {
                sb.Append(((bool)val) ? "true" : "false");
                return;
            }
            if (val is string)
            {
                WriteString(sb, (string)val);
                return;
            }
            if (val is int || val is long || val is uint || val is ulong || val is short || val is byte)
            {
                sb.Append(Convert.ToString(val, CultureInfo.InvariantCulture));
                return;
            }
            if (val is double || val is float || val is decimal)
            {
                double d = Convert.ToDouble(val, CultureInfo.InvariantCulture);
                if (double.IsNaN(d) || double.IsInfinity(d)) sb.Append("0");
                else sb.Append(d.ToString("G15", CultureInfo.InvariantCulture));
                return;
            }
            IDictionary dict = val as IDictionary;
            if (dict != null)
            {
                sb.Append('{');
                bool first = true;
                foreach (DictionaryEntry de in dict)
                {
                    if (!first) sb.Append(',');
                    first = false;
                    WriteString(sb, Convert.ToString(de.Key, CultureInfo.InvariantCulture));
                    sb.Append(':');
                    WriteValue(sb, de.Value, depth + 1);
                }
                sb.Append('}');
                return;
            }
            IEnumerable list = val as IEnumerable;
            if (list != null)
            {
                sb.Append('[');
                bool first = true;
                foreach (object item in list)
                {
                    if (!first) sb.Append(',');
                    first = false;
                    WriteValue(sb, item, depth + 1);
                }
                sb.Append(']');
                return;
            }
            WriteString(sb, val.ToString());
        }

        private static void WriteString(StringBuilder sb, string s)
        {
            if (s == null)
            {
                sb.Append("null");
                return;
            }
            sb.Append('"');
            int len = s.Length;
            int runStart = 0;
            for (int i = 0; i < len; i++)
            {
                char c = s[i];
                if (c >= 32 && c != '"' && c != '\\' && (c < '\uD800' || c > '\uDFFF'))
                    continue;

                if (i > runStart) sb.Append(s, runStart, i - runStart);
                switch (c)
                {
                    case '"': sb.Append("\\\""); break;
                    case '\\': sb.Append("\\\\"); break;
                    case '\b': sb.Append("\\b"); break;
                    case '\f': sb.Append("\\f"); break;
                    case '\n': sb.Append("\\n"); break;
                    case '\r': sb.Append("\\r"); break;
                    case '\t': sb.Append("\\t"); break;
                    default:
                        if (c < 32)
                        {
                            sb.Append("\\u");
                            sb.Append(((int)c).ToString("x4"));
                        }
                        else if (char.IsHighSurrogate(c))
                        {
                            if (i + 1 < len && char.IsLowSurrogate(s[i + 1]))
                            {
                                sb.Append(c);
                                sb.Append(s[++i]);
                            }
                            else
                            {
                                sb.Append("\\ufffd");
                            }
                        }
                        else
                        {
                            sb.Append("\\ufffd");
                        }
                        break;
                }
                runStart = i + 1;
            }
            if (len > runStart) sb.Append(s, runStart, len - runStart);
            sb.Append('"');
        }

        public static string GetStr(Dictionary<string, object> d, string key, string defVal)
        {
            if (d == null) return defVal;
            object v;
            if (!d.TryGetValue(key, out v) || v == null) return defVal;
            return Convert.ToString(v, CultureInfo.InvariantCulture);
        }

        public static bool GetBool(Dictionary<string, object> d, string key, bool defVal)
        {
            if (d == null) return defVal;
            object v;
            if (!d.TryGetValue(key, out v) || v == null) return defVal;
            if (v is bool) return (bool)v;
            if (v is int || v is long || v is double || v is float)
                return Convert.ToDouble(v, CultureInfo.InvariantCulture) != 0.0;
            string s = Convert.ToString(v, CultureInfo.InvariantCulture).Trim();
            if (s == "1") return true;
            if (s == "0") return false;
            bool b;
            if (bool.TryParse(s, out b)) return b;
            return defVal;
        }

        public static int GetInt(Dictionary<string, object> d, string key, int defVal)
        {
            if (d == null) return defVal;
            object v;
            if (!d.TryGetValue(key, out v) || v == null) return defVal;
            try { return Convert.ToInt32(v, CultureInfo.InvariantCulture); }
            catch { return defVal; }
        }

        public static long GetLong(Dictionary<string, object> d, string key, long defVal)
        {
            if (d == null) return defVal;
            object v;
            if (!d.TryGetValue(key, out v) || v == null) return defVal;
            try { return Convert.ToInt64(v, CultureInfo.InvariantCulture); }
            catch { return defVal; }
        }

        public static double GetDouble(Dictionary<string, object> d, string key, double defVal)
        {
            if (d == null) return defVal;
            object v;
            if (!d.TryGetValue(key, out v) || v == null) return defVal;
            try { return Convert.ToDouble(v, CultureInfo.InvariantCulture); }
            catch { return defVal; }
        }

        public static List<object> GetList(Dictionary<string, object> d, string key)
        {
            if (d == null) return null;
            object v;
            if (!d.TryGetValue(key, out v)) return null;
            return v as List<object>;
        }
    }
}
