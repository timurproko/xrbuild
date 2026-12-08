// Generated portable launchers: no panel, core paths or implicit native toolchain.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { outputDirectory } from './embedded-inputs.ts';
import { sourceLaunchers } from './source-payload.ts';

/** `name` is the app's file name (sourceAppName): the launchers are `<name>.cmd` and `<name>.sh`. */
export async function writeSourceStart(root: string, nativeRequired: boolean, hasNative: boolean, name = 'app') {
  const launchers = sourceLaunchers(name);
  const pkg = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'));
  if (typeof pkg.scripts?.dev !== 'string' || typeof pkg.scripts?.build !== 'string') throw new Error('Source export requires package dev and build scripts');
  const manifest = await fs.readFile(path.join(root, 'app.json'), 'utf8').then(JSON.parse, (error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return {}; throw error; });
  const entry = manifest.entry ?? 'dist'; outputDirectory(entry);
  const helper = String.raw`import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
const root = path.dirname(fileURLToPath(import.meta.url));
export function runStart(args, run = spawnSync, platform = process.platform) {
  if (Number(process.versions.node.split('.')[0]) < 22) throw new Error('Node.js 22 or newer is required.');
  if (args.some(arg => !['--native', '--browser'].includes(arg)) || args.includes('--native') && args.includes('--browser')) throw new Error('Use --native or --browser.');
  const native = !args.includes('--browser') && (args.includes('--native') || NATIVE_REQUIRED);
  if (native && !HAS_NATIVE) throw new Error('This export has no native runtime. Use browser mode.');
  if (native && platform !== 'win32') throw new Error('Native mode requires Windows. Use sh "' + SHELL_LAUNCHER + '" for browser mode.');
  const execute = (command, values) => {
    const result = run(command, values, { cwd: root, stdio: 'inherit', windowsHide: false });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(command + ' failed (' + result.status + ').');
  };
  const pnpm = values => platform === 'win32'
    ? execute('cmd.exe', ['/d', '/s', '/c', 'corepack pnpm ' + values.join(' ')])
    : execute('corepack', ['pnpm', ...values]);
  pnpm(['install', '--frozen-lockfile', '--ignore-scripts', '--ignore-pnpmfile']);
  if (native) {
    pnpm(['run', 'build']);
    execute(path.join(root, 'native', 'app-host.exe'), ['--app-dir=' + path.join(root, OUTPUT_DIRECTORY), '--config=' + path.join(root, 'config.json')]);
  } else pnpm(['run', 'dev', '--open']);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { runStart(process.argv.slice(2)); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
`.replace('NATIVE_REQUIRED', String(nativeRequired)).replace('HAS_NATIVE', String(hasNative)).replace('OUTPUT_DIRECTORY', JSON.stringify(entry)).replace('SHELL_LAUNCHER', JSON.stringify(launchers.sh));
  const files: Record<string, string> = {};
  const write = async (name: string, content: string, options: { flag: string; mode?: number }) => {
    await fs.writeFile(path.join(root, name), content, options);
    files[name] = createHash('sha256').update(content).digest('hex');
  };
  await write(launchers.helper, helper, { flag: 'wx' });
  await write(launchers.cmd, '@echo off\r\nsetlocal\r\nwhere node >nul 2>nul\r\nif errorlevel 1 (\r\n  echo Install Node.js 22 or newer and Corepack, then try again.\r\n  exit /b 1\r\n)\r\nnode "%~dp0start.mjs" %*\r\nexit /b %errorlevel%\r\n', { flag: 'wx' });
  await write(launchers.sh, '#!/bin/sh\nset -eu\ncommand -v node >/dev/null 2>&1 || { echo "Install Node.js 22 or newer and Corepack." >&2; exit 1; }\ncd -- "$(dirname -- "$0")"\nexec node ./start.mjs --browser "$@"\n', { flag: 'wx', mode: 0o755 });
  await write('README.md', '# App source\n\nInstall Node.js 22 or newer and Corepack. Extract the entire archive into a writable folder.\nRun `' + launchers.cmd + '` on Windows, or `sh "' + launchers.sh + '"` on macOS/Linux, to install the locked dependencies and start the app. The first install needs registry access.\n\nWindows uses the bundled native host automatically when native input or display is required. Use `"' + launchers.cmd + '" --native` to select it explicitly, or `"' + launchers.cmd + '" --browser` for a browser preview without native devices. The shell script is browser-only.\n\nDependencies install with a frozen lockfile and lifecycle hooks disabled. Authored dev/build scripts run when starting the app; review source before running an untrusted app. No native SDK or compiler is required.\n', { flag: 'wx' });
  return files;
}
