# Readings the App launch test takes from this PC. Prints one JSON object.
#   elevation                        {"admin":bool,"elevationType":"full"|"limited"|"default"|"unknown"}
#   windows <pid>[,<pid>...]         {"windows":[{"pid":n,"device":"\\.\DISPLAYn"}]}: visible top-level windows of those
#                                    processes and their children, with the screen each is on
#   leftovers                        {"processes":[{"pid":n,"name":"..."}]}: preview browsers and app hosts running now
param([Parameter(Mandatory)][string]$Mode, [string]$Pids = '')
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
if ($Mode -eq 'elevation') {
  Add-Type -Namespace Xrb -Name Token -MemberDefinition @'
[DllImport("advapi32.dll", SetLastError = true)] static extern bool OpenProcessToken(IntPtr process, uint access, out IntPtr token);
[DllImport("advapi32.dll", SetLastError = true)] static extern bool GetTokenInformation(IntPtr token, int kind, out int value, int size, out int needed);
[DllImport("kernel32.dll")] static extern IntPtr GetCurrentProcess();
[DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
// TokenElevationType (18): 1 default (no split token), 2 full (elevated), 3 limited (not elevated).
public static int Type() { IntPtr token; int value, needed; if (!OpenProcessToken(GetCurrentProcess(), 8, out token)) return 0; try { return GetTokenInformation(token, 18, out value, 4, out needed) ? value : 0; } finally { CloseHandle(token); } }
'@
  $admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
  $type = switch ([Xrb.Token]::Type()) { 1 { 'default' } 2 { 'full' } 3 { 'limited' } default { 'unknown' } }
  ConvertTo-Json -Compress -InputObject ([ordered]@{ admin = [bool]$admin; elevationType = $type })
} elseif ($Mode -eq 'leftovers') {
  $found = @(Get-CimInstance Win32_Process | Where-Object { $_.Name -like 'app-host*' -or ($_.CommandLine -and $_.CommandLine -match '[\\/]xr-build-preview-[0-9a-f]{8}-' -and $_.Name -notmatch '^(bash|sh|cmd|node|powershell|pwsh|conhost|git)\.exe$') } | ForEach-Object { [ordered]@{ pid = [int]$_.ProcessId; name = $_.Name } })
  ConvertTo-Json -Compress -InputObject ([ordered]@{ processes = $found })
} elseif ($Mode -eq 'windows') {
  Add-Type @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public static class XrbLaunchWindows {
  delegate bool EnumProc(IntPtr window, IntPtr data);
  [StructLayout(LayoutKind.Sequential)] public struct Rect { public int left, top, right, bottom; }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct MonitorInfo { public int size; public Rect monitor, work; public uint flags; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string device; }
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc callback, IntPtr data);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr window);
  [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr window, uint command);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr window, int index);
  [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr window, uint flags);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool GetMonitorInfo(IntPtr monitor, ref MonitorInfo info);
  public static string[] Of(int[] processes) {
    var owners = new HashSet<uint>(); foreach (var id in processes) owners.Add((uint)id);
    var found = new List<string>();
    EnumWindows(delegate(IntPtr window, IntPtr data) {
      uint process; GetWindowThreadProcessId(window, out process);
      if (!owners.Contains(process) || !IsWindowVisible(window) || IsIconic(window) || GetWindow(window, 4) != IntPtr.Zero || (GetWindowLong(window, -20) & 0x80) != 0) return true;
      var info = new MonitorInfo(); info.size = Marshal.SizeOf(typeof(MonitorInfo));
      IntPtr monitor = MonitorFromWindow(window, 0);
      if (monitor != IntPtr.Zero && GetMonitorInfo(monitor, ref info)) found.Add(process + "|" + info.device);
      return true;
    }, IntPtr.Zero);
    return found.ToArray();
  }
}
'@
  $all = @(Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId)
  $tree = [System.Collections.Generic.HashSet[int]]::new()
  foreach ($id in ($Pids -split ',' | Where-Object { $_ } | ForEach-Object { [int]$_ })) { [void]$tree.Add($id) }
  do { $before = $tree.Count; foreach ($p in $all) { if ($tree.Contains([int]$p.ParentProcessId)) { [void]$tree.Add([int]$p.ProcessId) } } } while ($tree.Count -ne $before)
  $windows = @([XrbLaunchWindows]::Of([int[]]@($tree)) | ForEach-Object { $parts = $_ -split '\|', 2; [ordered]@{ pid = [int]$parts[0]; device = $parts[1] } })
  ConvertTo-Json -Compress -InputObject ([ordered]@{ windows = $windows })
} else { throw "Unknown mode $Mode" }
