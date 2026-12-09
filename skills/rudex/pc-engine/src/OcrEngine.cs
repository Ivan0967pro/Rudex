using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.WindowsRuntime;
using System.Threading;
using Windows.Foundation;
using Windows.Globalization;
using Windows.Graphics.Imaging;
using Windows.Media.Ocr;
using Windows.Storage.Streams;

namespace WinPilot
{
    public class OcrItem
    {
        public int Index;
        public string Text;
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
        public int Cx;
        public int Cy;
    }

    public static class WinRtOcr
    {
        [ComImport]
        [Guid("5B0D3235-4DBA-4D44-865E-8F1D0E4FD04D")]
        [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
        private unsafe interface IMemoryBufferByteAccess
        {
            void GetBuffer(out byte* buffer, out uint capacity);
        }

        private sealed class FallbackEngineEntry
        {
            public OcrEngine Engine;
            public DateTime CachedUtc;
        }

        private sealed class OcrCacheEntry
        {
            public long Hwnd;
            public string Key;
            public string UsedLang;
            public List<OcrItem> Items;
            public DateTime CachedUtc;
            public long LastAccessTicks;
        }

        private const int MaxOcrCacheEntries = 16;
        private const double OcrCacheTtlMs = 4000.0;
        private const double FallbackEngineTtlSec = 60.0;

        private static readonly object EngineLock = new object();
        private static readonly Dictionary<string, OcrEngine> EngineCache = new Dictionary<string, OcrEngine>(StringComparer.OrdinalIgnoreCase);
        private static readonly Dictionary<string, FallbackEngineEntry> FallbackEngineCache = new Dictionary<string, FallbackEngineEntry>(StringComparer.OrdinalIgnoreCase);
        private static readonly object OcrCacheLock = new object();
        private static readonly Dictionary<string, OcrCacheEntry> OcrResultCache = new Dictionary<string, OcrCacheEntry>(StringComparer.Ordinal);
        private static long _ocrCacheHits;

        public static long CacheHits
        {
            get { return Interlocked.Read(ref _ocrCacheHits); }
        }

        public static void ClearResultCache()
        {
            ClearResultCache(0);
        }

        public static void ClearResultCache(long hwnd)
        {
            lock (OcrCacheLock)
            {
                if (hwnd == 0)
                {
                    OcrResultCache.Clear();
                    return;
                }
                if (OcrResultCache.Count == 0) return;
                List<string> dropKeys = null;
                foreach (KeyValuePair<string, OcrCacheEntry> kv in OcrResultCache)
                {
                    if (kv.Value == null || kv.Value.Hwnd == hwnd || kv.Value.Hwnd == 0)
                    {
                        if (dropKeys == null) dropKeys = new List<string>();
                        dropKeys.Add(kv.Key);
                    }
                }
                if (dropKeys != null)
                {
                    for (int i = 0; i < dropKeys.Count; i++) OcrResultCache.Remove(dropKeys[i]);
                }
            }
        }

        private static unsafe void ComputePixelContentHash128(Bitmap bmp, out ulong h1, out ulong h2)
        {
            // Full-frame exact 128-bit pixel checksum (catches even single-pixel or tiny 10pt status text edits).
            // Reads 8 bytes per step, ignoring row-end stride padding and uninitialized 32bppRgb alpha bytes.
            if (bmp == null || bmp.Width <= 0 || bmp.Height <= 0)
            {
                h1 = 0;
                h2 = 0;
                return;
            }
            int w = bmp.Width;
            int h = bmp.Height;
            PixelFormat pf = bmp.PixelFormat;
            PixelFormat lockFmt;
            int bpp;
            bool maskAlpha = false;
            if (pf == PixelFormat.Format24bppRgb) { lockFmt = PixelFormat.Format24bppRgb; bpp = 3; }
            else if (pf == PixelFormat.Format32bppRgb) { lockFmt = PixelFormat.Format32bppRgb; bpp = 4; maskAlpha = true; }
            else if (pf == PixelFormat.Format32bppPArgb || pf == PixelFormat.Format32bppArgb) { lockFmt = pf; bpp = 4; }
            else { lockFmt = PixelFormat.Format32bppArgb; bpp = 4; }

            ulong a = 0x9E3779B97F4A7C15UL ^ ((ulong)(uint)w << 32) ^ (uint)h;
            ulong b = 0xBF58476D1CE4E5B9UL ^ ((ulong)(uint)bpp << 48) ^ (maskAlpha ? 1UL : 0UL);
            int rowBytes = w * bpp;
            int qwords = rowBytes >> 3;
            int remStart = qwords << 3;
            const ulong AlphaMask64 = 0x00FFFFFF00FFFFFFUL;

            BitmapData bd = bmp.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, lockFmt);
            try
            {
                byte* sp = (byte*)bd.Scan0.ToPointer();
                int stride = bd.Stride;
                for (int y = 0; y < h; y++)
                {
                    byte* row = sp + (long)y * stride;
                    ulong* rp = (ulong*)row;
                    int i = 0;
                    if (maskAlpha)
                    {
                        for (; i + 1 < qwords; i += 2)
                        {
                            a = (a ^ (rp[i] & AlphaMask64)) * 0x9E3779B185EBCA87UL;
                            b = (b ^ (rp[i + 1] & AlphaMask64)) * 0xC2B2AE3D27D4EB4FUL;
                        }
                        for (; i < qwords; i++)
                        {
                            a = (a ^ (rp[i] & AlphaMask64)) * 0x9E3779B185EBCA87UL;
                        }
                        for (int x = remStart; x < rowBytes; x++)
                        {
                            if ((x & 3) == 3) continue;
                            b = (b ^ row[x]) * 0x100000001B3UL;
                        }
                    }
                    else
                    {
                        for (; i + 1 < qwords; i += 2)
                        {
                            a = (a ^ rp[i]) * 0x9E3779B185EBCA87UL;
                            b = (b ^ rp[i + 1]) * 0xC2B2AE3D27D4EB4FUL;
                        }
                        for (; i < qwords; i++)
                        {
                            a = (a ^ rp[i]) * 0x9E3779B185EBCA87UL;
                        }
                        for (int x = remStart; x < rowBytes; x++)
                        {
                            b = (b ^ row[x]) * 0x100000001B3UL;
                        }
                    }
                    ulong rMix = (a ^ (ulong)(uint)y) * 0x94D049BB133111EBUL;
                    a = (a << 27) | (a >> 37);
                    b ^= rMix;
                }
            }
            finally
            {
                bmp.UnlockBits(bd);
            }
            a ^= a >> 30; a *= 0xBF58476D1CE4E5B9UL; a ^= a >> 27; a *= 0x94D049BB133111EBUL; a ^= a >> 31;
            b ^= b >> 30; b *= 0xBF58476D1CE4E5B9UL; b ^= b >> 27; b *= 0x94D049BB133111EBUL; b ^= b >> 31;
            h1 = a;
            h2 = b;
        }

