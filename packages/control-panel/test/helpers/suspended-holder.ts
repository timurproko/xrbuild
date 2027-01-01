// Source: an Update that waited forever in hosted CI. Its list read was cancelled while Git was starting a child; taskkill /T
// missed that child, which stayed suspended holding Git's output pipes, so the cancelled Git never reported 'close' and
// its process could not exit. The script reproduces that state: a parent that exits first creates a suspended process
// holding the owned tree's output, so the tree taskkill walks never reaches it.
export const SUSPENDED_HOLDER = `$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices; using System.Text;
public static class SuspendedHolder {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  struct StartupInfo { public int cb; public string reserved, desktop, title; public int x, y, width, height, columns, rows, fill, flags;
    public short show, reserved2Size; public IntPtr reserved2, input, output, error; }
  [StructLayout(LayoutKind.Sequential)] struct ProcessInfo { public IntPtr process, thread; public int processId, threadId; }
  [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
  static extern bool CreateProcessW(string app, StringBuilder command, IntPtr processAttributes, IntPtr threadAttributes, bool inherit,
    uint flags, IntPtr environment, string folder, ref StartupInfo startup, out ProcessInfo info);
  [DllImport("kernel32.dll")] static extern IntPtr GetStdHandle(int which);
  public static int Start(string app) {
    var startup = new StartupInfo(); startup.cb = Marshal.SizeOf(startup); startup.flags = 0x100;
    startup.input = GetStdHandle(-10); startup.output = GetStdHandle(-11); startup.error = GetStdHandle(-12);
    ProcessInfo info;
    // CREATE_SUSPENDED | CREATE_NO_WINDOW, inheriting the standard handles: the owned tree's output pipes.
    if (!CreateProcessW(app, new StringBuilder("\\"" + app + "\\""), IntPtr.Zero, IntPtr.Zero, true, 0x08000004, IntPtr.Zero, null, ref startup, out info))
      throw new System.ComponentModel.Win32Exception();
    return info.processId;
  }
}
'@
"HOLDER $([SuspendedHolder]::Start("$env:SystemRoot\\System32\\cmd.exe"))"`;
