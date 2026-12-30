// A process created suspended whose creator has exited, as a browser ended while it creates a helper leaves that helper:
// it never runs, so it never exits by itself. Windows only.
import { execFile } from 'node:child_process';

/** The command line of a helper Chrome left on a development PC, with `profile` as its user data directory. */
export const chromeHelperArguments = profile => ['--type=utility', '--utility-sub-type=quarantine.mojom.Quarantine', '--lang=en-US',
  '--service-sandbox-type=none', '--noerrdialogs', `--user-data-dir="${profile}"`, '--no-pre-read-main-dll'];

const SOURCE = `
using System;
using System.Runtime.InteropServices;
using System.Text;
public static class SuspendedProcess {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  struct StartupInfo { public int cb; public string reserved, desktop, title; public int x, y, width, height, columns, rows, fill, flags;
    public short show, reserved2size; public IntPtr reserved2, input, output, error; }
  [StructLayout(LayoutKind.Sequential)]
  struct ProcessInformation { public IntPtr process, thread; public int processId, threadId; }
  [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
  static extern bool CreateProcess(string application, StringBuilder commandLine, IntPtr processAttributes, IntPtr threadAttributes,
    bool inheritHandles, uint flags, IntPtr environment, string directory, ref StartupInfo startup, out ProcessInformation information);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
  public static int Start(string commandLine) {
    var startup = new StartupInfo(); startup.cb = Marshal.SizeOf(startup);
    ProcessInformation information;
    // CREATE_SUSPENDED | CREATE_NO_WINDOW
    if (!CreateProcess(null, new StringBuilder(commandLine), IntPtr.Zero, IntPtr.Zero, false, 0x08000004, IntPtr.Zero, null, ref startup, out information))
      throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());
    CloseHandle(information.thread); CloseHandle(information.process);
    return information.processId;
  }
}`;

const quote = value => /[\s"]/.test(value) ? `"${value.replace(/"/g, '\\"')}"` : value;

/** Starts `executable` with `args` suspended, from a PowerShell process that then exits; resolves its process id. */
export async function startSuspended(executable, args) {
  const commandLine = [quote(executable), ...args].join(' ');
  const script = "$ErrorActionPreference = 'Stop'; Add-Type -TypeDefinition $env:XRB_SUSPENDED_SOURCE; [SuspendedProcess]::Start($env:XRB_SUSPENDED_COMMAND)";
  const output = await new Promise((resolve, reject) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script],
    { windowsHide: true, timeout: 60_000, env: { ...process.env, XRB_SUSPENDED_SOURCE: SOURCE, XRB_SUSPENDED_COMMAND: commandLine } },
    (error, stdout, stderr) => error ? reject(new Error(`Could not start a suspended process: ${stderr.trim() || error.message}`)) : resolve(stdout)));
  const pid = Number(output.trim());
  if (!Number.isSafeInteger(pid) || pid <= 0) throw new Error(`Could not start a suspended process: ${output}`);
  return pid;
}

export const running = pid => { try { process.kill(pid, 0); return true; } catch (error) { if (error.code === 'ESRCH') return false; throw error; } };
export const stop = pid => { try { process.kill(pid, 'SIGKILL'); } catch (error) { if (error.code !== 'ESRCH') throw error; } };
