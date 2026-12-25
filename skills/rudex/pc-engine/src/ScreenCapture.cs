using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;

namespace WinPilot
{
    public class ScanCardBadge
    {
        public int ScanId;
        public int PageIndex;
        public string Name;
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
        public int Cx;
        public int Cy;
    }

    public class FrameMetrics32
    {
        public byte[] Luma16;
        public int VividCells;
        public int EdgeEnergy;
        public int NonWhiteCells;
    }

    public class CaptureResult
    {
        public string Path;
        public int OrigX;
        public int OrigY;
        public int OrigWidth;
        public int OrigHeight;
        public int OutWidth;
        public int OutHeight;
        public double Scale;
        public string Base64Jpeg;
        public string MimeType;
        public string FrameHash;
        public bool IsBlankFallback;
        public string CaptureMethod;
        public string CaptureWarning;
    }

    public static class ScreenCapture
    {
        public static readonly string TempDir = System.IO.Path.Combine(System.IO.Path.GetTempPath(), "rudex_pc");
        private static ImageCodecInfo _jpegCodec;
        private static int _captureCounter;

        private static ImageCodecInfo GetJpegCodec()
        {
            if (_jpegCodec != null) return _jpegCodec;
            ImageCodecInfo[] codecs = ImageCodecInfo.GetImageEncoders();
            for (int i = 0; i < codecs.Length; i++)
            {
                if (codecs[i].FormatID == ImageFormat.Jpeg.Guid)
                {
                    _jpegCodec = codecs[i];
                    break;
                }
            }
            return _jpegCodec;
        }

        private const int MaxCaptureDim = 8192;

        [System.Runtime.CompilerServices.MethodImpl(System.Runtime.CompilerServices.MethodImplOptions.NoInlining)]
        private static bool SuspendHudForCapture()
        {
            return LiveHudOverlay.SuspendForCapture();
        }

        [System.Runtime.CompilerServices.MethodImpl(System.Runtime.CompilerServices.MethodImplOptions.NoInlining)]
        private static void ResumeHudAfterCapture()
        {
            LiveHudOverlay.ResumeAfterCapture();
        }

        public static Bitmap CaptureRegion(int x, int y, int width, int height)
        {
            if (width <= 0 || height <= 0 || width > MaxCaptureDim || height > MaxCaptureDim)
                throw new ArgumentException("Invalid capture dimensions (must be 1.." + MaxCaptureDim + ")");

            bool hudHidden = PcConfig.Current.HudEnabled && SuspendHudForCapture();
            IntPtr hScreenDC = IntPtr.Zero;
            IntPtr hMemDC = IntPtr.Zero;
            IntPtr hBitmap = IntPtr.Zero;
            IntPtr hOld = IntPtr.Zero;
            try
            {
                hScreenDC = NativeWin32.GetDC(IntPtr.Zero);
                if (hScreenDC == IntPtr.Zero) throw new InvalidOperationException("GetDC failed");
                hMemDC = NativeWin32.CreateCompatibleDC(hScreenDC);
                if (hMemDC == IntPtr.Zero) throw new InvalidOperationException("CreateCompatibleDC failed");
                hBitmap = NativeWin32.CreateCompatibleBitmap(hScreenDC, width, height);
                if (hBitmap == IntPtr.Zero) throw new InvalidOperationException("CreateCompatibleBitmap failed");
                hOld = NativeWin32.SelectObject(hMemDC, hBitmap);
                if (hOld == IntPtr.Zero) throw new InvalidOperationException("SelectObject failed");
                NativeWin32.BitBlt(hMemDC, 0, 0, width, height, hScreenDC, x, y, NativeWin32.SRCCOPY);
                NativeWin32.SelectObject(hMemDC, hOld);
                hOld = IntPtr.Zero;
                return Image.FromHbitmap(hBitmap);
            }
            finally
            {
                if (hMemDC != IntPtr.Zero && hOld != IntPtr.Zero) NativeWin32.SelectObject(hMemDC, hOld);
                if (hBitmap != IntPtr.Zero) NativeWin32.DeleteObject(hBitmap);
                if (hMemDC != IntPtr.Zero) NativeWin32.DeleteDC(hMemDC);
                if (hScreenDC != IntPtr.Zero) NativeWin32.ReleaseDC(IntPtr.Zero, hScreenDC);
                if (hudHidden) ResumeHudAfterCapture();
            }
        }

        [DllImport("gdi32.dll")]
        private static extern bool SetBrushOrgEx(IntPtr hdc, int x, int y, IntPtr lppt);

        private static Bitmap CaptureRegionScaled(int x, int y, int srcWidth, int srcHeight, int dstWidth, int dstHeight)
        {
            if (srcWidth <= 0 || srcHeight <= 0 || dstWidth <= 0 || dstHeight <= 0 || dstWidth > MaxCaptureDim || dstHeight > MaxCaptureDim)
                throw new ArgumentException("Invalid scaled capture dimensions (must be 1.." + MaxCaptureDim + ")");

            bool hudHidden = PcConfig.Current.HudEnabled && SuspendHudForCapture();
            IntPtr hScreenDC = IntPtr.Zero;
            IntPtr hMemDC = IntPtr.Zero;
            IntPtr hBitmap = IntPtr.Zero;
            IntPtr hOld = IntPtr.Zero;
            try
            {
                hScreenDC = NativeWin32.GetDC(IntPtr.Zero);
                if (hScreenDC == IntPtr.Zero) throw new InvalidOperationException("GetDC failed");
                hMemDC = NativeWin32.CreateCompatibleDC(hScreenDC);
                if (hMemDC == IntPtr.Zero) throw new InvalidOperationException("CreateCompatibleDC failed");
                hBitmap = NativeWin32.CreateCompatibleBitmap(hScreenDC, dstWidth, dstHeight);
                if (hBitmap == IntPtr.Zero) throw new InvalidOperationException("CreateCompatibleBitmap failed");
                hOld = NativeWin32.SelectObject(hMemDC, hBitmap);
                if (hOld == IntPtr.Zero) throw new InvalidOperationException("SelectObject failed");
                NativeWin32.SetStretchBltMode(hMemDC, 4); // HALFTONE
                SetBrushOrgEx(hMemDC, 0, 0, IntPtr.Zero);
                NativeWin32.StretchBlt(hMemDC, 0, 0, dstWidth, dstHeight, hScreenDC, x, y, srcWidth, srcHeight, NativeWin32.SRCCOPY);
                NativeWin32.SelectObject(hMemDC, hOld);
                hOld = IntPtr.Zero;
                return Image.FromHbitmap(hBitmap);
            }
            finally
            {
                if (hMemDC != IntPtr.Zero && hOld != IntPtr.Zero) NativeWin32.SelectObject(hMemDC, hOld);
                if (hBitmap != IntPtr.Zero) NativeWin32.DeleteObject(hBitmap);
                if (hMemDC != IntPtr.Zero) NativeWin32.DeleteDC(hMemDC);
                if (hScreenDC != IntPtr.Zero) NativeWin32.ReleaseDC(IntPtr.Zero, hScreenDC);
                if (hudHidden) ResumeHudAfterCapture();
            }
        }

        public static Bitmap CaptureWindowOrRegion(long hwnd, out int originX, out int originY)
        {
            bool dummyBlank;
            string dummyMethod;
            return CaptureWindowOrRegion(hwnd, out originX, out originY, out dummyBlank, out dummyMethod);
        }

        public static Bitmap CaptureWindowOrRegion(long hwnd, out int originX, out int originY, out bool isBlankFallback, out string captureMethod)
        {
            int dummyRawW, dummyRawH;
            return CaptureWindowOrRegion(hwnd, out originX, out originY, out isBlankFallback, out captureMethod, out dummyRawW, out dummyRawH);
        }

