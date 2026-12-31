# The screen the one visible window of a preview browser is on. Arguments: the browser's process id, a deadline in ms and
# optionally the screen the window is wanted on. A window found on another screen is moved onto the wanted one, because
# Chromium may open or clamp a window away from its start position on desktops of mixed scale.
# Prints {"device":"\\.\DISPLAYn"}, or {"device":null,"reason":"missing"|"ambiguous"}.
param([int]$BrowserId, [int]$Deadline, [string]$Wanted = '')
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
Add-Type @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

public static class XrbPreviewWindows {
  delegate bool EnumProc(IntPtr window, IntPtr data);
  [StructLayout(LayoutKind.Sequential)] public struct Rect { public int left, top, right, bottom; }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct MonitorInfo {
    public int size; public Rect monitor, work; public uint flags;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string device;
  }
  public class Found { public string id, device; public IntPtr handle; }
  delegate bool MonitorProc(IntPtr monitor, IntPtr hdc, ref Rect rect, IntPtr data);
  [DllImport("user32.dll")] static extern bool EnumDisplayMonitors(IntPtr hdc, IntPtr clip, MonitorProc callback, IntPtr data);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr window, IntPtr after, int x, int y, int width, int height, uint flags);
  [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr context);
  // Per-monitor aware, so window and screen rectangles are in the same physical pixels on every screen.
  public static void Aware() { SetProcessDpiAwarenessContext(new IntPtr(-4)); }
  // Centres the window on the named screen's work area, or fills the screen when it already was as large as a screen.
  public static bool MoveTo(IntPtr window, string device) {
    MonitorInfo target = new MonitorInfo(); bool seen = false;
    EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, delegate(IntPtr monitor, IntPtr hdc, ref Rect rect, IntPtr data) {
      var info = new MonitorInfo(); info.size = Marshal.SizeOf(typeof(MonitorInfo));
      if (GetMonitorInfo(monitor, ref info) && string.Equals(info.device, device, StringComparison.OrdinalIgnoreCase)) { target = info; seen = true; }
      return true;
    }, IntPtr.Zero);
    Rect now; if (!seen || !GetWindowRect(window, out now)) return false;
    int mw = target.monitor.right - target.monitor.left, mh = target.monitor.bottom - target.monitor.top, ww = target.work.right - target.work.left, wh = target.work.bottom - target.work.top;
    int width = now.right - now.left, height = now.bottom - now.top;
    if (width >= mw && height >= mh) return SetWindowPos(window, IntPtr.Zero, target.monitor.left, target.monitor.top, mw, mh, 0x14);
    width = Math.Min(width, ww); height = Math.Min(height, wh);
    return SetWindowPos(window, IntPtr.Zero, target.work.left + (ww - width) / 2, target.work.top + (wh - height) / 2, width, height, 0x14);
  }
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc callback, IntPtr data);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr window);
  [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr window, uint command);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr window, int index);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr window, out Rect rect);
  [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr window, uint flags);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool GetMonitorInfo(IntPtr monitor, ref MonitorInfo info);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr window, int attribute, out int value, int size);

  public static Found[] Of(int[] processes) {
    var owners = new HashSet<uint>(); foreach (var id in processes) owners.Add((uint)id);
    var found = new List<Found>();
    EnumWindows(delegate(IntPtr window, IntPtr data) {
      uint process; GetWindowThreadProcessId(window, out process);
      // A real top-level window: shown, not minimized, not owned by another, not a tool window, not a hidden Windows 11 surface.
      if (!owners.Contains(process) || !IsWindowVisible(window) || IsIconic(window) || GetWindow(window, 4) != IntPtr.Zero || (GetWindowLong(window, -20) & 0x80) != 0) return true;
      int cloaked; if (DwmGetWindowAttribute(window, 14, out cloaked, 4) == 0 && cloaked != 0) return true;
      Rect rect; if (!GetWindowRect(window, out rect) || rect.right - rect.left < 200 || rect.bottom - rect.top < 150) return true;
      var info = new MonitorInfo(); info.size = Marshal.SizeOf(typeof(MonitorInfo));
      var monitor = MonitorFromWindow(window, 0);
      string device = monitor != IntPtr.Zero && GetMonitorInfo(monitor, ref info) ? info.device : "";
      found.Add(new Found { handle = window, id = window + ":" + rect.left + "," + rect.top + "," + rect.right + "," + rect.bottom + ":" + device, device = device });
      return true;
    }, IntPtr.Zero);
    return found.ToArray();
  }
}
'@
[XrbPreviewWindows]::Aware()
$end = [DateTime]::UtcNow.AddMilliseconds($Deadline); $previous = ''; $reason = 'missing'; $moves = 0
while ([DateTime]::UtcNow -lt $end) {
  # A browser may show its window from a process it started itself.
  $children = Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId | Group-Object ParentProcessId -AsHashTable -AsString
  $owned = [System.Collections.Generic.List[int]]::new(); $owned.Add($BrowserId)
  for ($i = 0; $i -lt $owned.Count -and $owned.Count -lt 256; $i++) {
    foreach ($child in @($children[[string]$owned[$i]])) { if ($child -and -not $owned.Contains([int]$child.ProcessId)) { $owned.Add([int]$child.ProcessId) } }
  }
  $windows = @([XrbPreviewWindows]::Of($owned.ToArray()))
  $reason = if ($windows.Count -gt 1) { 'ambiguous' } else { 'missing' }
  # The same single window, unmoved, twice in a row: it has settled.
  if ($windows.Count -eq 1 -and $windows[0].device) {
    if ($Wanted -and $windows[0].device -ne $Wanted -and $moves -lt 3) {
      $moves++; [void][XrbPreviewWindows]::MoveTo($windows[0].handle, $Wanted); $previous = ''; Start-Sleep -Milliseconds 150; continue
    }
    if ($windows[0].id -eq $previous) { [PSCustomObject]@{ device = $windows[0].device } | ConvertTo-Json -Compress; exit 0 }
    $previous = $windows[0].id
  } else { $previous = '' }
  Start-Sleep -Milliseconds 150
}
[PSCustomObject]@{ device = $null; reason = $reason } | ConvertTo-Json -Compress