        private static bool LanguageTagMatches(string requested, string actual)
        {
            if (string.IsNullOrEmpty(requested) || string.IsNullOrEmpty(actual)) return false;
            if (string.Equals(requested, actual, StringComparison.OrdinalIgnoreCase)) return true;
            int reqDash = requested.IndexOf('-');
            int actDash = actual.IndexOf('-');
            string reqPrimary = reqDash > 0 ? requested.Substring(0, reqDash) : requested;
            string actPrimary = actDash > 0 ? actual.Substring(0, actDash) : actual;
            return string.Equals(reqPrimary, actPrimary, StringComparison.OrdinalIgnoreCase);
        }

        private static OcrEngine GetEngine(string lang)
        {
            string key = string.IsNullOrEmpty(lang) ? "ru" : lang;
            lock (EngineLock)
            {
                OcrEngine eng;
                if (EngineCache.TryGetValue(key, out eng)) return eng;
                FallbackEngineEntry fb;
                if (FallbackEngineCache.TryGetValue(key, out fb) && fb != null &&
                    (DateTime.UtcNow - fb.CachedUtc).TotalSeconds <= FallbackEngineTtlSec)
                {
                    return fb.Engine;
                }

                bool exactMatch = false;
                try
                {
                    Language l = new Language(key);
                    if (OcrEngine.IsLanguageSupported(l))
                    {
                        eng = OcrEngine.TryCreateFromLanguage(l);
                        if (eng != null)
                        {
                            string tag = eng.RecognizerLanguage != null ? eng.RecognizerLanguage.LanguageTag : "";
                            exactMatch = LanguageTagMatches(key, tag);
                        }
                    }
                }
                catch { eng = null; }

                if (eng == null)
                {
                    try { eng = OcrEngine.TryCreateFromUserProfileLanguages(); }
                    catch { eng = null; }
                }

                if (eng == null)
                {
                    try
                    {
                        if (!EngineCache.TryGetValue("en-US", out eng))
                        {
                            Language en = new Language("en-US");
                            eng = OcrEngine.TryCreateFromLanguage(en);
                        }
                    }
                    catch { eng = null; }
                }

                if (eng != null)
                {
                    string actualTag = eng.RecognizerLanguage != null ? eng.RecognizerLanguage.LanguageTag : "";
                    if (exactMatch || LanguageTagMatches(key, actualTag))
                    {
                        EngineCache[key] = eng;
                    }
                    else if (!string.IsNullOrEmpty(actualTag))
                    {
                        // Cache fallback engine under its actual tag and keep a short TTL negative mapping for requested key
                        // so missing language packs don't re-probe WinRT on every call while still picking up newly installed packs.
                        EngineCache[actualTag] = eng;
                        FallbackEngineEntry fbe = new FallbackEngineEntry();
                        fbe.Engine = eng;
                        fbe.CachedUtc = DateTime.UtcNow;
                        FallbackEngineCache[key] = fbe;
                    }
                }
                else
                {
                    FallbackEngineEntry fbeNull = new FallbackEngineEntry();
                    fbeNull.Engine = null;
                    fbeNull.CachedUtc = DateTime.UtcNow;
                    FallbackEngineCache[key] = fbeNull;
                }
                return eng;
            }
        }

