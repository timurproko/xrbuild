import { execFile, spawn } from 'node:child_process';
import { access } from 'node:fs/promises';
import { userInfo } from 'node:os';
import path from 'node:path';

/**
 * Lets Chrome open this panel's view windows fullscreen without a click: Chrome's AutomaticFullscreenAllowedForUrls
 * policy gets this panel's origin. Windows lets only administrators write Chrome policy, so the entry is written to
 * the machine policy through one Windows administrator prompt. Existing entries are kept; nothing else is changed.
 * Chrome then reports the browser as managed. Windows only.
 * After each change Windows is told to refresh policy, and Chrome reloads its policies on that signal at once.
 */
const POLICY = 'Software\\Policies\\Google\\Chrome\\AutomaticFullscreenAllowedForUrls';
export const AUTO_FULLSCREEN_KEY = `HKLM\\${POLICY}`, USER_AUTO_FULLSCREEN_KEY = `HKCU\\${POLICY}`;

type Run = (command: string, args: string[]) => Promise<string>;
const run: Run = (command, args) => new Promise((resolve, reject) => {
  execFile(command, args, { windowsHide: true, timeout: 120_000 }, (error, stdout) => error ? reject(error) : resolve(String(stdout)));
});

/** The policy's entries, by value name ("1", "2", …), parsed from `reg query` output. */
export function parsePolicyEntries(output: string): Map<string, string> {
  const entries = new Map<string, string>();
  for (const line of output.split(/\r?\n/)) {
    const match = /^\s+(\S+)\s+REG_SZ\s+(.*?)\s*$/.exec(line);
    if (match) entries.set(match[1]!, match[2]!);
  }
  return entries;
}

/** Signals a Windows policy refresh (no administrator needed); Chrome reloads its policies when it fires. */
export const REFRESH_POLICY_SCRIPT = "Add-Type -TypeDefinition 'using System.Runtime.InteropServices; public static class XrbPolicy "
  + "{ [DllImport(\"userenv.dll\")] public static extern bool RefreshPolicyEx(bool machine, uint options); }'; "
  + '[void][XrbPolicy]::RefreshPolicyEx($true, 1); [void][XrbPolicy]::RefreshPolicyEx($false, 1)';
const refresh = (exec: Run) => exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', REFRESH_POLICY_SCRIPT]).catch(() => '');
const read = (exec: Run, key: string) => exec('reg', ['query', key]).then(parsePolicyEntries, () => new Map<string, string>());
const allows = async (exec: Run, origin: string) =>
  [...(await read(exec, AUTO_FULLSCREEN_KEY)).values(), ...(await read(exec, USER_AUTO_FULLSCREEN_KEY)).values()].includes(origin);

export async function autoFullscreenStatus(origin: string, { platform = process.platform, exec = run } = {}) {
  if (platform !== 'win32') return { supported: false, allowed: false };
  return { supported: true, allowed: await allows(exec, origin) };
}

/** Adds `origin` under the next free numbered value after one administrator prompt; a second call changes nothing. */
export async function allowAutoFullscreen(origin: string, { platform = process.platform, exec = run } = {}) {
  if (platform !== 'win32') throw new Error('Automatic fullscreen is set through Chrome policy on Windows only');
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)) throw new Error('Only a local panel origin can be allowed');
  if (await allows(exec, origin)) return { added: false };
  const entries = await read(exec, AUTO_FULLSCREEN_KEY);
  let index = 1; while (entries.has(String(index))) index++;
  // The origin is checked above, so the argument list holds no spaces or quotes.
  const args = ['add', AUTO_FULLSCREEN_KEY, '/v', String(index), '/t', 'REG_SZ', '/d', origin, '/f'].map(arg => `'${arg}'`).join(',');
  const declined = 'Windows did not allow the change: approve the administrator prompt to continue';
  await exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `Start-Process -FilePath reg.exe -ArgumentList @(${args}) -Verb RunAs -Wait -WindowStyle Hidden`])
    .catch(() => { throw new Error(declined); });
  if (!await allows(exec, origin)) throw new Error(declined);
  await refresh(exec);
  return { added: true };
}

