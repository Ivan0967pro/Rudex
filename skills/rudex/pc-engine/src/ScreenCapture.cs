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

        public static Bitmap CaptureRegion(int x, int y, int width, int height)
        {
            if (width <= 0 || height <= 0 || width > MaxCaptureDim || height > MaxCaptureDim)
                throw new ArgumentException("Invalid capture dimensions (must be 1.." + MaxCaptureDim + ")");

            bool hudHidden = LiveHudOverlay.SuspendForCapture();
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
                NativeWin32.BitBlt(hMemDC, 0, 0, width, height, hScreenDC, x, y, NativeWin32.SRCCOPY);
                return Image.FromHbitmap(hBitmap);
            }
            finally
            {
                if (hMemDC != IntPtr.Zero && hOld != IntPtr.Zero) NativeWin32.SelectObject(hMemDC, hOld);
                if (hBitmap != IntPtr.Zero) NativeWin32.DeleteObject(hBitmap);
                if (hMemDC != IntPtr.Zero) NativeWin32.DeleteDC(hMemDC);
                if (hScreenDC != IntPtr.Zero) NativeWin32.ReleaseDC(IntPtr.Zero, hScreenDC);
                if (hudHidden) LiveHudOverlay.ResumeAfterCapture();
            }
        }

        [DllImport("gdi32.dll")]
        private static extern bool SetBrushOrgEx(IntPtr hdc, int x, int y, IntPtr lppt);

        private static Bitmap CaptureRegionScaled(int x, int y, int srcWidth, int srcHeight, int dstWidth, int dstHeight)
        {
            if (srcWidth <= 0 || srcHeight <= 0 || dstWidth <= 0 || dstHeight <= 0 || dstWidth > MaxCaptureDim || dstHeight > MaxCaptureDim)
                throw new ArgumentException("Invalid scaled capture dimensions (must be 1.." + MaxCaptureDim + ")");

            bool hudHidden = LiveHudOverlay.SuspendForCapture();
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
                NativeWin32.SetStretchBltMode(hMemDC, 4); // HALFTONE
                SetBrushOrgEx(hMemDC, 0, 0, IntPtr.Zero);
                NativeWin32.StretchBlt(hMemDC, 0, 0, dstWidth, dstHeight, hScreenDC, x, y, srcWidth, srcHeight, NativeWin32.SRCCOPY);
                return Image.FromHbitmap(hBitmap);
            }
            finally
            {
                if (hMemDC != IntPtr.Zero && hOld != IntPtr.Zero) NativeWin32.SelectObject(hMemDC, hOld);
                if (hBitmap != IntPtr.Zero) NativeWin32.DeleteObject(hBitmap);
                if (hMemDC != IntPtr.Zero) NativeWin32.DeleteDC(hMemDC);
                if (hScreenDC != IntPtr.Zero) NativeWin32.ReleaseDC(IntPtr.Zero, hScreenDC);
                if (hudHidden) LiveHudOverlay.ResumeAfterCapture();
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
            isBlankFallback = false;
            captureMethod = "fullscreen";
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
                    bool isMin = NativeWin32.IsIconic(hWndPtr);
                    bool isFg = (NativeWin32.GetForegroundWindow() == hWndPtr) && !isMin;
                    int safeW = Math.Min(MaxCaptureDim, Math.Max(1, w));
                    int safeH = Math.Min(MaxCaptureDim, Math.Max(1, h));
                    // Only BitBlt screen coords when the target window itself is actually foreground;
                    // for unfocused/covered windows (including DirectX/OpenGL/Java apps), try PrintWindow first
                    // so an unrelated foreground window covering the target is never leaked.
                    if (isFg)
                    {
                        Bitmap fgBmp = CaptureRegion(r.Left, r.Top, safeW, safeH);
                        if (!IsLikelyBlank(fgBmp))
                        {
                            captureMethod = "bitblt";
                            return fgBmp;
                        }
                        fgBmp.Dispose();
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
                    // never capture an unrelated foreground window that happens to cover a background target!
                    if (!isMin && isFg)
                    {
                        captureMethod = "bitblt";
                        return CaptureRegion(r.Left, r.Top, safeW, safeH);
                    }
                    isBlankFallback = true;
                    captureMethod = "blank_fallback";
                    Bitmap minFallback = new Bitmap(Math.Min(MaxCaptureDim, Math.Max(16, safeW)), Math.Min(MaxCaptureDim, Math.Max(16, safeH)), PixelFormat.Format24bppRgb);
                    return minFallback;
                }
            }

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
                    Bitmap fullBmp = Image.FromHbitmap(hBmp);
                    if (fullW == targetW && fullH == targetH && cropX == 0 && cropY == 0)
                    {
                        return fullBmp;
                    }
                    using (fullBmp)
                    {
                        Bitmap cropped = new Bitmap(targetW, targetH, PixelFormat.Format24bppRgb);
                        using (Graphics g = Graphics.FromImage(cropped))
                        {
                            g.DrawImage(fullBmp, new Rectangle(0, 0, targetW, targetH), new Rectangle(cropX, cropY, targetW, targetH), GraphicsUnit.Pixel);
                        }
                        return cropped;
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

        private static unsafe bool IsAllBlackOrZero(Bitmap bmp)
        {
            if (bmp == null || bmp.Width < 4 || bmp.Height < 4) return true;
            int w = bmp.Width;
            int h = bmp.Height;
            BitmapData bd = bmp.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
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
                        int off = px * 4;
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
            BitmapData bd = bmp.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
            try
            {
                byte* ptr = (byte*)bd.Scan0.ToPointer();
                int stride = bd.Stride;
                int midOff = (h / 2) * stride + (w / 2) * 4;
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
                        int off = px * 4;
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
            using (Bitmap bmp = CaptureWindowOrRegion(hwnd, out ox, out oy))
            {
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

        public static ulong ComputeDHash64(Bitmap bmp)
        {
            if (bmp == null || bmp.Width <= 0 || bmp.Height <= 0) return 0UL;
            using (Bitmap small = new Bitmap(9, 8, PixelFormat.Format32bppArgb))
            {
                using (Graphics g = Graphics.FromImage(small))
                {
                    g.InterpolationMode = InterpolationMode.HighQualityBilinear;
                    g.PixelOffsetMode = PixelOffsetMode.Half;
                    g.CompositingQuality = CompositingQuality.HighSpeed;
                    g.DrawImage(bmp, 0, 0, 9, 8);
                }
                return ExtractDHash64From9x8(small);
            }
        }

        private static ulong ExtractDHash64From9x8(Bitmap small9x8)
        {
            BitmapData bd = small9x8.LockBits(new Rectangle(0, 0, 9, 8), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
            try
            {
                int stride = Math.Abs(bd.Stride);
                byte[] raw = new byte[stride * 8];
                Marshal.Copy(bd.Scan0, raw, 0, raw.Length);
                ulong hash = 0UL;
                int bit = 0;
                for (int y = 0; y < 8; y++)
                {
                    int rowOff = y * stride;
                    int prevLum = (raw[rowOff + 2] * 77 + raw[rowOff + 1] * 150 + raw[rowOff] * 29) >> 8;
                    for (int x = 1; x < 9; x++)
                    {
                        int off = rowOff + x * 4;
                        int curLum = (raw[off + 2] * 77 + raw[off + 1] * 150 + raw[off] * 29) >> 8;
                        if (curLum > prevLum) hash |= (1UL << bit);
                        prevLum = curLum;
                        bit++;
                    }
                }
                return hash;
            }
            finally
            {
                small9x8.UnlockBits(bd);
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
            using (Bitmap bmp = CaptureWindowOrRegion(hwnd, out ox, out oy))
            {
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
            int ox, oy;
            bool isBlankFallback;
            string captureMethod;
            using (Bitmap src = CaptureWindowOrRegion(hwnd, out ox, out oy, out isBlankFallback, out captureMethod))
            {
                if (isBlankFallback)
                {
                    CaptureResult blankRes = new CaptureResult();
                    blankRes.Path = "";
                    blankRes.OrigX = ox;
                    blankRes.OrigY = oy;
                    blankRes.OrigWidth = src.Width;
                    blankRes.OrigHeight = src.Height;
                    blankRes.OutWidth = 0;
                    blankRes.OutHeight = 0;
                    blankRes.Scale = 1.0;
                    blankRes.FrameHash = "";
                    blankRes.IsBlankFallback = true;
                    blankRes.CaptureMethod = captureMethod;
                    blankRes.CaptureWarning = "PrintWindow returned blank/unavailable frame (window may be minimized, hardware-accelerated DirectX/OpenGL/Vulkan, or elevated under UIPI)";
                    return blankRes;
                }

                ulong curHash = ComputeDHash64(src);
                frameHash = FormatDHashHex(curHash);
                ulong prevHash;
                if (maxHamming >= 0 && TryParseDHashHex(sinceHash, out prevHash) && HammingDistance64(prevHash, curHash) <= maxHamming)
                {
                    unchanged = true;
                    return null;
                }

                int origW = src.Width;
                int origH = src.Height;
                double scale = 1.0;
                if (maxWidth > 0 && origW > maxWidth)
                {
                    scale = (double)maxWidth / origW;
                }
                int outW = Math.Max(1, (int)Math.Round(origW * scale));
                int outH = Math.Max(1, (int)Math.Round(origH * scale));

                using (Bitmap canvas = new Bitmap(outW, outH, PixelFormat.Format24bppRgb))
                {
                    using (Graphics g = Graphics.FromImage(canvas))
                    {
                        g.InterpolationMode = scale < 0.999 ? InterpolationMode.Bilinear : InterpolationMode.NearestNeighbor;
                        g.CompositingQuality = CompositingQuality.HighSpeed;
                        g.SmoothingMode = (showGrid || somOverlay) ? SmoothingMode.AntiAlias : SmoothingMode.HighSpeed;
                        g.DrawImage(src, 0, 0, outW, outH);

                        if (showGrid)
                        {
                            DrawCoordinateGrid(g, ox, oy, origW, origH, outW, outH, scale, 200);
                        }

                        if (somOverlay && elements != null && elements.Count > 0)
                        {
                            DrawSomBadges(g, ox, oy, origW, origH, scale, elements);
                        }
                    }

                    CaptureResult res = SaveJpeg(canvas, ox, oy, origW, origH, outW, outH, scale, quality, outPath, includeBase64, "shot", saveToDisk);
                    res.FrameHash = frameHash;
                    res.IsBlankFallback = false;
                    res.CaptureMethod = captureMethod;
                    return res;
                }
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
                using (Graphics g = Graphics.FromImage(crop))
                {
                    g.Clear(Color.Black);
                    g.DrawImage(winBmp, new Rectangle(0, 0, w, h), new Rectangle(relX, relY, w, h), GraphicsUnit.Pixel);
                }
                return crop;
            }
        }

        public static CaptureResult SaveCrop(int x, int y, int w, int h, int gridStep, string outPath, bool includeBase64, long fallbackHwnd)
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
                CaptureResult cropRes = SaveJpeg(src, x, y, w, h, w, h, 1.0, 90, outPath, includeBase64, "crop", true);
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

            ImageCodecInfo codec = GetJpegCodec();
            using (EncoderParameters ep = new EncoderParameters(1))
            {
                ep.Param[0] = new EncoderParameter(Encoder.Quality, (long)quality);
                using (MemoryStream ms = new MemoryStream(32768))
                {
                    if (codec != null) bmp.Save(ms, codec, ep);
                    else bmp.Save(ms, ImageFormat.Jpeg);

                    byte[] bytes = ms.ToArray();
                    if (writeDisk && !string.IsNullOrEmpty(outPath))
                    {
                        File.WriteAllBytes(outPath, bytes);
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
                    if (includeBase64) res.Base64Jpeg = Convert.ToBase64String(bytes);
                    return res;
                }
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
                    if (fn.StartsWith("rudex_paint_art_", StringComparison.OrdinalIgnoreCase)) continue;
                    all.Add(pngs[p]);
                }
                if (all.Count <= 16) return;
                all.Sort(delegate(string a, string b)
                {
                    return File.GetLastWriteTimeUtc(a).CompareTo(File.GetLastWriteTimeUtc(b));
                });
                int toDel = all.Count - 12;
                for (int i = 0; i < toDel; i++)
                {
                    try { File.Delete(all[i]); } catch { }
                }
            }
            catch { }
        }
    }
}