        public static List<OcrItem> RecognizeBitmapCached(Bitmap bmp, long hwnd, int originX, int originY, string lang, out string usedLang, out bool cacheHit)
        {
            cacheHit = false;
            usedLang = "";
            if (bmp == null) return new List<OcrItem>();

            string normLang = string.IsNullOrEmpty(lang) ? "ru" : lang.Trim().ToLowerInvariant();
            ulong h1, h2;
            ComputePixelContentHash128(bmp, out h1, out h2);
            string cacheKey = hwnd.ToString(System.Globalization.CultureInfo.InvariantCulture) + "|" +
                              originX.ToString(System.Globalization.CultureInfo.InvariantCulture) + "," +
                              originY.ToString(System.Globalization.CultureInfo.InvariantCulture) + "|" +
                              bmp.Width.ToString(System.Globalization.CultureInfo.InvariantCulture) + "x" +
                              bmp.Height.ToString(System.Globalization.CultureInfo.InvariantCulture) + "|" +
                              h1.ToString("x16", System.Globalization.CultureInfo.InvariantCulture) +
                              h2.ToString("x16", System.Globalization.CultureInfo.InvariantCulture) + "|" +
                              normLang;

            DateTime now = DateTime.UtcNow;
            lock (OcrCacheLock)
            {
                OcrCacheEntry entry;
                if (OcrResultCache.TryGetValue(cacheKey, out entry) && entry != null)
                {
                    if ((now - entry.CachedUtc).TotalMilliseconds <= OcrCacheTtlMs)
                    {
                        entry.LastAccessTicks = now.Ticks;
                        usedLang = entry.UsedLang ?? "";
                        cacheHit = true;
                        Interlocked.Increment(ref _ocrCacheHits);
                        return new List<OcrItem>(entry.Items);
                    }
                    OcrResultCache.Remove(cacheKey);
                }
            }

            List<OcrItem> fresh = RecognizeBitmap(bmp, originX, originY, lang, out usedLang);
            DateTime stamp = DateTime.UtcNow;
            OcrCacheEntry next = new OcrCacheEntry();
            next.Hwnd = hwnd;
            next.Key = cacheKey;
            next.UsedLang = usedLang;
            next.Items = new List<OcrItem>(fresh);
            next.CachedUtc = stamp;
            next.LastAccessTicks = stamp.Ticks;
            lock (OcrCacheLock)
            {
                OcrResultCache[cacheKey] = next;
                while (OcrResultCache.Count > MaxOcrCacheEntries)
                {
                    string oldestKey = null;
                    long oldestTicks = long.MaxValue;
                    foreach (KeyValuePair<string, OcrCacheEntry> kv in OcrResultCache)
                    {
                        long t = kv.Value != null ? kv.Value.LastAccessTicks : 0L;
                        if (t < oldestTicks) { oldestTicks = t; oldestKey = kv.Key; }
                    }
                    if (oldestKey == null) break;
                    OcrResultCache.Remove(oldestKey);
                }
            }
            return fresh;
        }

