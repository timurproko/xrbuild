// Folders a program may still be using on Windows: a bounded delete, and the programs Windows names as holding a file.
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

// Windows Restart Manager names the programs using a file, such as one that loaded a native module from it. Fixed
// P/Invoke signatures are emitted in memory (no compiler), the paths arrive in an environment variable, and each reply
// line is "pid|app name|executable" with both names in base64.
const HOLDERS_QUERY = String.raw`$ErrorActionPreference = 'Stop';
$files = [string[]]@($env:XRB_HELD_FILES.Split([char]10) | Where-Object { $_ });
$builder = [AppDomain]::CurrentDomain.DefineDynamicAssembly([Reflection.AssemblyName]::new('HeldFileHolders'), [Reflection.Emit.AssemblyBuilderAccess]::Run).DefineDynamicModule('Native').DefineType('HeldFileHolders', [Reflection.TypeAttributes]::Public);
$ref = [UInt32].MakeByRefType();
foreach ($entry in @(@('RmStartSession', [Type[]]@($ref, [UInt32], [IntPtr])), @('RmRegisterResources', [Type[]]@([UInt32], [UInt32], [string[]], [UInt32], [IntPtr], [UInt32], [IntPtr])), @('RmGetList', [Type[]]@([UInt32], $ref, $ref, [IntPtr], $ref)), @('RmEndSession', [Type[]]@([UInt32])))) {
  $method = $builder.DefinePInvokeMethod($entry[0], 'rstrtmgr.dll', [Reflection.MethodAttributes]'Public,Static,PinvokeImpl', [Reflection.CallingConventions]::Standard, [UInt32], $entry[1], [Runtime.InteropServices.CallingConvention]::Winapi, [Runtime.InteropServices.CharSet]::Unicode);
  $method.SetImplementationFlags([Reflection.MethodImplAttributes]::PreserveSig);
};
$native = $builder.CreateType(); $marshal = [Runtime.InteropServices.Marshal];
$key = $marshal::AllocHGlobal(128); $start = [Object[]]@([UInt32]0, [UInt32]0, $key);
try {
  if ($native.GetMethod('RmStartSession').Invoke($null, $start) -ne 0) { return };
  $session = [UInt32]$start[0];
  try {
    if ($native.GetMethod('RmRegisterResources').Invoke($null, [Object[]]@($session, [UInt32]$files.Length, $files, [UInt32]0, [IntPtr]::Zero, [UInt32]0, [IntPtr]::Zero)) -ne 0) { return };
    $list = [Object[]]@($session, [UInt32]0, [UInt32]0, [IntPtr]::Zero, [UInt32]0);
    if ($native.GetMethod('RmGetList').Invoke($null, $list) -ne 234) { return };
    $capacity = [UInt32]$list[1] + 8; $stride = 668; $buffer = $marshal::AllocHGlobal([Int32]($capacity * $stride));
    try {
      $list = [Object[]]@($session, [UInt32]0, [UInt32]$capacity, $buffer, [UInt32]0);
      if ($native.GetMethod('RmGetList').Invoke($null, $list) -ne 0) { return };
      for ($i = 0; $i -lt [UInt32]$list[2]; $i++) {
        $row = [IntPtr]::Add($buffer, $i * $stride); $id = $marshal::ReadInt32($row);
        $app = $marshal::PtrToStringUni([IntPtr]::Add($row, 12));
        $exe = try { [Diagnostics.Process]::GetProcessById($id).ProcessName + '.exe' } catch { '' };
        [Console]::WriteLine(('{0}|{1}|{2}' -f $id, [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($app)), [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($exe))));
      };
    } finally { $marshal::FreeHGlobal($buffer) };
  } finally { [void]$native.GetMethod('RmEndSession').Invoke($null, [Object[]]@($session)) };
} finally { $marshal::FreeHGlobal($key) };`;

type Query = (file: string, args: string[], options: { windowsHide: boolean; timeout: number; env: NodeJS.ProcessEnv }) => Promise<{ stdout: string | Buffer }>;

/** The programs Windows reports as using any of these files, as "app (name.exe, PID n)"; none elsewhere or when Windows cannot tell. */
export async function fileHolders(files: readonly string[], { query = promisify(execFile) as unknown as Query }: { query?: Query } = {}): Promise<string[]> {
  if (process.platform !== 'win32' || !files.length) return [];
  const powershell = path.join(process.env.SystemRoot ?? 'C:/Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const text = (value: string) => Buffer.from(value, 'base64').toString('utf8');
  try {
    const { stdout } = await query(powershell, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', HOLDERS_QUERY],
      { windowsHide: true, timeout: 45000, env: { ...process.env, XRB_HELD_FILES: files.join('\n') } });
    return String(stdout).split(/\r?\n/).flatMap(line => {
      const match = /^([1-9]\d*)\|([A-Za-z0-9+/]*={0,2})\|([A-Za-z0-9+/]*={0,2})$/.exec(line.trim());
      if (!match) return [];
      const pid = Number(match[1]), app = text(match[2]), exe = text(match[3]);
      const names = [exe, `PID ${pid}`, ...(pid === process.pid ? ['this XR Build panel'] : [])].filter(Boolean).join(', ');
      return [app && app !== exe ? `${app} (${names})` : `${exe || 'a program'} (${names})`];
    });
  } catch { return []; }
}

/** ", in use by …" for a file Windows refused to change, naming the programs using it where Windows can tell; otherwise empty. */
export async function inUseBy(error: unknown): Promise<string> {
  const { code, path: file } = (error ?? {}) as NodeJS.ErrnoException;
  if (!['EPERM', 'EBUSY', 'EACCES'].includes(code ?? '') || typeof file !== 'string') return '';
  const holders = await fileHolders([file]);
  return holders.length ? `, in use by ${holders.join('; ')}` : '';
}

/** Why a folder was left: the error, its message naming the holding programs where Windows can tell, and `reason` for a log line. */
export interface LeftFolder { error: NodeJS.ErrnoException; reason: string }

/** Codes Windows gives while a file is still in use, or while a deleted one is still held open. */
const HELD = ['EBUSY', 'EPERM', 'ENOTEMPTY'];
/** The pauses between whole attempts: a folder still held after about 4 s is left. */
const PAUSES = [250, 500, 1000, 2000];

/**
 * Deletes a folder, trying the whole delete again for about 4 s while Windows still holds a file in it. Not fs.rm's
 * maxRetries: Node repeats those retries at every folder level, so one file that stays held (a running program, a
 * loaded native module, a process working in a folder) keeps the delete going for minutes three folders down and hours
 * deeper. Resolves to null once the folder is gone, or to why it is left, with `reason` as "EBUSY, in use by …".
 */
export async function removeHeldFolder(folder: string): Promise<LeftFolder | null> {
  for (let attempt = 0; ; attempt++) {
    try { await fs.rm(folder, { recursive: true, force: true }); return null; }
    catch (caught) {
      const error = caught as NodeJS.ErrnoException;
      if (attempt < PAUSES.length && HELD.includes(error.code ?? '')) { await new Promise(resolve => setTimeout(resolve, PAUSES[attempt])); continue; }
      const holders = await inUseBy(error), reason = `${error.code ?? error.message}${holders}`;
      error.message += holders;
      return { error, reason };
    }
  }
}
