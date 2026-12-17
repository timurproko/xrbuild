# The screen the one visible window of a preview browser is on. Arguments: the browser's process id and a deadline in ms.
# Prints {"device":"\\.\DISPLAYn"}, or {"device":null,"reason":"missing"|"ambiguous"}. It only looks; it changes nothing.
param([int]$BrowserId, [int]$Deadline)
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
  public class Found { public string id, device; }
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
      found.Add(new Found { id = window + ":" + rect.left + "," + rect.top + "," + rect.right + "," + rect.bottom + ":" + device, device = device });
      return true;
    }, IntPtr.Zero);
    return found.ToArray();
  }
}
'@
$end = [DateTime]::UtcNow.AddMilliseconds($Deadline); $previous = ''; $reason = 'missing'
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
    if ($windows[0].id -eq $previous) { [PSCustomObject]@{ device = $windows[0].device } | ConvertTo-Json -Compress; exit 0 }
    $previous = $windows[0].id
  } else { $previous = '' }
  Start-Sleep -Milliseconds 150
}
[PSCustomObject]@{ device = $null; reason = $reason } | ConvertTo-Json -Compress