        public static List<OcrItem> RecognizeBitmap(Bitmap bmp, int originX, int originY, string lang, out string usedLang)
        {
            List<OcrItem> items = new List<OcrItem>();
            usedLang = "";
            if (bmp == null) return items;

            OcrEngine engine = GetEngine(lang);
            if (engine == null) return items;
            usedLang = engine.RecognizerLanguage != null ? engine.RecognizerLanguage.LanguageTag : "";

            Bitmap workBmp = bmp;
            bool ownsCopy = false;
            double scale = 1.0;

            // Only downscale genuinely huge 4K/ultrawide captures (>2600px wide or >1600px tall);
            // keep 1080p/1440p captures 1:1 native pixels for full small-font OCR recall!
            if (bmp.Width > 2600 || bmp.Height > 1600)
            {
                scale = Math.Min(2200.0 / bmp.Width, 1400.0 / bmp.Height);
                int nw = Math.Max(64, (int)Math.Round(bmp.Width * scale));
                int nh = Math.Max(64, (int)Math.Round(bmp.Height * scale));
                workBmp = new Bitmap(nw, nh, PixelFormat.Format32bppPArgb);
                using (Graphics g = Graphics.FromImage(workBmp))
                {
                    g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.Bilinear;
                    g.CompositingQuality = System.Drawing.Drawing2D.CompositingQuality.HighSpeed;
                    g.DrawImage(bmp, 0, 0, nw, nh);
                }
                ownsCopy = true;
            }
            else if (bmp.PixelFormat != PixelFormat.Format32bppPArgb &&
                     bmp.PixelFormat != PixelFormat.Format32bppArgb &&
                     bmp.PixelFormat != PixelFormat.Format32bppRgb &&
                     bmp.PixelFormat != PixelFormat.Format24bppRgb)
            {
                workBmp = new Bitmap(bmp.Width, bmp.Height, PixelFormat.Format32bppPArgb);
                using (Graphics g = Graphics.FromImage(workBmp))
                {
                    g.DrawImage(bmp, 0, 0, bmp.Width, bmp.Height);
                }
                ownsCopy = true;
            }

            try
            {
                items = RecognizeCore(engine, workBmp, originX, originY, scale);
                // Fallback for games / OpenGL menus (e.g. pixelated white text on dark/stone buttons):
                // gate strictly on non-uniform bright-pixel ratio so blank frames & light-bg crops never pay a 2x OCR pass!
                if (items.Count < 3 && HasCandidateBrightText(workBmp))
                {
                    using (Bitmap maskBmp = BuildHighContrastTextMask(workBmp))
                    {
                        List<OcrItem> maskItems = RecognizeCore(engine, maskBmp, originX, originY, scale);
                        if (maskItems.Count > items.Count)
                        {
                            items = maskItems;
                        }
                    }
                }
            }
            finally
            {
                if (ownsCopy && workBmp != null) workBmp.Dispose();
            }

            return items;
        }

