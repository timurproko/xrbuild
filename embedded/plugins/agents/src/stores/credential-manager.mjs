// Windows Credential Manager through a short PowerShell helper (no new package). The script is passed encoded, the target
// name in an environment variable and the secret on standard input, so a secret is never on a command line or in a log.
import { spawn } from 'node:child_process';

const SCRIPT = `
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices; using System.Text;
public static class Vault {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  struct CRED { public int Flags; public int Type; public string TargetName; public string Comment; public long LastWritten; public int BlobSize; public IntPtr Blob; public int Persist; public int AttrCount; public IntPtr Attrs; public string Alias; public string User; }
  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool CredWriteW(ref CRED c, int flags);
  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool CredReadW(string t, int type, int flags, out IntPtr c);
  [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool CredDeleteW(string t, int type, int flags);
  [DllImport("advapi32.dll")] static extern void CredFree(IntPtr c);
  public static void Write(string target, string secret) {
    byte[] b = Encoding.Unicode.GetBytes(secret); IntPtr p = Marshal.AllocHGlobal(b.Length); Marshal.Copy(b, 0, p, b.Length);
    CRED c = new CRED(); c.Type = 1; c.TargetName = target; c.Blob = p; c.BlobSize = b.Length; c.Persist = 2; c.User = "xr-build";
    try { if (!CredWriteW(ref c, 0)) throw new Exception("write " + Marshal.GetLastWin32Error()); } finally { Marshal.FreeHGlobal(p); }
  }
  public static string Read(string target) {
    IntPtr p; if (!CredReadW(target, 1, 0, out p)) { if (Marshal.GetLastWin32Error() == 1168) return null; throw new Exception("read " + Marshal.GetLastWin32Error()); }
    try { CRED c = (CRED)Marshal.PtrToStructure(p, typeof(CRED)); return Marshal.PtrToStringUni(c.Blob, c.BlobSize / 2); } finally { CredFree(p); }
  }
  public static void Delete(string target) { if (!CredDeleteW(target, 1, 0) && Marshal.GetLastWin32Error() != 1168) throw new Exception("delete " + Marshal.GetLastWin32Error()); }
}
'@
$target = $env:XRB_CRED_TARGET
switch ($env:XRB_CRED_OP) {
  'set' { [Vault]::Write($target, [Console]::In.ReadToEnd()) }
  'get' { $v = [Vault]::Read($target); if ($null -ne $v) { [Console]::Out.Write($v) } else { exit 3 } }
  'delete' { [Vault]::Delete($target) }
}
`;
const encoded = Buffer.from(SCRIPT, 'utf16le').toString('base64');

function run(operation, target, input) {
  return new Promise((resolve, reject) => {
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { env: { ...process.env, XRB_CRED_OP: operation, XRB_CRED_TARGET: target }, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', chunk => { out += chunk; });
    child.on('error', reject);
    child.on('close', code => {
      if (code === 0) resolve(out);
      else if (code === 3) resolve(null);
      else reject(new Error(`Windows Credential Manager ${operation} failed`));
    });
    child.stdin.end(input ?? '');
  });
}

/** The backend interface the stores use; tests pass an in-memory one with the same three methods. */
export function windowsCredentialBackend() {
  if (process.platform !== 'win32') throw new Error('Windows Credential Manager is available on Windows only');
  return { get: target => run('get', target), set: async (target, secret) => { await run('set', target, secret); }, delete: async target => { await run('delete', target); } };
}

/** Under the test runner the panel must never reach the real Credential Manager, so a run uses keys held in memory. */
export function defaultCredentialBackend(env = process.env, windows = windowsCredentialBackend) {
  if (env.XRB_TEST_RUN && env.XRB_TEST_ROOT) {
    const map = new Map();
    return { get: async target => map.get(target) ?? null, set: async (target, secret) => { map.set(target, secret); }, delete: async target => { map.delete(target); } };
  }
  return windows();
}
