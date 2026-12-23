using System;
using System.Runtime.InteropServices;
using System.Threading;

namespace WinPilot
{
    // Bounded, process-filtered, out-of-context WinEvents. No injection,
    // microphone, screen capture, network or long-running monitor.
    internal sealed class WindowSignal : IDisposable
    {
        private delegate void Callback(IntPtr hook, uint kind, IntPtr hwnd,
            int objectId, int childId, uint threadId, uint time);
        [DllImport("user32.dll")]
        private static extern IntPtr SetWinEventHook(uint first, uint last, IntPtr module,
            Callback callback, uint process, uint thread, uint flags);
        [DllImport("user32.dll")]
        private static extern bool UnhookWinEvent(IntPtr hook);
        [DllImport("user32.dll")]
        private static extern uint MsgWaitForMultipleObjectsEx(uint count, IntPtr[] handles,
            uint timeout, uint mask, uint flags);

        private readonly IntPtr _root;
        private readonly int _pid;
        private readonly AutoResetEvent _changed = new AutoResetEvent(false);
        private readonly ManualResetEvent _stop = new ManualResetEvent(false);
        private readonly ManualResetEvent _ready = new ManualResetEvent(false);
        private readonly Thread _worker;
        private int _revision;
        private volatile bool _active;

        internal WindowSignal(long hwnd, int pid)
        {
            _root = new IntPtr(hwnd);
            _pid = pid;
            if (pid <= 0 || !Bound) throw new InvalidOperationException("Stale live target");
            _worker = new Thread(Pump) { IsBackground = true, Name = "Rudex window events" };
            _worker.Start();
            _ready.WaitOne(120);
        }
        internal bool Bound
        {
            get {
                int pid;
                return NativeWin32.GetWindowThreadProcessId(_root, out pid) != 0 && pid == _pid;
            }
        }
        internal long Handle { get { return _root.ToInt64(); } }
        internal int Revision { get { return Volatile.Read(ref _revision); } }
        internal bool Active { get { return _active; } }
        internal bool Wait(int ms) { return _changed.WaitOne(ms); }

        private void OnEvent(IntPtr hook, uint kind, IntPtr hwnd, int obj, int child, uint thread, uint time)
        {
            // Reorder, name, value and content changes only. Ignore focus,
            // hover, caret movement and the pressed state of the button.
            if (kind != 0x8004 && kind != 0x800C && kind != 0x800E && kind != 0x8015) return;
            if (!NativeWin32.IsSameOrDescendantWindow(_root, hwnd)) return;
            Interlocked.Increment(ref _revision);
            _changed.Set();
        }

        private void Pump()
        {
            IntPtr hook = IntPtr.Zero;
            Callback callback = OnEvent;
            try {
                var handles = new[] { _stop.SafeWaitHandle.DangerousGetHandle() };
                hook = SetWinEventHook(0x8004, 0x8015, IntPtr.Zero, callback, (uint)_pid, 0, 0);
                _active = hook != IntPtr.Zero;
                _ready.Set();
                while (_active && !_stop.WaitOne(0)) {
                    uint rc = MsgWaitForMultipleObjectsEx(1, handles, 100, 0x04FF, 4);
                    if (rc == 0 || rc == uint.MaxValue) break;
                    if (rc == 1) System.Windows.Forms.Application.DoEvents();
                }
            } catch (Exception) {
                // In restricted desktops, verification falls back to a timed read.
            } finally {
                if (hook != IntPtr.Zero) UnhookWinEvent(hook);
                GC.KeepAlive(callback);
                _active = false;
                _ready.Set();
            }
        }

        public void Dispose()
        {
            _stop.Set();
            if (_worker.Join(400)) {
                _ready.Dispose();
                _changed.Dispose();
                _stop.Dispose();
            }
        }
    }
}