        private static unsafe bool HasCandidateBrightText(Bitmap src)
        {
            if (src == null || src.Width < 8 || src.Height < 8) return false;
            int w = src.Width;
            int h = src.Height;
            PixelFormat pf = src.PixelFormat;
            int bpp;
            PixelFormat lockFmt;
            if (pf == PixelFormat.Format24bppRgb) { lockFmt = PixelFormat.Format24bppRgb; bpp = 3; }
            else if (pf == PixelFormat.Format32bppPArgb || pf == PixelFormat.Format32bppArgb || pf == PixelFormat.Format32bppRgb) { lockFmt = pf; bpp = 4; }
            else { lockFmt = PixelFormat.Format32bppArgb; bpp = 4; }

            // Dense sub-sampling (step 3x2 max) so even a single small 11pt bright label ("Play") on a dark 1440p frame
            // triggers high-contrast OCR retry, while completely blank dark frames and light backgrounds still skip in <0.5ms.
            int stepX = Math.Max(1, Math.Min(3, w / 64));
            int stepY = Math.Max(1, Math.Min(2, h / 64));
            int total = 0;
            int bright = 0;
            BitmapData bd = src.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, lockFmt);
            try
            {
                byte* sp = (byte*)bd.Scan0.ToPointer();
                int stride = bd.Stride;
                for (int y = 0; y < h; y += stepY)
                {
                    byte* row = sp + (long)y * stride;
                    for (int x = 0; x < w; x += stepX)
                    {
                        int off = x * bpp;
                        int luma = (row[off + 2] * 77 + row[off + 1] * 150 + row[off] * 29) >> 8;
                        if (luma >= 195) bright++;
                        total++;
                    }
                }
            }
            finally
            {
                src.UnlockBits(bd);
            }
            if (total <= 0) return false;
            double ratio = (double)bright / total;
            return bright >= 2 && ratio <= 0.80;
        }

