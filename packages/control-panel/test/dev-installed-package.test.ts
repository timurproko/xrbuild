// Intent: a package started by the installed-package check from a development panel (pnpm panel:dev) resolves the
// Windows data folders a normal launch resolves. The panel's sandbox home replaces USERPROFILE, which Windows expands
// Local AppData from, so an unassigned package put its data, logs and engine cache in the disposable snapshot.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { captureInstalledPackage } from '@xr-build/pc-checks/installed-package';
import { devSnapshotEnv } from '../src/dev-workspace.ts';

// Stands in for the packaged host at the boundaries the check reads: it asks Windows for Local AppData in its own
// environment, as the host's SHGetKnownFolderPath does, then reports and writes its startup records there.
const host = `import fs from 'node:fs';
import path from 'node:path';
import { windowsKnownFolder } from ${JSON.stringify(import.meta.resolve('@xr-build/pc-checks/installed-package'))};
const { packageId } = JSON.parse(fs.readFileSync('app.json', 'utf8')).packageStorage;
const data = path.join(await windowsKnownFolder(false), 'Apps', packageId), logs = path.join(data, 'logs');
const lines = ['    0.001 [host] app-host start, exe dir ' + process.cwd(), '    0.002 [host] data ' + data + ', logs ' + logs];
fs.mkdirSync(logs, { recursive: true });
fs.writeFileSync(path.join(logs, 'host.log'), lines.join('\\n') + '\\n');
for (const line of lines) console.log(line);
console.log('@status ' + JSON.stringify({ uptimeS: 8, pageFps: 60, handState: 'running', handsHz: 56.9, hands: 1 }));
process.stdin.resume();
`;

test('a development panel starts an unassigned installed package in the real profile\'s Local AppData', { skip: process.platform !== 'win32' && 'Windows known folders' }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'dev-installed' });
  const profile = path.join(root, 'Profile'), sandbox = path.join(root, 'Sandbox'), home = path.join(sandbox, 'home');
  // Windows answers a known folder only when it exists, so both homes have one and the wrong one is not an error.
  for (const dir of [profile, home]) fs.mkdirSync(path.join(dir, 'AppData', 'Local'), { recursive: true });
  const launcher = { ...process.env, HOME: profile, USERPROFILE: profile, LOCALAPPDATA: path.join(profile, 'AppData', 'Local') };
  const panel = devSnapshotEnv({ root: sandbox, workspace: path.join(sandbox, 'workspace'), home }, launcher);
  const install = path.join(root, 'Installed', 'Showroom'), exe = path.join(install, 'Showroom.exe'), script = path.join(root, 'host.mjs');
  fs.mkdirSync(install, { recursive: true });
  fs.writeFileSync(exe, 'installed executable');
  fs.writeFileSync(path.join(install, 'app.json'), JSON.stringify({ packageStorage: { version: 1, domain: null, packageId: 'Showroom' }, appVersion: '1.0.0' }));
  fs.writeFileSync(script, host);
  const lines: string[] = [], log = { record: (line = '') => { lines.push(line); }, say: (line = '') => { lines.push(line); } };
  const result = await captureInstalledPackage(exe, { seconds: 0, waitSeconds: 60, log, step: (line: string) => log.say(line), move: 'Move a hand.' }, {
    env: panel,
    launch: (_file: string, args: string[], options: Record<string, unknown>) => spawn(process.execPath, [script, ...args], { ...options, stdio: 'pipe' }),
    close: (child: { stdin: { end(): void } }) => child.stdin.end(),
  });
  assert.match(result.results[0], /reported hand frames/);
  // Default Windows profiles keep Local AppData at %USERPROFILE%\AppData\Local.
  const data = path.join(profile, 'AppData', 'Local', 'Apps', 'Showroom');
  assert.ok(lines.includes(`Installed data folder: ${data}\nPackaged host log: ${path.join(data, 'logs', 'host.log')}`), lines.join('\n'));
  assert.match(fs.readFileSync(path.join(data, 'logs', 'host.log'), 'utf8'), /app-host start/);
  assert.equal(fs.existsSync(path.join(home, 'AppData', 'Local', 'Apps')), false);
});
