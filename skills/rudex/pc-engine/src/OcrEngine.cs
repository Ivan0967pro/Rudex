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
        private static readonly object EngineLock = new object();
        private static readonly Dictionary<string, OcrEngine> EngineCache = new Dictionary<string, OcrEngine>(StringComparer.OrdinalIgnoreCase);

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
                        // Cache fallback engine only under its actual language tag, never under requested key (e.g. don't poison "ru" with "en-US")
                        EngineCache[actualTag] = eng;
                    }
                }
                return eng;
            }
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
            // keep 1080p/1440p captures 1:1 native pixels for zero GDI+ resample latency AND crisp small-font OCR recall!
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
                     bmp.PixelFormat != PixelFormat.Format32bppRgb)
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
                // Fallback for games / OpenGL menus (e.g. Minecraft pixelated white text on stone buttons):
                // extract bright text into crisp black-on-white high-contrast mask via fast unsafe scan!
                if (items.Count < 3)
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
                sbd = src.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
                dbd = dst.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.WriteOnly, PixelFormat.Format32bppPArgb);
                byte* sp = (byte*)sbd.Scan0.ToPointer();
                byte* dp = (byte*)dbd.Scan0.ToPointer();
                int sStride = sbd.Stride;
                int dStride = dbd.Stride;
                for (int y = 0; y < h; y++)
                {
                    byte* sRow = sp + y * sStride;
                    byte* dRow = dp + y * dStride;
                    for (int x = 0; x < w; x++)
                    {
                        int off = x * 4;
                        int b = sRow[off];
                        int g = sRow[off + 1];
                        int r = sRow[off + 2];
                        int luma = (r * 77 + g * 150 + b * 29) >> 8;
                        byte v = (luma >= 195) ? (byte)0 : (byte)255;
                        dRow[off] = v;
                        dRow[off + 1] = v;
                        dRow[off + 2] = v;
                        dRow[off + 3] = 255;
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

        private static unsafe List<OcrItem> RecognizeCore(OcrEngine engine, Bitmap pBmp, int originX, int originY, double scale)
        {
            List<OcrItem> items = new List<OcrItem>();
            int w = pBmp.Width;
            int h = pBmp.Height;
            byte[] bgra = new byte[w * h * 4];
            PixelFormat lockFmt = (pBmp.PixelFormat == PixelFormat.Format32bppPArgb) ? PixelFormat.Format32bppPArgb : PixelFormat.Format32bppArgb;
            bool forceOpaque = (pBmp.PixelFormat == PixelFormat.Format32bppRgb);
            BitmapData bd = pBmp.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, lockFmt);
            try
            {
                int rowBytes = w * 4;
                if (!forceOpaque && bd.Stride == rowBytes)
                {
                    Marshal.Copy(bd.Scan0, bgra, 0, bgra.Length);
                }
                else
                {
                    byte* srcBase = (byte*)bd.Scan0.ToPointer();
                    fixed (byte* dstBase = bgra)
                    {
                        for (int y = 0; y < h; y++)
                        {
                            byte* sRow = srcBase + y * bd.Stride;
                            byte* dRow = dstBase + y * rowBytes;
                            if (forceOpaque)
                            {
                                for (int x = 0; x < rowBytes; x += 4)
                                {
                                    dRow[x] = sRow[x];
                                    dRow[x + 1] = sRow[x + 1];
                                    dRow[x + 2] = sRow[x + 2];
                                    dRow[x + 3] = 255;
                                }
                            }
                            else
                            {
                                System.Buffer.MemoryCopy(sRow, dRow, rowBytes, rowBytes);
                            }
                        }
                    }
                }
            }
            finally
            {
                pBmp.UnlockBits(bd);
            }

            IBuffer buffer;
            using (DataWriter dw = new DataWriter())
            {
                dw.WriteBytes(bgra);
                buffer = dw.DetachBuffer();
            }
            BitmapAlphaMode alphaMode = forceOpaque
                ? BitmapAlphaMode.Ignore
                : ((lockFmt == PixelFormat.Format32bppPArgb) ? BitmapAlphaMode.Premultiplied : BitmapAlphaMode.Straight);
            using (SoftwareBitmap sb = SoftwareBitmap.CreateCopyFromBuffer(
                buffer, BitmapPixelFormat.Bgra8, w, h, alphaMode))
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
                if (err != null) throw err;
                return result;
            }
        }
    }
}