        public static Bitmap CaptureWindowOrRegion(long hwnd, out int originX, out int originY, out bool isBlankFallback, out string captureMethod, out int rawOrigW, out int rawOrigH)
        {
            isBlankFallback = false;
            captureMethod = "fullscreen";
            rawOrigW = 0;
            rawOrigH = 0;
            if (hwnd != 0 && NativeWin32.IsWindow(new IntPtr(hwnd)))
            {
                IntPtr hWndPtr = new IntPtr(hwnd);
                NativeWin32.RECT r = NativeWin32.GetAccurateWindowRect(hWndPtr);
                int w = r.Right - r.Left;
                int h = r.Bottom - r.Top;
                if (w > 0 && h > 0)
                {
                    originX = r.Left;
                    originY = r.Top;
                    rawOrigW = w;
                    rawOrigH = h;
                    bool isMin = NativeWin32.IsIconic(hWndPtr);
                    bool isFg = (NativeWin32.GetForegroundWindow() == hWndPtr) && !isMin;
                    int safeW = Math.Min(MaxCaptureDim, Math.Max(1, w));
                    int safeH = Math.Min(MaxCaptureDim, Math.Max(1, h));
                    // Only BitBlt screen coords when the target window itself is actually foreground;
                    // for unfocused/covered windows (including DirectX/OpenGL/Java apps), try PrintWindow first
                    // so an unrelated foreground window covering the target is never leaked.
                    Bitmap fgBmp = null;
                    try
                    {
                        if (isFg)
                        {
                            fgBmp = CaptureRegion(r.Left, r.Top, safeW, safeH);
                            if (!IsLikelyBlank(fgBmp))
                            {
                                Bitmap fgRet = fgBmp;
                                fgBmp = null;
                                captureMethod = "bitblt";
                                return fgRet;
                            }
                        }

                        Bitmap pw2 = TryPrintWindow(hWndPtr, r, NativeWin32.PW_RENDERFULLCONTENT);
                        if (pw2 != null)
                        {
                            if (!IsLikelyBlank(pw2) || (!isFg && !IsAllBlackOrZero(pw2)))
                            {
                                captureMethod = "printwindow_full";
                                return pw2;
                            }
                            pw2.Dispose();
                        }

                        Bitmap pw0 = TryPrintWindow(hWndPtr, r, 0);
                        if (pw0 != null)
                        {
                            if (!IsLikelyBlank(pw0) || (!isFg && !IsAllBlackOrZero(pw0)))
                            {
                                captureMethod = "printwindow";
                                return pw0;
                            }
                            pw0.Dispose();
                        }

                        // Only fall back to screen BitBlt when window is foreground;
                        // reuse the already captured fgBmp instead of BitBlt'ing the screen a second time.
                        if (!isMin && isFg)
                        {
                            captureMethod = "bitblt";
                            if (fgBmp != null)
                            {
                                Bitmap fgRet = fgBmp;
                                fgBmp = null;
                                return fgRet;
                            }
                            return CaptureRegion(r.Left, r.Top, safeW, safeH);
                        }
                    }
                    finally
                    {
                        if (fgBmp != null) fgBmp.Dispose();
                    }
                    isBlankFallback = true;
                    captureMethod = "blank_fallback";
                    Bitmap minFallback = new Bitmap(Math.Min(MaxCaptureDim, Math.Max(16, safeW)), Math.Min(MaxCaptureDim, Math.Max(16, safeH)), PixelFormat.Format24bppRgb);
                    return minFallback;
                }
            }

            if (hwnd != 0)
                throw new InvalidOperationException("Window closed or has no drawable bounds; full desktop capture refused");
            int vx = NativeWin32.GetSystemMetrics(NativeWin32.SM_XVIRTUALSCREEN);
            int vy = NativeWin32.GetSystemMetrics(NativeWin32.SM_YVIRTUALSCREEN);
            int vw = NativeWin32.GetSystemMetrics(NativeWin32.SM_CXVIRTUALSCREEN);
            int vh = NativeWin32.GetSystemMetrics(NativeWin32.SM_CYVIRTUALSCREEN);
            if (vw <= 0 || vh <= 0)
            {
                vx = 0; vy = 0;
                vw = NativeWin32.GetSystemMetrics(NativeWin32.SM_CXSCREEN);
                vh = NativeWin32.GetSystemMetrics(NativeWin32.SM_CYSCREEN);
            }
            originX = vx;
            originY = vy;
            rawOrigW = vw;
            rawOrigH = vh;
            if (vw > MaxCaptureDim || vh > MaxCaptureDim)
            {
                double s = Math.Min((double)MaxCaptureDim / vw, (double)MaxCaptureDim / vh);
                int dstW = Math.Max(1, Math.Min(MaxCaptureDim, (int)Math.Round(vw * s)));
                int dstH = Math.Max(1, Math.Min(MaxCaptureDim, (int)Math.Round(vh * s)));
                captureMethod = "fullscreen_scaled";
                return CaptureRegionScaled(vx, vy, vw, vh, dstW, dstH);
            }
            captureMethod = "fullscreen";
            return CaptureRegion(vx, vy, vw, vh);
        }

        private static Bitmap TryPrintWindow(IntPtr hWndPtr, NativeWin32.RECT accurateRect, uint flags)
        {
            int targetW = Math.Min(MaxCaptureDim, accurateRect.Right - accurateRect.Left);
            int targetH = Math.Min(MaxCaptureDim, accurateRect.Bottom - accurateRect.Top);
            if (targetW <= 0 || targetH <= 0) return null;

            NativeWin32.RECT fullRect;
            int fullW = targetW;
            int fullH = targetH;
            int cropX = 0;
            int cropY = 0;
            if (NativeWin32.GetWindowRect(hWndPtr, out fullRect))
            {
                int fw = Math.Min(MaxCaptureDim, fullRect.Right - fullRect.Left);
                int fh = Math.Min(MaxCaptureDim, fullRect.Bottom - fullRect.Top);
                if (fw >= targetW && fh >= targetH && fw <= targetW + 64 && fh <= targetH + 64)
                {
                    fullW = fw;
                    fullH = fh;
                    cropX = Math.Max(0, Math.Min(fw - targetW, accurateRect.Left - fullRect.Left));
                    cropY = Math.Max(0, Math.Min(fh - targetH, accurateRect.Top - fullRect.Top));
                }
            }

            fullW = Math.Max(1, Math.Min(MaxCaptureDim, fullW));
            fullH = Math.Max(1, Math.Min(MaxCaptureDim, fullH));
            targetW = Math.Max(1, Math.Min(fullW - cropX, targetW));
            targetH = Math.Max(1, Math.Min(fullH - cropY, targetH));

            IntPtr hScreenDC = IntPtr.Zero;
            IntPtr hMemDC = IntPtr.Zero;
            IntPtr hBmp = IntPtr.Zero;
            IntPtr hOld = IntPtr.Zero;
            try
            {
                hScreenDC = NativeWin32.GetDC(IntPtr.Zero);
                if (hScreenDC == IntPtr.Zero) return null;
                hMemDC = NativeWin32.CreateCompatibleDC(hScreenDC);
                if (hMemDC == IntPtr.Zero) return null;
                hBmp = NativeWin32.CreateCompatibleBitmap(hScreenDC, fullW, fullH);
                if (hBmp == IntPtr.Zero) return null;
                hOld = NativeWin32.SelectObject(hMemDC, hBmp);
                if (hOld == IntPtr.Zero) return null;

                if (NativeWin32.PrintWindow(hWndPtr, hMemDC, flags))
                {
                    if (fullW == targetW && fullH == targetH && cropX == 0 && cropY == 0)
                    {
                        NativeWin32.SelectObject(hMemDC, hOld);
                        hOld = IntPtr.Zero;
                        return Image.FromHbitmap(hBmp);
                    }
                    // Direct 32bpp GDI BitBlt crop — avoids full-frame Image.FromHbitmap + GDI+ 24bpp redraw copy (~7.7ms capture + ~7.7ms OCR saved!)
                    IntPtr hCropDC = IntPtr.Zero;
                    IntPtr hCropBmp = IntPtr.Zero;
                    IntPtr hCropOld = IntPtr.Zero;
                    try
                    {
                        hCropDC = NativeWin32.CreateCompatibleDC(hScreenDC);
                        hCropBmp = NativeWin32.CreateCompatibleBitmap(hScreenDC, targetW, targetH);
                        if (hCropDC != IntPtr.Zero && hCropBmp != IntPtr.Zero)
                        {
                            hCropOld = NativeWin32.SelectObject(hCropDC, hCropBmp);
                            if (hCropOld != IntPtr.Zero &&
                                NativeWin32.BitBlt(hCropDC, 0, 0, targetW, targetH, hMemDC, cropX, cropY, NativeWin32.SRCCOPY))
                            {
                                NativeWin32.SelectObject(hCropDC, hCropOld);
                                hCropOld = IntPtr.Zero;
                                return Image.FromHbitmap(hCropBmp);
                            }
                        }
                    }
                    finally
                    {
                        if (hCropDC != IntPtr.Zero && hCropOld != IntPtr.Zero) NativeWin32.SelectObject(hCropDC, hCropOld);
                        if (hCropBmp != IntPtr.Zero) NativeWin32.DeleteObject(hCropBmp);
                        if (hCropDC != IntPtr.Zero) NativeWin32.DeleteDC(hCropDC);
                    }
                    NativeWin32.SelectObject(hMemDC, hOld);
                    hOld = IntPtr.Zero;
                    using (Bitmap fullBmp = Image.FromHbitmap(hBmp))
                    {
                        Bitmap cropped = new Bitmap(targetW, targetH, PixelFormat.Format32bppRgb);
                        try
                        {
                            using (Graphics g = Graphics.FromImage(cropped))
                            {
                                g.DrawImage(fullBmp, new Rectangle(0, 0, targetW, targetH), new Rectangle(cropX, cropY, targetW, targetH), GraphicsUnit.Pixel);
                            }
                            return cropped;
                        }
                        catch
                        {
                            cropped.Dispose();
                            throw;
                        }
                    }
                }
                return null;
            }
            finally
            {
                if (hMemDC != IntPtr.Zero && hOld != IntPtr.Zero) NativeWin32.SelectObject(hMemDC, hOld);
                if (hBmp != IntPtr.Zero) NativeWin32.DeleteObject(hBmp);
                if (hMemDC != IntPtr.Zero) NativeWin32.DeleteDC(hMemDC);
                if (hScreenDC != IntPtr.Zero) NativeWin32.ReleaseDC(IntPtr.Zero, hScreenDC);
            }
        }