        private static unsafe Bitmap BuildHighContrastTextMask(Bitmap src)
        {
            int w = src.Width;
            int h = src.Height;
            Bitmap dst = new Bitmap(w, h, PixelFormat.Format32bppPArgb);
            BitmapData sbd = null;
            BitmapData dbd = null;
            bool ok = false;
            try
            {
                PixelFormat spf = src.PixelFormat;
                bool is24 = (spf == PixelFormat.Format24bppRgb);
                bool isNative32 = (spf == PixelFormat.Format32bppArgb || spf == PixelFormat.Format32bppRgb || spf == PixelFormat.Format32bppPArgb);
                PixelFormat sFmt = is24 ? PixelFormat.Format24bppRgb : (isNative32 ? spf : PixelFormat.Format32bppArgb);
                int sBpp = is24 ? 3 : 4;
                sbd = src.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, sFmt);
                dbd = dst.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.WriteOnly, PixelFormat.Format32bppPArgb);
                byte* sp = (byte*)sbd.Scan0.ToPointer();
                byte* dp = (byte*)dbd.Scan0.ToPointer();
                int sStride = sbd.Stride;
                int dStride = dbd.Stride;
                for (int y = 0; y < h; y++)
                {
                    byte* sRow = sp + (long)y * sStride;
                    byte* dRow = dp + (long)y * dStride;
                    for (int x = 0; x < w; x++)
                    {
                        int sOff = x * sBpp;
                        int dOff = x * 4;
                        int b = sRow[sOff];
                        int g = sRow[sOff + 1];
                        int r = sRow[sOff + 2];
                        int luma = (r * 77 + g * 150 + b * 29) >> 8;
                        byte v = (luma >= 195) ? (byte)0 : (byte)255;
                        dRow[dOff] = v;
                        dRow[dOff + 1] = v;
                        dRow[dOff + 2] = v;
                        dRow[dOff + 3] = 255;
                    }
                }
                ok = true;
            }
            finally
            {
                if (dbd != null) dst.UnlockBits(dbd);
                if (sbd != null) src.UnlockBits(sbd);
                if (!ok) dst.Dispose();
            }
            return dst;
        }

        private static unsafe SoftwareBitmap CreateSoftwareBitmapDirect(Bitmap pBmp)
        {
            int w = pBmp.Width;
            int h = pBmp.Height;
            PixelFormat pf = pBmp.PixelFormat;
            bool is24 = (pf == PixelFormat.Format24bppRgb);
            bool forceOpaque = is24 || (pf == PixelFormat.Format32bppRgb);
            PixelFormat lockFmt = is24
                ? PixelFormat.Format24bppRgb
                : ((pf == PixelFormat.Format32bppRgb || pf == PixelFormat.Format32bppPArgb) ? pf : PixelFormat.Format32bppArgb);
            BitmapAlphaMode alphaMode = forceOpaque
                ? BitmapAlphaMode.Ignore
                : ((lockFmt == PixelFormat.Format32bppPArgb) ? BitmapAlphaMode.Premultiplied : BitmapAlphaMode.Straight);

            int rowBytes = w * 4;
            SoftwareBitmap sb = null;
            BitmapData bd = pBmp.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, lockFmt);
            try
            {
                byte* srcBase = (byte*)bd.Scan0.ToPointer();
                int srcStride = bd.Stride;

                // Zero-copy direct write into WinRT SoftwareBitmap plane (eliminates 2x 14.7MB LOH copies & DataWriter!)
                try
                {
                    sb = new SoftwareBitmap(BitmapPixelFormat.Bgra8, w, h, alphaMode);
                    using (BitmapBuffer bb = sb.LockBuffer(BitmapBufferAccessMode.Write))
                    {
                        BitmapPlaneDescription plane = bb.GetPlaneDescription(0);
                        using (IMemoryBufferReference mbr = bb.CreateReference())
                        {
                            IMemoryBufferByteAccess access = (IMemoryBufferByteAccess)mbr;
                            byte* dstPtr;
                            uint cap;
                            access.GetBuffer(out dstPtr, out cap);
                            int dstStride = plane.Stride;
                            if (dstPtr != null && plane.StartIndex >= 0 && dstStride >= rowBytes &&
                                (long)plane.StartIndex + (long)dstStride * (h - 1) + rowBytes <= cap)
                            {
                                byte* dstBase = dstPtr + plane.StartIndex;
                                if (!is24 && !forceOpaque && srcStride == rowBytes && dstStride == rowBytes)
                                {
                                    long total = (long)rowBytes * h;
                                    System.Buffer.MemoryCopy(srcBase, dstBase, total, total);
                                }
                                else if (is24)
                                {
                                    for (int y = 0; y < h; y++)
                                    {
                                        byte* sRow = srcBase + (long)y * srcStride;
                                        byte* dRow = dstBase + (long)y * dstStride;
                                        int sx = 0;
                                        for (int dx = 0; dx < rowBytes; dx += 4)
                                        {
                                            dRow[dx] = sRow[sx];
                                            dRow[dx + 1] = sRow[sx + 1];
                                            dRow[dx + 2] = sRow[sx + 2];
                                            dRow[dx + 3] = 255;
                                            sx += 3;
                                        }
                                    }
                                }
                                else if (forceOpaque)
                                {
                                    for (int y = 0; y < h; y++)
                                    {
                                        uint* sRow = (uint*)(srcBase + (long)y * srcStride);
                                        uint* dRow = (uint*)(dstBase + (long)y * dstStride);
                                        for (int x = 0; x < w; x++)
                                        {
                                            dRow[x] = sRow[x] | 0xFF000000u;
                                        }
                                    }
                                }
                                else
                                {
                                    for (int y = 0; y < h; y++)
                                    {
                                        System.Buffer.MemoryCopy(srcBase + (long)y * srcStride, dstBase + (long)y * dstStride, rowBytes, rowBytes);
                                    }
                                }
                                SoftwareBitmap ready = sb;
                                sb = null;
                                return ready;
                            }
                        }
                    }
                }
                catch
                {
                    if (sb != null) { sb.Dispose(); sb = null; }
                }

                // Safe fallback via DataWriter when IMemoryBufferByteAccess is unavailable
                byte[] bgra = new byte[w * h * 4];
                fixed (byte* dstBase = bgra)
                {
                    for (int y = 0; y < h; y++)
                    {
                        byte* sRow = srcBase + (long)y * srcStride;
                        byte* dRow = dstBase + (long)y * rowBytes;
                        if (is24)
                        {
                            int sx = 0;
                            for (int dx = 0; dx < rowBytes; dx += 4)
                            {
                                dRow[dx] = sRow[sx];
                                dRow[dx + 1] = sRow[sx + 1];
                                dRow[dx + 2] = sRow[sx + 2];
                                dRow[dx + 3] = 255;
                                sx += 3;
                            }
                        }
                        else if (forceOpaque)
                        {
                            uint* su = (uint*)sRow;
                            uint* du = (uint*)dRow;
                            for (int x = 0; x < w; x++) du[x] = su[x] | 0xFF000000u;
                        }
                        else
                        {
                            System.Buffer.MemoryCopy(sRow, dRow, rowBytes, rowBytes);
                        }
                    }
                }
                IBuffer buffer;
                using (DataWriter dw = new DataWriter())
                {
                    dw.WriteBytes(bgra);
                    buffer = dw.DetachBuffer();
                }
                return SoftwareBitmap.CreateCopyFromBuffer(buffer, BitmapPixelFormat.Bgra8, w, h, alphaMode);
            }
            finally
            {
                if (sb != null) sb.Dispose();
                pBmp.UnlockBits(bd);
            }
        }

        private static unsafe List<OcrItem> RecognizeCore(OcrEngine engine, Bitmap pBmp, int originX, int originY, double scale)
        {
            List<OcrItem> items = new List<OcrItem>();
            using (SoftwareBitmap sb = CreateSoftwareBitmapDirect(pBmp))
            {
                OcrResult ocrResult = AwaitAsync(engine.RecognizeAsync(sb));
                if (ocrResult != null && ocrResult.Lines != null)
                {
                    int idx = 1;
                    double invScale = scale > 0.0 ? (1.0 / scale) : 1.0;
                    foreach (OcrLine line in ocrResult.Lines)
                    {
                        if (line == null || string.IsNullOrWhiteSpace(line.Text)) continue;
                        double minX = double.MaxValue, minY = double.MaxValue;
                        double maxX = double.MinValue, maxY = double.MinValue;
                        foreach (OcrWord word in line.Words)
                        {
                            Windows.Foundation.Rect r = word.BoundingRect;
                            if (r.X < minX) minX = r.X;
                            if (r.Y < minY) minY = r.Y;
                            if (r.X + r.Width > maxX) maxX = r.X + r.Width;
                            if (r.Y + r.Height > maxY) maxY = r.Y + r.Height;
                        }
                        if (maxX <= minX || maxY <= minY) continue;

                        OcrItem item = new OcrItem();
                        item.Index = idx++;
                        item.Text = line.Text.Trim();
                        item.Left = originX + (int)Math.Round(minX * invScale);
                        item.Top = originY + (int)Math.Round(minY * invScale);
                        item.Right = originX + (int)Math.Round(maxX * invScale);
                        item.Bottom = originY + (int)Math.Round(maxY * invScale);
                        item.Cx = (item.Left + item.Right) / 2;
                        item.Cy = (item.Top + item.Bottom) / 2;
                        items.Add(item);
                    }
                }
            }
            return items;
        }

        private static T AwaitAsync<T>(IAsyncOperation<T> op)
        {
            using (ManualResetEventSlim mre = new ManualResetEventSlim(false))
            {
                T result = default(T);
                Exception err = null;
                int disposed = 0;
                op.Completed = delegate(IAsyncOperation<T> asyncInfo, AsyncStatus status)
                {
                    try
                    {
                        if (status == AsyncStatus.Completed)
                            result = asyncInfo.GetResults();
                        else if (asyncInfo.ErrorCode != null)
                            err = asyncInfo.ErrorCode;
                    }
                    catch (Exception ex) { err = ex; }
                    finally
                    {
                        if (System.Threading.Interlocked.CompareExchange(ref disposed, 0, 0) == 0)
                        {
                            try { mre.Set(); } catch (ObjectDisposedException) { }
                        }
                    }
                };
                bool signaled = mre.Wait(10000);
                System.Threading.Interlocked.Exchange(ref disposed, 1);
                if (!signaled)
                {
                    try { op.Cancel(); } catch { }
                    throw new TimeoutException("WinRT OCR operation timed out");
                }
                try { op.Close(); } catch { }
                if (err != null) throw err;
                return result;
            }
        }
    }
}
