// Installing the Azure command-line tool through the system package manager: one fixed package from its trusted
// source and fixed non-interactive arguments. Nothing here comes from the browser, and no reboot is requested.
import { spawn } from 'node:child_process';
import { lstatSync } from 'node:fs';
import path from 'node:path';

/** Windows Package Manager is an app execution alias: `existsSync` follows it and reports false, `lstat` sees it. */
const present = (file) => { try { lstatSync(file); return true; } catch { return false; } };

/** The fixed installation per system, or null with the reason when there is no package manager to use. */
export function installPlan({ env = process.env, platform = process.platform, exists = present } = {}) {
  if (platform === 'win32') {
    const winget = env.LOCALAPPDATA ? path.win32.join(env.LOCALAPPDATA, 'Microsoft', 'WindowsApps', 'winget.exe') : null;
    if (!winget || !exists(winget)) return { plan: null, reason: 'Windows Package Manager (winget) is not available on this computer. Install the Azure command-line tool from Microsoft, then refresh.' };
    return { plan: { file: winget, args: ['install', '--exact', '--id', 'Microsoft.AzureCLI', '--source', 'winget', '--silent',
      '--accept-package-agreements', '--accept-source-agreements', '--disable-interactivity'], name: 'Windows Package Manager' } };
  }
  if (platform === 'darwin') {
    const brew = ['/opt/homebrew/bin/brew', '/usr/local/bin/brew'].find((file) => exists(file));
    if (!brew) return { plan: null, reason: 'Homebrew is not available on this computer. Install the Azure command-line tool from Microsoft, then refresh.' };
    return { plan: { file: brew, args: ['install', 'azure-cli'], name: 'Homebrew', env: { HOMEBREW_NO_AUTO_UPDATE: '1', HOMEBREW_NO_ENV_HINTS: '1' } } };
  }
  // Linux package managers need an administrator password in a terminal, which a panel job cannot ask for.
  return { plan: null, reason: 'Install the Azure command-line tool with your system package manager (see Microsoft\'s instructions), then refresh.' };
}

/** Runs one fixed plan; progress lines go to the job log. */
export function runInstall(plan, { log, signal }) {
  return new Promise((resolve, reject) => {
    const child = spawn(plan.file, plan.args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], signal, env: { ...process.env, ...plan.env } });
    const lines = (chunk) => { for (const text of chunk.toString('utf8').split(/[\r\n]+/)) { const clean = text.replace(/[\x00-\x1f\x7f]/g, '').trim(); if (clean && /\w/.test(clean)) log(clean.slice(0, 300)); } };
    child.stdout.on('data', lines); child.stderr.on('data', lines);
    child.on('error', (error) => reject(error.name === 'AbortError' ? error : Error(`${plan.name} could not be started.`)));
    child.on('close', (code) => code === 0 ? resolve() : reject(Error(`${plan.name} could not install the Azure command-line tool (exit code ${code}).`)));
  });
}