        private static PixelFormat GetNativeLockFormat(Bitmap bmp, out int bpp)
        {
            PixelFormat pf = bmp.PixelFormat;
            if (pf == PixelFormat.Format24bppRgb)
            {
                bpp = 3;
                return PixelFormat.Format24bppRgb;
            }
            if (pf == PixelFormat.Format32bppArgb || pf == PixelFormat.Format32bppPArgb || pf == PixelFormat.Format32bppRgb)
            {
                bpp = 4;
                return pf;
            }
            bpp = 4;
            return PixelFormat.Format32bppArgb;
        }

        private static unsafe bool IsAllBlackOrZero(Bitmap bmp)
        {
            if (bmp == null || bmp.Width < 4 || bmp.Height < 4) return true;
            int w = bmp.Width;
            int h = bmp.Height;
            int bpp;
            PixelFormat lockFmt = GetNativeLockFormat(bmp, out bpp);
            BitmapData bd = bmp.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, lockFmt);
            try
            {
                byte* ptr = (byte*)bd.Scan0.ToPointer();
                int stride = bd.Stride;
                int[] yPts = new int[] { Math.Min(h - 1, 6), Math.Min(h - 1, 22), h / 4, h / 2, (h * 3) / 4, Math.Max(0, h - 8) };
                for (int yi = 0; yi < yPts.Length; yi++)
                {
                    byte* row = ptr + yPts[yi] * stride;
                    for (int xi = 0; xi <= 6; xi++)
                    {
                        int px = Math.Min(w - 1, Math.Max(2, (w * xi) / 6 - 2));
                        int off = px * bpp;
                        if (row[off] > 3 || row[off + 1] > 3 || row[off + 2] > 3) return false;
                    }
                }
                return true;
            }
            finally
            {
                bmp.UnlockBits(bd);
            }
        }