/** Removes every entry for `origin` (machine or user policy) after one administrator prompt; others stay. */
export async function disallowAutoFullscreen(origin: string, { platform = process.platform, exec = run } = {}) {
  if (platform !== 'win32') throw new Error('Automatic fullscreen is set through Chrome policy on Windows only');
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)) throw new Error('Only a local panel origin can be removed');
  const commands: string[] = [];
  for (const key of [AUTO_FULLSCREEN_KEY, USER_AUTO_FULLSCREEN_KEY])
    for (const [name, value] of await read(exec, key)) if (value === origin && /^\d+$/.test(name)) commands.push(`reg delete ${key} /v ${name} /f`);
  if (!commands.length) return { removed: false };
  // Keys and value names hold no spaces or quotes: one elevated cmd removes them all.
  const declined = 'Windows did not allow the change: approve the administrator prompt to continue';
  await exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `Start-Process -FilePath cmd.exe -ArgumentList '/d /c ${commands.join(' & ')}' -Verb RunAs -Wait -WindowStyle Hidden`])
    .catch(() => { throw new Error(declined); });
  if (await allows(exec, origin)) throw new Error(declined);
  await refresh(exec);
  return { removed: true };
}

/** Chrome's executable, as Windows registers it (App Paths), else its usual install folders. */
export async function chromeExecutable({ exec = run, exists = (file: string) => access(file).then(() => true, () => false) } = {}) {
  for (const root of ['HKLM', 'HKCU']) {
    const output = await exec('reg', ['query', `${root}\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\chrome.exe`, '/ve']).catch(() => '');
    const file = /REG_SZ\s+(.+?)\s*$/m.exec(output)?.[1]?.replace(/^"|"$/g, '');
    if (file && await exists(file)) return file;
  }
  for (const base of [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA]) {
    const file = base && `${base}\\Google\\Chrome\\Application\\chrome.exe`;
    if (file && await exists(file)) return file;
  }
  return null;
}

/**
 * Opens chrome://policy as a new tab of the running Chrome. Chrome opens chrome:// addresses given on its command
 * line as a blank New Tab, so the address is then pasted into that tab (typed keys get mangled by the address bar's
 * suggestions); the clipboard is put back afterwards. Keys go only to a window titled as Chrome's new tab.
 */
export function chromePolicyScript(chrome: string) {
  const path = chrome.replace(/'/g, "''");
  return `& '${path}' 'chrome://policy'; $shell = New-Object -ComObject WScript.Shell; $found = $false; `
    + `for ($i = 0; $i -lt 30 -and -not $found; $i++) { Start-Sleep -Milliseconds 150; $found = $shell.AppActivate('New Tab - Google Chrome') }; `
    + `if ($found) { $saved = Get-Clipboard -Raw; Set-Clipboard -Value 'chrome://policy'; Start-Sleep -Milliseconds 200; `
    + `$shell.SendKeys('^l'); Start-Sleep -Milliseconds 100; $shell.SendKeys('^v{ENTER}'); Start-Sleep -Milliseconds 300; `
    + `if ($null -ne $saved) { Set-Clipboard -Value $saved } }`;
}

export async function openChromePolicyPage({ platform = process.platform } = {}) {
  if (platform !== 'win32') throw new Error('Opening Chrome policy is supported on Windows only');
  const chrome = await chromeExecutable();
  if (!chrome) throw new Error('Chrome was not found on this computer');
  // Not detached: a detached PowerShell has no console and its window automation silently does nothing.
  // Chrome finds the running browser through the user's profile folders. The panel may run with these pointed
  // elsewhere (the development panel isolates them), so Chrome gets the account's real ones.
  const home = userInfo().homedir;
  const env = { ...process.env, USERPROFILE: home, LOCALAPPDATA: path.join(home, 'AppData', 'Local'), APPDATA: path.join(home, 'AppData', 'Roaming') };
  const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-WindowStyle', 'Hidden', '-Command', `${chromePolicyScript(chrome)}; if (-not $found) { 'no new tab' }`], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'], env });
  let output = '';
  child.stdout.on('data', chunk => { output += chunk; });
  child.on('exit', () => { if (output.trim()) console.warn(`[chrome-policy] Chrome did not show a new tab to open its policies in`); });
}