        private static unsafe bool IsLikelyBlank(Bitmap bmp)
        {
            if (bmp == null || bmp.Width < 10 || bmp.Height < 10) return true;
            int w = bmp.Width;
            int h = bmp.Height;
            int bpp;
            PixelFormat lockFmt = GetNativeLockFormat(bmp, out bpp);
            BitmapData bd = bmp.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, lockFmt);
            try
            {
                byte* ptr = (byte*)bd.Scan0.ToPointer();
                int stride = bd.Stride;
                int midOff = (h / 2) * stride + (w / 2) * bpp;
                byte fb = ptr[midOff], fg = ptr[midOff + 1], fr = ptr[midOff + 2];
                // Sample across titlebar, toolbar, borders, and interior so clean white Notepad/Paint windows are NOT misclassified as blank!
                int[] ySamples = new int[]
                {
                    Math.Min(h - 1, 6),
                    Math.Min(h - 1, 22),
                    h / 6,
                    h / 3,
                    h / 2,
                    (h * 2) / 3,
                    (h * 5) / 6,
                    Math.Max(0, h - 6)
                };
                for (int yi = 0; yi < ySamples.Length; yi++)
                {
                    byte* row = ptr + ySamples[yi] * stride;
                    for (int xi = 0; xi <= 6; xi++)
                    {
                        int px = (xi == 0) ? Math.Min(w - 1, 6) : ((xi == 6) ? Math.Max(0, w - 6) : (w * xi) / 6);
                        int off = px * bpp;
                        if (row[off] != fb || row[off + 1] != fg || row[off + 2] != fr) return false;
                    }
                }
                return true;
            }
            finally
            {
                bmp.UnlockBits(bd);
            }
        }

        public static FrameMetrics32 ComputeFrameMetrics32(long hwnd)
        {
            IntPtr targetPtr = new IntPtr(hwnd);
            bool canFastScreenBlt = (hwnd == 0) ||
                (NativeWin32.IsWindow(targetPtr) && NativeWin32.GetForegroundWindow() == targetPtr && !NativeWin32.IsIconic(targetPtr));

            if (canFastScreenBlt)
            {
                int rx, ry, rw, rh;
                if (hwnd != 0)
                {
                    NativeWin32.RECT r = NativeWin32.GetAccurateWindowRect(targetPtr);
                    rx = r.Left; ry = r.Top; rw = r.Right - r.Left; rh = r.Bottom - r.Top;
                }
                else
                {
                    rx = NativeWin32.GetSystemMetrics(NativeWin32.SM_XVIRTUALSCREEN);
                    ry = NativeWin32.GetSystemMetrics(NativeWin32.SM_YVIRTUALSCREEN);
                    rw = NativeWin32.GetSystemMetrics(NativeWin32.SM_CXVIRTUALSCREEN);
                    rh = NativeWin32.GetSystemMetrics(NativeWin32.SM_CYVIRTUALSCREEN);
                    if (rw <= 0 || rh <= 0)
                    {
                        rx = 0; ry = 0;
                        rw = NativeWin32.GetSystemMetrics(NativeWin32.SM_CXSCREEN);
                        rh = NativeWin32.GetSystemMetrics(NativeWin32.SM_CYSCREEN);
                    }
                }
                if (rw > 4 && rh > 4)
                {
                    IntPtr hScreenDC = IntPtr.Zero;
                    IntPtr hMemDC = IntPtr.Zero;
                    IntPtr hBmp32 = IntPtr.Zero;
                    IntPtr hOld = IntPtr.Zero;
                    try
                    {
                        hScreenDC = NativeWin32.GetDC(IntPtr.Zero);
                        if (hScreenDC != IntPtr.Zero)
                        {
                            hMemDC = NativeWin32.CreateCompatibleDC(hScreenDC);
                            hBmp32 = NativeWin32.CreateCompatibleBitmap(hScreenDC, 32, 32);
                            if (hMemDC != IntPtr.Zero && hBmp32 != IntPtr.Zero)
                            {
                                hOld = NativeWin32.SelectObject(hMemDC, hBmp32);
                                NativeWin32.SetStretchBltMode(hMemDC, 4); // HALFTONE
                                SetBrushOrgEx(hMemDC, 0, 0, IntPtr.Zero);
                                NativeWin32.StretchBlt(hMemDC, 0, 0, 32, 32, hScreenDC, rx, ry, rw, rh, NativeWin32.SRCCOPY);
                                NativeWin32.SelectObject(hMemDC, hOld);
                                hOld = IntPtr.Zero;
                                using (Bitmap small32 = Image.FromHbitmap(hBmp32))
                                {
                                    return ExtractMetrics32(small32);
                                }
                            }
                        }
                    }
                    finally
                    {
                        if (hMemDC != IntPtr.Zero && hOld != IntPtr.Zero) NativeWin32.SelectObject(hMemDC, hOld);
                        if (hBmp32 != IntPtr.Zero) NativeWin32.DeleteObject(hBmp32);
                        if (hMemDC != IntPtr.Zero) NativeWin32.DeleteDC(hMemDC);
                        if (hScreenDC != IntPtr.Zero) NativeWin32.ReleaseDC(IntPtr.Zero, hScreenDC);
                    }
                }
            }

            int ox, oy;
            using (Bitmap bmp = CaptureWindowOrRegion(hwnd, out ox, out oy))
            {
                using (Bitmap small = new Bitmap(32, 32, PixelFormat.Format32bppArgb))
                {
                    using (Graphics g = Graphics.FromImage(small))
                    {
                        g.InterpolationMode = InterpolationMode.Bilinear;
                        g.DrawImage(bmp, 0, 0, 32, 32);
                    }
                    return ExtractMetrics32(small);
                }
            }
        }

        private static unsafe FrameMetrics32 ExtractMetrics32(Bitmap small32)
        {
            FrameMetrics32 m = new FrameMetrics32();
            byte[] luma16 = new byte[256];
            byte[] luma32 = new byte[1024];
            int vivid = 0;
            int nonWhite = 0;
            BitmapData bd = small32.LockBits(new Rectangle(0, 0, 32, 32), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
            try
            {
                byte* basePtr = (byte*)bd.Scan0.ToPointer();
                int stride = bd.Stride;
                for (int y = 0; y < 32; y++)
                {
                    byte* row = basePtr + y * stride;
                    bool inBodyY = (y >= 6 && y <= 30);
                    for (int x = 0; x < 32; x++)
                    {
                        int off = x * 4;
                        int b = row[off];
                        int gr = row[off + 1];
                        int r = row[off + 2];
                        int lum = (r * 77 + gr * 150 + b * 29) >> 8;
                        luma32[y * 32 + x] = (byte)lum;

                        if (inBodyY && x >= 4 && x <= 30)
                        {
                            int maxC = r > gr ? (r > b ? r : b) : (gr > b ? gr : b);
                            int minC = r < gr ? (r < b ? r : b) : (gr < b ? gr : b);
                            int sat = maxC - minC;
                            if (sat >= 22 || (lum >= 82 && lum <= 236)) vivid++;
                            if (lum < 242) nonWhite++;
                        }
                    }
                }
            }
            finally
            {
                small32.UnlockBits(bd);
            }

            // Downsample 32x32 luma -> 16x16 luma hash (2x2 box average) for noise-resistant diffing
            for (int gy = 0; gy < 16; gy++)
            {
                int sy = gy * 2;
                for (int gx = 0; gx < 16; gx++)
                {
                    int sx = gx * 2;
                    int avg = (luma32[sy * 32 + sx] + luma32[sy * 32 + sx + 1] +
                               luma32[(sy + 1) * 32 + sx] + luma32[(sy + 1) * 32 + sx + 1]) >> 2;
                    luma16[gy * 16 + gx] = (byte)avg;
                }
            }

            // Compute structural edge energy in body region (detects rendered dark/light text & UI even with low saturation!)
            int edgeEnergy = 0;
            for (int y = 6; y < 30; y++)
            {
                int rowOff = y * 32;
                for (int x = 4; x < 30; x++)
                {
                    int c = luma32[rowOff + x];
                    int dx = c - luma32[rowOff + x + 1];
                    if (dx < 0) dx = -dx;
                    int dy = c - luma32[rowOff + 32 + x];
                    if (dy < 0) dy = -dy;
                    if (dx >= 18 || dy >= 18) edgeEnergy++;
                }
            }

            m.Luma16 = luma16;
            m.VividCells = vivid;
            m.EdgeEnergy = edgeEnergy;
            m.NonWhiteCells = nonWhite;
            return m;
        }

        public static byte[] ComputeFrameHash(long hwnd)
        {
            // Fast 0.15ms GDI StretchBlt path when foreground or full-screen (avoids 14MB full-frame Bitmap GC churn)
            IntPtr targetPtr = new IntPtr(hwnd);
            bool canFastScreenBlt = (hwnd == 0) ||
                (NativeWin32.IsWindow(targetPtr) && NativeWin32.GetForegroundWindow() == targetPtr && !NativeWin32.IsIconic(targetPtr));

            if (canFastScreenBlt)
            {
                int rx, ry, rw, rh;
                if (hwnd != 0)
                {
                    NativeWin32.RECT r = NativeWin32.GetAccurateWindowRect(targetPtr);
                    rx = r.Left; ry = r.Top; rw = r.Right - r.Left; rh = r.Bottom - r.Top;
                }
                else
                {
                    rx = NativeWin32.GetSystemMetrics(NativeWin32.SM_XVIRTUALSCREEN);
                    ry = NativeWin32.GetSystemMetrics(NativeWin32.SM_YVIRTUALSCREEN);
                    rw = NativeWin32.GetSystemMetrics(NativeWin32.SM_CXVIRTUALSCREEN);
                    rh = NativeWin32.GetSystemMetrics(NativeWin32.SM_CYVIRTUALSCREEN);
                    if (rw <= 0 || rh <= 0)
                    {
                        rx = 0; ry = 0;
                        rw = NativeWin32.GetSystemMetrics(NativeWin32.SM_CXSCREEN);
                        rh = NativeWin32.GetSystemMetrics(NativeWin32.SM_CYSCREEN);
                    }
                }
                if (rw > 4 && rh > 4)
                {
                    IntPtr hScreenDC = IntPtr.Zero;
                    IntPtr hMemDC = IntPtr.Zero;
                    IntPtr hBmp16 = IntPtr.Zero;
                    IntPtr hOld = IntPtr.Zero;
                    try
                    {
                        hScreenDC = NativeWin32.GetDC(IntPtr.Zero);
                        if (hScreenDC != IntPtr.Zero)
                        {
                            hMemDC = NativeWin32.CreateCompatibleDC(hScreenDC);
                            hBmp16 = NativeWin32.CreateCompatibleBitmap(hScreenDC, 16, 16);
                            if (hMemDC != IntPtr.Zero && hBmp16 != IntPtr.Zero)
                            {
                                hOld = NativeWin32.SelectObject(hMemDC, hBmp16);
                                NativeWin32.SetStretchBltMode(hMemDC, 4); // HALFTONE
                                SetBrushOrgEx(hMemDC, 0, 0, IntPtr.Zero);
                                NativeWin32.StretchBlt(hMemDC, 0, 0, 16, 16, hScreenDC, rx, ry, rw, rh, NativeWin32.SRCCOPY);
                                NativeWin32.SelectObject(hMemDC, hOld);
                                hOld = IntPtr.Zero;
                                using (Bitmap smallFast = Image.FromHbitmap(hBmp16))
                                {
                                    return ExtractLuma16(smallFast);
                                }
                            }
                        }
                    }
                    finally
                    {
                        if (hMemDC != IntPtr.Zero && hOld != IntPtr.Zero) NativeWin32.SelectObject(hMemDC, hOld);
                        if (hBmp16 != IntPtr.Zero) NativeWin32.DeleteObject(hBmp16);
                        if (hMemDC != IntPtr.Zero) NativeWin32.DeleteDC(hMemDC);
                        if (hScreenDC != IntPtr.Zero) NativeWin32.ReleaseDC(IntPtr.Zero, hScreenDC);
                    }
                }
            }

            int ox, oy;
            bool blank;
            string method;
            using (Bitmap bmp = CaptureWindowOrRegion(hwnd, out ox, out oy, out blank, out method))
            {
                if (blank) throw new InvalidOperationException("Cannot sample a blank or unavailable window");
                using (Bitmap small = new Bitmap(16, 16, PixelFormat.Format32bppArgb))
                {
                    using (Graphics g = Graphics.FromImage(small))
                    {
                        g.InterpolationMode = InterpolationMode.Bilinear;
                        g.DrawImage(bmp, 0, 0, 16, 16);
                    }
                    return ExtractLuma16(small);
                }
            }
        }

        private static byte[] ExtractLuma16(Bitmap small)
        {
            byte[] luma = new byte[256];
            BitmapData bd = small.LockBits(new Rectangle(0, 0, 16, 16), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
            try
            {
                byte[] raw = new byte[16 * 16 * 4];
                Marshal.Copy(bd.Scan0, raw, 0, raw.Length);
                for (int i = 0; i < 256; i++)
                {
                    int b = raw[i * 4];
                    int gr = raw[i * 4 + 1];
                    int r = raw[i * 4 + 2];
                    luma[i] = (byte)((r * 77 + gr * 150 + b * 29) >> 8);
                }
            }
            finally
            {
                small.UnlockBits(bd);
            }
            return luma;
        }

        public static double FrameHashDiff(byte[] a, byte[] b, out int maxCellDiff)
        {
            maxCellDiff = 0;
            if (a == null || b == null || a.Length != b.Length)
            {
                maxCellDiff = 255;
                return 255.0;
            }
            int sum = 0;
            for (int i = 0; i < a.Length; i++)
            {
                int d = a[i] - b[i];
                if (d < 0) d = -d;
                if (d > maxCellDiff) maxCellDiff = d;
                sum += d;
            }
            return (double)sum / a.Length;
        }

        public static CaptureResult SaveAnnotatedScreenshot(
            long hwnd,
            List<ElementInfo> elements,
            bool somOverlay,
            bool showGrid,
            int maxWidth,
            int quality,
            string outPath,
            bool includeBase64)
        {
            return SaveAnnotatedScreenshot(hwnd, elements, somOverlay, showGrid, maxWidth, quality, outPath, includeBase64, true);
        }

        public static unsafe ulong ComputeDHash64(Bitmap bmp)
        {
            if (bmp == null || bmp.Width <= 0 || bmp.Height <= 0) return 0UL;
            int w = bmp.Width;
            int h = bmp.Height;
            int bpp;
            PixelFormat lockFmt = GetNativeLockFormat(bmp, out bpp);
            BitmapData bd = bmp.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, lockFmt);
            try
            {
                // Unsafe 9x8 cell-averaged luma sampler (8x8 = 64 samples/cell = 4,608 pixels total):
                // ~50-100x faster than GDI+ HighQualityBilinear on 1440p (~0.1ms vs 17.5ms) with high stability & sensitivity.
                byte* basePtr = (byte*)bd.Scan0.ToPointer();
                int stride = bd.Stride;
                int subX = Math.Min(8, Math.Max(1, w / 9));
                int subY = Math.Min(8, Math.Max(1, h / 8));
                int* xOffs = stackalloc int[9 * 8];
                for (int cx = 0; cx < 9; cx++)
                {
                    int x0 = (cx * w) / 9;
                    int x1 = ((cx + 1) * w) / 9;
                    int cw = x1 - x0;
                    if (cw < 1) cw = 1;
                    for (int sx = 0; sx < subX; sx++)
                    {
                        int px = x0 + ((sx * 2 + 1) * cw) / (subX * 2);
                        if (px >= w) px = w - 1;
                        xOffs[cx * 8 + sx] = px * bpp;
                    }
                }

                ulong hash = 0UL;
                int bit = 0;
                int* rowLuma = stackalloc int[9];
                for (int cy = 0; cy < 8; cy++)
                {
                    for (int cx = 0; cx < 9; cx++) rowLuma[cx] = 0;
                    int y0 = (cy * h) / 8;
                    int y1 = ((cy + 1) * h) / 8;
                    int ch = y1 - y0;
                    if (ch < 1) ch = 1;
                    for (int sy = 0; sy < subY; sy++)
                    {
                        int py = y0 + ((sy * 2 + 1) * ch) / (subY * 2);
                        if (py >= h) py = h - 1;
                        byte* row = basePtr + py * stride;
                        for (int cx = 0; cx < 9; cx++)
                        {
                            int sum = 0;
                            int xBase = cx * 8;
                            for (int sx = 0; sx < subX; sx++)
                            {
                                int off = xOffs[xBase + sx];
                                sum += (row[off + 2] * 77 + row[off + 1] * 150 + row[off] * 29) >> 8;
                            }
                            rowLuma[cx] += sum;
                        }
                    }
                    int prev = rowLuma[0];
                    for (int cx = 1; cx < 9; cx++)
                    {
                        int cur = rowLuma[cx];
                        if (cur > prev) hash |= (1UL << bit);
                        prev = cur;
                        bit++;
                    }
                }
                return hash;
            }
            finally
            {
                bmp.UnlockBits(bd);
            }
        }

        private static unsafe Bitmap FastDownscale24(Bitmap src, int outW, int outH)
        {
            int srcW = src.Width;
            int srcH = src.Height;
            int sBpp;
            PixelFormat lockFmt = GetNativeLockFormat(src, out sBpp);
            Bitmap dst = new Bitmap(outW, outH, PixelFormat.Format24bppRgb);
            BitmapData sbd = null;
            BitmapData dbd = null;
            bool ok = false;
            try
            {
                sbd = src.LockBits(new Rectangle(0, 0, srcW, srcH), ImageLockMode.ReadOnly, lockFmt);
                dbd = dst.LockBits(new Rectangle(0, 0, outW, outH), ImageLockMode.WriteOnly, PixelFormat.Format24bppRgb);
                byte* sp = (byte*)sbd.Scan0.ToPointer();
                byte* dp = (byte*)dbd.Scan0.ToPointer();
                int sStride = sbd.Stride;
                int dStride = dbd.Stride;

                if (srcW == outW * 2 && srcH == outH * 2)
                {
                    // Exact 2x2 box average (e.g. 2560x1440 -> 1280x720): crisp anti-aliased text, ~6-8x faster than GDI+ DrawImage!
                    int sBpp2 = sBpp * 2;
                    for (int y = 0; y < outH; y++)
                    {
                        byte* r0 = sp + ((long)y * 2) * sStride;
                        byte* r1 = r0 + sStride;
                        byte* dRow = dp + (long)y * dStride;
                        int sx = 0;
                        int dx = 0;
                        for (int x = 0; x < outW; x++)
                        {
                            int sx1 = sx + sBpp;
                            dRow[dx]     = (byte)((r0[sx]     + r0[sx1]     + r1[sx]     + r1[sx1]     + 2) >> 2);
                            dRow[dx + 1] = (byte)((r0[sx + 1] + r0[sx1 + 1] + r1[sx + 1] + r1[sx1 + 1] + 2) >> 2);
                            dRow[dx + 2] = (byte)((r0[sx + 2] + r0[sx1 + 2] + r1[sx + 2] + r1[sx1 + 2] + 2) >> 2);
                            sx += sBpp2;
                            dx += 3;
                        }
                    }
                }
                else
                {
                    // General 2x2 fixed-point bilinear downscale (16.16)
                    int stepX = (int)(((long)srcW << 16) / outW);
                    int stepY = (int)(((long)srcH << 16) / outH);
                    int maxSx = srcW - 1;
                    int maxSy = srcH - 1;
                    int[] xOff0 = new int[outW];
                    int[] xOff1 = new int[outW];
                    int[] xFrac = new int[outW];
                    int fx = stepX >> 1;
                    for (int x = 0; x < outW; x++)
                    {
                        int ix = fx >> 16;
                        if (ix < 0) ix = 0;
                        if (ix > maxSx) ix = maxSx;
                        int ix1 = ix < maxSx ? ix + 1 : maxSx;
                        xOff0[x] = ix * sBpp;
                        xOff1[x] = ix1 * sBpp;
                        xFrac[x] = (fx >> 8) & 255;
                        fx += stepX;
                    }
                    int fy = stepY >> 1;
                    fixed (int* pX0 = xOff0, pX1 = xOff1, pXf = xFrac)
                    {
                        for (int y = 0; y < outH; y++)
                        {
                            int iy = fy >> 16;
                            if (iy < 0) iy = 0;
                            if (iy > maxSy) iy = maxSy;
                            int iy1 = iy < maxSy ? iy + 1 : maxSy;
                            int wy = (fy >> 8) & 255;
                            int iwy = 256 - wy;
                            byte* r0 = sp + (long)iy * sStride;
                            byte* r1 = sp + (long)iy1 * sStride;
                            byte* dRow = dp + (long)y * dStride;
                            int dx = 0;
                            for (int x = 0; x < outW; x++)
                            {
                                int o0 = pX0[x];
                                int o1 = pX1[x];
                                int wx = pXf[x];
                                int iwx = 256 - wx;
                                int b0 = r0[o0] * iwx + r0[o1] * wx;
                                int b1 = r1[o0] * iwx + r1[o1] * wx;
                                int g0 = r0[o0 + 1] * iwx + r0[o1 + 1] * wx;
                                int g1 = r1[o0 + 1] * iwx + r1[o1 + 1] * wx;
                                int c0 = r0[o0 + 2] * iwx + r0[o1 + 2] * wx;
                                int c1 = r1[o0 + 2] * iwx + r1[o1 + 2] * wx;
                                dRow[dx]     = (byte)((b0 * iwy + b1 * wy + 32768) >> 16);
                                dRow[dx + 1] = (byte)((g0 * iwy + g1 * wy + 32768) >> 16);
                                dRow[dx + 2] = (byte)((c0 * iwy + c1 * wy + 32768) >> 16);
                                dx += 3;
                            }
                            fy += stepY;
                        }
                    }
                }
                ok = true;
                return dst;
            }
            finally
            {
                if (dbd != null) dst.UnlockBits(dbd);
                if (sbd != null) src.UnlockBits(sbd);
                if (!ok) dst.Dispose();
            }
        }

        public static string FormatDHashHex(ulong hash)
        {
            return hash.ToString("x16", System.Globalization.CultureInfo.InvariantCulture);
        }

        public static bool TryParseDHashHex(string hex, out ulong value)
        {
            value = 0UL;
            if (string.IsNullOrEmpty(hex)) return false;
            string s = hex.Trim();
            if (s.StartsWith("0x", StringComparison.OrdinalIgnoreCase)) s = s.Substring(2);
            if (s.Length == 0 || s.Length > 16) return false;
            return ulong.TryParse(s, System.Globalization.NumberStyles.HexNumber, System.Globalization.CultureInfo.InvariantCulture, out value);
        }

        public static int HammingDistance64(ulong a, ulong b)
        {
            ulong x = a ^ b;
            int cnt = 0;
            while (x != 0UL)
            {
                x &= (x - 1UL);
                cnt++;
            }
            return cnt;
        }

        public static ulong ComputeWindowDHash64(long hwnd)
        {
            // Use the exact same capture + HighQualityBilinear ComputeDHash64 pipeline as SaveAnnotatedScreenshotIfChanged
            // so wait_change and screenshot(only_if_changed:true) produce bit-for-bit identical 64-bit hashes (no COLORONCOLOR vs Bilinear drift).
            int ox, oy;
            bool blank;
            string method;
            using (Bitmap bmp = CaptureWindowOrRegion(hwnd, out ox, out oy, out blank, out method))
            {
                if (blank) throw new InvalidOperationException("Cannot hash a blank or unavailable window");
                return ComputeDHash64(bmp);
            }
        }

        public static string ComputeWindowDHashHex(long hwnd)
        {
            return FormatDHashHex(ComputeWindowDHash64(hwnd));
        }

        public static CaptureResult SaveAnnotatedScreenshot(
            long hwnd,
            List<ElementInfo> elements,
            bool somOverlay,
            bool showGrid,
            int maxWidth,
            int quality,
            string outPath,
            bool includeBase64,
            bool saveToDisk)
        {
            bool dummyUnchanged;
            string dummyHash;
            return SaveAnnotatedScreenshotIfChanged(hwnd, elements, somOverlay, showGrid, maxWidth, quality, outPath, includeBase64, saveToDisk, null, -1, out dummyUnchanged, out dummyHash);
        }

        public static CaptureResult SaveAnnotatedScreenshotIfChanged(
            long hwnd,
            List<ElementInfo> elements,
            bool somOverlay,
            bool showGrid,
            int maxWidth,
            int quality,
            string outPath,
            bool includeBase64,
            bool saveToDisk,
            string sinceHash,
            int maxHamming,
            out bool unchanged,
            out string frameHash)
        {
            unchanged = false;
            frameHash = "";
            int ox, oy, rawW, rawH;
            bool isBlankFallback;
            string captureMethod;
            using (Bitmap src = CaptureWindowOrRegion(hwnd, out ox, out oy, out isBlankFallback, out captureMethod, out rawW, out rawH))
            {
                if (isBlankFallback)
                {
                    CaptureResult blankRes = new CaptureResult();
                    blankRes.Path = "";
                    blankRes.OrigX = ox;
                    blankRes.OrigY = oy;
                    blankRes.OrigWidth = rawW > 0 ? rawW : src.Width;
                    blankRes.OrigHeight = rawH > 0 ? rawH : src.Height;
                    blankRes.OutWidth = 0;
                    blankRes.OutHeight = 0;
                    blankRes.Scale = 1.0;
                    blankRes.FrameHash = "";
                    blankRes.IsBlankFallback = true;
                    blankRes.CaptureMethod = captureMethod;
                    blankRes.CaptureWarning = "PrintWindow returned blank/unavailable frame (window may be minimized, hardware-accelerated DirectX/OpenGL/Vulkan, or elevated under UIPI)";
                    return blankRes;
                }

                return EncodeScreenshotIfChanged(src, ox, oy, rawW, rawH, captureMethod, elements, somOverlay, showGrid,
                    maxWidth, quality, outPath, includeBase64, saveToDisk, sinceHash, maxHamming, out unchanged, out frameHash);
            }
        }

        // Separate encoding from OS capture so the delta and resize paths can run on memory-only frames.
        internal static CaptureResult EncodeScreenshotIfChanged(Bitmap src, int ox, int oy, int rawW, int rawH,
            string captureMethod, List<ElementInfo> elements, bool somOverlay, bool showGrid, int maxWidth,
            int quality, string outPath, bool includeBase64, bool saveToDisk, string sinceHash, int maxHamming,
            out bool unchanged, out string frameHash)
        {
            unchanged = false;
            ulong curHash = ComputeDHash64(src);
            frameHash = FormatDHashHex(curHash);
            ulong prevHash;
            if (maxHamming >= 0 && TryParseDHashHex(sinceHash, out prevHash) && HammingDistance64(prevHash, curHash) <= maxHamming)
            {
                unchanged = true;
                return null;
            }

            int srcW = src.Width;
            int srcH = src.Height;
            int origW = (captureMethod == "fullscreen_scaled" && rawW > srcW) ? rawW : srcW;
            int origH = (captureMethod == "fullscreen_scaled" && rawH > srcH) ? rawH : srcH;
            double bmpScale = 1.0;
            if (maxWidth > 0 && srcW > maxWidth)
            {
                bmpScale = (double)maxWidth / srcW;
            }
            int outW = Math.Max(1, (int)Math.Round(srcW * bmpScale));
            int outH = Math.Max(1, (int)Math.Round(srcH * bmpScale));
            double scale = (origW == srcW) ? bmpScale : ((double)outW / origW);

            bool needsOverlay = showGrid || (somOverlay && elements != null && elements.Count > 0);
            if (bmpScale >= 0.999 && !needsOverlay)
            {
                // Zero-copy fast path: encode src directly without allocating/redrawing a second Bitmap!
                CaptureResult directRes = SaveJpeg(src, ox, oy, origW, origH, srcW, srcH, scale, quality, outPath, includeBase64, "shot", saveToDisk);
                directRes.FrameHash = frameHash;
                directRes.IsBlankFallback = false;
                directRes.CaptureMethod = captureMethod;
                return directRes;
            }

            Bitmap canvas = (bmpScale < 0.999)
                ? FastDownscale24(src, outW, outH)
                : new Bitmap(outW, outH, PixelFormat.Format24bppRgb);
            using (canvas)
            {
                if (bmpScale >= 0.999 || needsOverlay)
                {
                    using (Graphics g = Graphics.FromImage(canvas))
                    {
                        g.CompositingQuality = CompositingQuality.HighSpeed;
                        g.SmoothingMode = needsOverlay ? SmoothingMode.AntiAlias : SmoothingMode.HighSpeed;
                        if (bmpScale >= 0.999)
                        {
                            g.InterpolationMode = InterpolationMode.NearestNeighbor;
                            g.DrawImage(src, 0, 0, outW, outH);
                        }

                        if (showGrid)
                        {
                            DrawCoordinateGrid(g, ox, oy, origW, origH, outW, outH, scale, 200);
                        }

                        if (somOverlay && elements != null && elements.Count > 0)
                        {
                            DrawSomBadges(g, ox, oy, origW, origH, scale, elements);
                        }
                    }
                }

                CaptureResult res = SaveJpeg(canvas, ox, oy, origW, origH, outW, outH, scale, quality, outPath, includeBase64, "shot", saveToDisk);
                res.FrameHash = frameHash;
                res.IsBlankFallback = false;
                res.CaptureMethod = captureMethod;
                return res;
            }
        }

        internal static Bitmap TryCropFromWindow(long hwnd, int x, int y, int w, int h)
        {
            if (hwnd == 0 || !NativeWin32.IsWindow(new IntPtr(hwnd))) return null;
            int ox, oy;
            bool isBlank;
            string method;
            using (Bitmap winBmp = CaptureWindowOrRegion(hwnd, out ox, out oy, out isBlank, out method))
            {
                if (isBlank || winBmp == null || winBmp.Width <= 0 || winBmp.Height <= 0) return null;
                int relX = x - ox;
                int relY = y - oy;
                // Only crop from target window if requested screen rect actually overlaps the window
                if (relX >= winBmp.Width || relY >= winBmp.Height || relX + w <= 0 || relY + h <= 0)
                    return null;

                Bitmap crop = new Bitmap(w, h, PixelFormat.Format24bppRgb);
                try
                {
                    using (Graphics g = Graphics.FromImage(crop))
                    {
                        g.Clear(Color.Black);
                        g.DrawImage(winBmp, new Rectangle(0, 0, w, h), new Rectangle(relX, relY, w, h), GraphicsUnit.Pixel);
                    }
                    return crop;
                }
                catch
                {
                    crop.Dispose();
                    throw;
                }
            }
        }

        public static CaptureResult SaveCrop(int x, int y, int w, int h, int gridStep, string outPath, bool includeBase64, long fallbackHwnd)
        {
            bool saveToDisk = !string.IsNullOrWhiteSpace(outPath) || !includeBase64;
            return SaveCrop(x, y, w, h, gridStep, outPath, includeBase64, fallbackHwnd, saveToDisk);
        }

        public static CaptureResult SaveCrop(int x, int y, int w, int h, int gridStep, string outPath, bool includeBase64, long fallbackHwnd, bool saveToDisk)
        {
            if (w <= 0 || h <= 0 || w > MaxCaptureDim || h > MaxCaptureDim)
                throw new ArgumentException("Invalid crop dimensions (must be 1.." + MaxCaptureDim + ")");

            if (!string.IsNullOrWhiteSpace(outPath))
                outPath = NativeWin32.ValidateSafeTempOutputPath(outPath, new string[] { ".jpg", ".jpeg", ".png" }, "path");

            Bitmap src = null;
            string captureMethod = "bitblt";
            IntPtr targetPtr = new IntPtr(fallbackHwnd);
            bool hasTargetWin = fallbackHwnd != 0 && NativeWin32.IsWindow(targetPtr);
            bool targetIsFg = hasTargetWin &&
                NativeWin32.GetForegroundWindow() == targetPtr &&
                !NativeWin32.IsIconic(targetPtr);

            // Background-first: when targeting a covered/unfocused window, crop directly from PrintWindow(hwnd)
            // instead of BitBlt'ing whatever foreground window happens to cover those screen coordinates.
            if (hasTargetWin && !targetIsFg)
            {
                src = TryCropFromWindow(fallbackHwnd, x, y, w, h);
                if (src == null)
                {
                    CaptureResult blankCrop = new CaptureResult();
                    blankCrop.Path = "";
                    blankCrop.OrigX = x;
                    blankCrop.OrigY = y;
                    blankCrop.OrigWidth = w;
                    blankCrop.OrigHeight = h;
                    blankCrop.OutWidth = 0;
                    blankCrop.OutHeight = 0;
                    blankCrop.Scale = 1.0;
                    blankCrop.FrameHash = "";
                    blankCrop.IsBlankFallback = true;
                    blankCrop.CaptureMethod = "blank_fallback";
                    blankCrop.CaptureWarning = "Background crop failed: PrintWindow returned blank/unavailable or requested region is outside target window";
                    return blankCrop;
                }
                captureMethod = "printwindow_crop";
            }

            if (src == null)
            {
                src = CaptureRegion(x, y, w, h);
                try
                {
                    if (IsLikelyBlank(src) && hasTargetWin)
                    {
                        Bitmap winCrop = TryCropFromWindow(fallbackHwnd, x, y, w, h);
                        if (winCrop != null)
                        {
                            src.Dispose();
                            src = winCrop;
                            captureMethod = "printwindow_crop";
                        }
                    }
                }
                catch
                {
                    if (src != null) { src.Dispose(); src = null; }
                    throw;
                }
            }

            using (src)
            {
                string cropHash = FormatDHashHex(ComputeDHash64(src));
                if (gridStep > 0)
                {
                    using (Graphics g = Graphics.FromImage(src))
                    {
                        g.SmoothingMode = SmoothingMode.AntiAlias;
                        DrawCoordinateGrid(g, x, y, w, h, w, h, 1.0, gridStep);
                    }
                }
                bool writeDisk = !string.IsNullOrWhiteSpace(outPath) || saveToDisk;
                CaptureResult cropRes = SaveJpeg(src, x, y, w, h, w, h, 1.0, 90, outPath, includeBase64, "crop", writeDisk);
                cropRes.FrameHash = cropHash;
                cropRes.IsBlankFallback = false;
                cropRes.CaptureMethod = captureMethod;
                return cropRes;
            }
        }

        private static void DrawCoordinateGrid(Graphics g, int ox, int oy, int origW, int origH, int outW, int outH, double scale, int step)
        {
            using (Pen gridPen = new Pen(Color.FromArgb(95, 255, 220, 40), 1f))
            using (Font font = new Font("Consolas", 8f, FontStyle.Bold))
            using (Brush bgBrush = new SolidBrush(Color.FromArgb(165, 15, 15, 20)))
            using (Brush fgBrush = new SolidBrush(Color.FromArgb(255, 255, 230, 80)))
            {
                for (int px = step; px < origW; px += step)
                {
                    float sx = (float)(px * scale);
                    g.DrawLine(gridPen, sx, 0, sx, outH);
                    string lbl = (ox + px).ToString();
                    SizeF sz = g.MeasureString(lbl, font);
                    g.FillRectangle(bgBrush, sx + 2, 2, sz.Width + 2, sz.Height);
                    g.DrawString(lbl, font, fgBrush, sx + 3, 2);
                }
                for (int py = step; py < origH; py += step)
                {
                    float sy = (float)(py * scale);
                    g.DrawLine(gridPen, 0, sy, outW, sy);
                    string lbl = (oy + py).ToString();
                    SizeF sz = g.MeasureString(lbl, font);
                    g.FillRectangle(bgBrush, 2, sy + 2, sz.Width + 2, sz.Height);
                    g.DrawString(lbl, font, fgBrush, 3, sy + 2);
                }
            }
        }

        private static void DrawSomBadges(Graphics g, int ox, int oy, int origW, int origH, double scale, List<ElementInfo> elements)
        {
            float outW = (float)(origW * scale);
            float outH = (float)(origH * scale);
            List<RectangleF> placed = new List<RectangleF>(elements.Count);

            using (Font badgeFont = new Font("Segoe UI", 8.5f, FontStyle.Bold))
            using (Brush textBrush = new SolidBrush(Color.White))
            using (Brush btnPill = new SolidBrush(Color.FromArgb(232, 18, 92, 215)))
            using (Brush editPill = new SolidBrush(Color.FromArgb(232, 16, 138, 72)))
            using (Brush otherPill = new SolidBrush(Color.FromArgb(232, 205, 82, 18)))
            using (Pen borderPen = new Pen(Color.FromArgb(245, 255, 235, 90), 1.2f))
            using (Pen btnPen = new Pen(Color.FromArgb(185, 45, 155, 255), 1.5f))
            using (Pen editPen = new Pen(Color.FromArgb(185, 40, 205, 110), 1.5f))
            using (Pen otherPen = new Pen(Color.FromArgb(185, 245, 135, 35), 1.5f))
            using (Brush dotBrush = new SolidBrush(Color.FromArgb(210, 255, 235, 60)))
            {
                int count = Math.Min(elements.Count, 85);
                for (int i = 0; i < count; i++)
                {
                    ElementInfo el = elements[i];
                    if (el.ShortType == "Txt" && !el.IsInteractive) continue;

                    int relL = el.Left - ox;
                    int relT = el.Top - oy;
                    int relW = el.Right - el.Left;
                    int relH = el.Bottom - el.Top;
                    if (relW <= 2 || relH <= 2) continue;
                    if (relL + relW < 0 || relT + relH < 0 || relL > origW || relT > origH) continue;

                    float x = (float)(relL * scale);
                    float y = (float)(relT * scale);
                    float w = (float)(relW * scale);
                    float h = (float)(relH * scale);

                    Pen pen = otherPen;
                    Brush pill = otherPill;
                    if (el.ShortType == "Btn" || el.ShortType == "Menu" || el.ShortType == "Tab" || el.ShortType == "Link")
                    {
                        pen = btnPen; pill = btnPill;
                    }
                    else if (el.ShortType == "Edit" || el.ShortType == "Doc" || el.ShortType == "Combo")
                    {
                        pen = editPen; pill = editPill;
                    }

                    g.DrawRectangle(pen, x, y, w, h);

                    // Draw subtle center pinpoint dot so exact click target is unmistakable
                    float cx = (float)((el.Cx - ox) * scale);
                    float cy = (float)((el.Cy - oy) * scale);
                    if (w >= 26f && h >= 20f)
                    {
                        g.FillEllipse(dotBrush, cx - 2.2f, cy - 2.2f, 4.4f, 4.4f);
                    }

                    string tag = !string.IsNullOrEmpty(el.Ref)
                        ? el.Ref
                        : ((!string.IsNullOrEmpty(el.Id) && char.IsDigit(el.Id[0])) ? ("e" + el.Id) : (el.Id ?? ""));
                    SizeF sz = g.MeasureString(tag, badgeFont);
                    float pw = sz.Width + 5f;
                    float ph = sz.Height;

                    // Try up to 5 collision-free anchor slots around the element box
                    float[,] cands = new float[,]
                    {
                        { x, y - ph * 0.5f },
                        { x + 2f, y + 2f },
                        { x + w - pw, y - ph * 0.5f },
                        { x + w - pw, y + h - ph },
                        { x, y + h - ph * 0.5f }
                    };
                    RectangleF bestRect = new RectangleF(
                        Math.Max(1f, Math.Min(outW - pw - 1f, cands[0, 0])),
                        Math.Max(1f, Math.Min(outH - ph - 1f, cands[0, 1])),
                        pw, ph);

                    for (int c = 0; c < 5; c++)
                    {
                        float bx = Math.Max(1f, Math.Min(outW - pw - 1f, cands[c, 0]));
                        float by = Math.Max(1f, Math.Min(outH - ph - 1f, cands[c, 1]));
                        RectangleF candRect = new RectangleF(bx, by, pw, ph);
                        bool overlaps = false;
                        for (int p = 0; p < placed.Count; p++)
                        {
                            if (placed[p].IntersectsWith(candRect)) { overlaps = true; break; }
                        }
                        if (!overlaps)
                        {
                            bestRect = candRect;
                            break;
                        }
                    }

                    placed.Add(bestRect);
                    g.FillRectangle(pill, bestRect.X, bestRect.Y, bestRect.Width, bestRect.Height);
                    g.DrawRectangle(borderPen, bestRect.X, bestRect.Y, bestRect.Width, bestRect.Height);
                    g.DrawString(tag, badgeFont, textBrush, bestRect.X + 2.5f, bestRect.Y);
                }
            }
        }

        public static Bitmap CaptureScanPanelBitmap(
            long hwnd,
            List<ScanCardBadge> badges,
            int outWidth)
        {
            int ox, oy;
            using (Bitmap src = CaptureWindowOrRegion(hwnd, out ox, out oy))
            {
                int origW = src.Width;
                int origH = src.Height;
                double scale = 1.0;
                if (outWidth > 0 && origW > outWidth)
                {
                    scale = (double)outWidth / origW;
                }
                int w = Math.Max(1, (int)Math.Round(origW * scale));
                int h = Math.Max(1, (int)Math.Round(origH * scale));

                Bitmap panel = new Bitmap(w, h, PixelFormat.Format24bppRgb);
                try
                {
                    using (Graphics g = Graphics.FromImage(panel))
                    {
                        g.InterpolationMode = scale < 0.999 ? InterpolationMode.Bilinear : InterpolationMode.NearestNeighbor;
                        g.CompositingQuality = CompositingQuality.HighSpeed;
                        g.SmoothingMode = SmoothingMode.AntiAlias;
                        g.DrawImage(src, 0, 0, w, h);

                        if (badges != null && badges.Count > 0)
                        {
                            using (Font font = new Font("Segoe UI", 10.5f, FontStyle.Bold))
                            using (Brush pillBg = new SolidBrush(Color.FromArgb(238, 210, 18, 95)))
                            using (Brush pillBorderBrush = new SolidBrush(Color.FromArgb(255, 255, 230, 60)))
                            using (Pen boxPen = new Pen(Color.FromArgb(215, 255, 215, 40), 2f))
                            using (Brush txtBrush = new SolidBrush(Color.White))
                            {
                                for (int i = 0; i < badges.Count; i++)
                                {
                                    ScanCardBadge b = badges[i];
                                    float bx = (float)((b.Left - ox) * scale);
                                    float by = (float)((b.Top - oy) * scale);
                                    float bw = (float)((b.Right - b.Left) * scale);
                                    float bh = (float)((b.Bottom - b.Top) * scale);
                                    if (bw > 8f && bh > 8f)
                                    {
                                        g.DrawRectangle(boxPen, bx, by, bw, bh);
                                    }
                                    string lbl = "#" + b.ScanId.ToString();
                                    SizeF sz = g.MeasureString(lbl, font);
                                    float px = Math.Max(2f, Math.Min(w - sz.Width - 8f, (float)((b.Cx - ox) * scale) - (sz.Width + 6f) * 0.5f));
                                    float py = Math.Max(2f, Math.Min(h - sz.Height - 4f, by + 4f));
                                    g.FillRectangle(pillBorderBrush, px - 1.5f, py - 1.5f, sz.Width + 9f, sz.Height + 5f);
                                    g.FillRectangle(pillBg, px, py, sz.Width + 6f, sz.Height + 2f);
                                    g.DrawString(lbl, font, txtBrush, px + 3f, py + 1f);
                                }
                            }
                        }
                    }
                    return panel;
                }
                catch
                {
                    panel.Dispose();
                    throw;
                }
            }
        }

        public static CaptureResult SaveContactSheet(List<Bitmap> panels, List<string> headers, int quality)
        {
            if (panels == null || panels.Count == 0)
                throw new ArgumentException("No panels provided for contact sheet");

            int headerH = 24;
            int outW = panels[0].Width;
            int totalH = 0;
            for (int i = 0; i < panels.Count; i++)
            {
                if (panels[i].Width > outW) outW = panels[i].Width;
                totalH += headerH + panels[i].Height;
            }

            using (Bitmap sheet = new Bitmap(outW, Math.Max(1, totalH), PixelFormat.Format24bppRgb))
            {
                using (Graphics g = Graphics.FromImage(sheet))
                {
                    g.CompositingQuality = CompositingQuality.HighSpeed;
                    g.SmoothingMode = SmoothingMode.AntiAlias;
                    using (Brush hdrBg = new SolidBrush(Color.FromArgb(255, 18, 22, 32)))
                    using (Pen sepPen = new Pen(Color.FromArgb(255, 255, 200, 40), 2f))
                    using (Font hdrFont = new Font("Segoe UI", 9.5f, FontStyle.Bold))
                    using (Brush hdrFg = new SolidBrush(Color.FromArgb(255, 255, 225, 85)))
                    {
                        int curY = 0;
                        for (int i = 0; i < panels.Count; i++)
                        {
                            g.FillRectangle(hdrBg, 0, curY, outW, headerH);
                            g.DrawLine(sepPen, 0, curY, outW, curY);
                            string hTxt = (headers != null && i < headers.Count) ? headers[i] : ("VIEWPORT " + (i + 1).ToString());
                            g.DrawString(hTxt, hdrFont, hdrFg, 8f, curY + 3f);
                            curY += headerH;
                            g.DrawImage(panels[i], 0, curY, panels[i].Width, panels[i].Height);
                            curY += panels[i].Height;
                        }
                    }
                }
                return SaveJpeg(sheet, 0, 0, outW, totalH, outW, totalH, 1.0, quality, null, false, "montage", true);
            }
        }

        private static CaptureResult SaveJpeg(
            Bitmap bmp, int ox, int oy, int origW, int origH, int outW, int outH, double scale,
            int quality, string outPath, bool includeBase64, string prefix, bool saveToDisk)
        {
            if (quality < 20) quality = 20;
            if (quality > 100) quality = 100;

            bool writeDisk = saveToDisk || !string.IsNullOrEmpty(outPath);
            if (writeDisk)
            {
                if (string.IsNullOrEmpty(outPath))
                {
                    Directory.CreateDirectory(TempDir);
                    int n = Interlocked.Increment(ref _captureCounter);
                    if ((n & 15) == 1)
                    {
                        ThreadPool.QueueUserWorkItem(delegate { CleanupOldShots(); });
                    }
                    outPath = System.IO.Path.Combine(TempDir, prefix + "_" + DateTime.UtcNow.ToString("yyyyMMdd_HHmmss_fff") + "_" + (n & 1023).ToString() + ".jpg");
                }
                else
                {
                    outPath = NativeWin32.ValidateSafeTempOutputPath(outPath, new string[] { ".jpg", ".jpeg", ".png" }, "path");
                    string dir = System.IO.Path.GetDirectoryName(outPath);
                    if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
                }
            }

            bool wantPng = !string.IsNullOrEmpty(outPath) && outPath.EndsWith(".png", StringComparison.OrdinalIgnoreCase);
            using (MemoryStream ms = new MemoryStream(65536))
            {
                if (wantPng)
                {
                    bmp.Save(ms, ImageFormat.Png);
                }
                else
                {
                    ImageCodecInfo codec = GetJpegCodec();
                    if (codec != null)
                    {
                        using (EncoderParameters ep = new EncoderParameters(1))
                        {
                            ep.Param[0] = new EncoderParameter(Encoder.Quality, (long)quality);
                            bmp.Save(ms, codec, ep);
                        }
                    }
                    else
                    {
                        bmp.Save(ms, ImageFormat.Jpeg);
                    }
                }

                byte[] buf = ms.GetBuffer();
                int byteLen = (int)ms.Length;
                if (writeDisk && !string.IsNullOrEmpty(outPath))
                {
                    using (FileStream fs = new FileStream(outPath, FileMode.Create, FileAccess.Write, FileShare.None, 65536))
                    {
                        fs.Write(buf, 0, byteLen);
                    }
                }

                CaptureResult res = new CaptureResult();
                res.Path = outPath ?? "";
                res.OrigX = ox;
                res.OrigY = oy;
                res.OrigWidth = origW;
                res.OrigHeight = origH;
                res.OutWidth = outW;
                res.OutHeight = outH;
                res.Scale = scale;
                res.MimeType = wantPng ? "image/png" : "image/jpeg";
                if (includeBase64) res.Base64Jpeg = Convert.ToBase64String(buf, 0, byteLen);
                return res;
            }
        }

        internal static void CleanupOldShots()
        {
            try
            {
                List<string> all = new List<string>();
                all.AddRange(Directory.GetFiles(TempDir, "*.jpg"));
                string[] pngs = Directory.GetFiles(TempDir, "*.png");
                for (int p = 0; p < pngs.Length; p++)
                {
                    string fn = Path.GetFileName(pngs[p]) ?? "";
                    if (fn.StartsWith("rudex_paint_art_", StringComparison.OrdinalIgnoreCase) ||
                        fn.StartsWith("rudex_paint_layer_", StringComparison.OrdinalIgnoreCase) ||
                        fn.StartsWith("rudex_paint_draw_", StringComparison.OrdinalIgnoreCase)) continue;
                    all.Add(pngs[p]);
                }
                if (all.Count <= 16) return;
                string[] paths = all.ToArray();
                long[] ticks = new long[paths.Length];
                for (int i = 0; i < paths.Length; i++)
                {
                    try { ticks[i] = File.GetLastWriteTimeUtc(paths[i]).Ticks; } catch { ticks[i] = 0L; }
                }
                Array.Sort(ticks, paths);
                int toDel = paths.Length - 12;
                for (int i = 0; i < toDel; i++)
                {
                    try { File.Delete(paths[i]); } catch { }
                }
            }
            catch { }
        }
    }
}
