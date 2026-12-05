// Real Windows/CEF smoke only; no provider/device or development server starts.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { REPO } from '../src/env.ts';
import { resolvedHostPaths } from '../src/host-artifacts.ts';
import { buildDelivery } from '../src/build-pipeline.ts';
import { inspectZip } from '../src/artifact-zip.ts';
import { copyContent, digest, hostContent } from '../src/package-content.ts';
import { packager } from '../../desktop-package/src/packager.ts';

const exec = promisify(execFile);
const runtime = process.env.XRB_TEST_PORTABLE_HOST_RUNTIME ?? (process.env.XRB_TEST_NATIVE_WORKSPACE
  ? (await resolvedHostPaths(REPO, process.env.XRB_TEST_NATIVE_WORKSPACE)).releaseDir : undefined);

test('real Desktop package renders from a relocated read-only install without author app/runtime or ambient tools', { skip: process.platform !== 'win32' || !runtime, timeout: 240000 }, async t => {
  const base = process.env.XRB_TEST_ROOT ?? path.join(REPO, '.artifacts'); await fs.mkdir(base, { recursive: true });
  const root = await fs.mkdtemp(path.join(base, 'portable-desktop-')), app = path.join(root, 'author-app'), authorRuntime = path.join(root, 'author-runtime'), install = path.join(root, 'Relocated app ü');
  const capture = process.env.XRB_TEST_PORTABLE_CAPTURE ?? path.join(root, 'rendered.png');
  const system = process.env.SystemRoot ?? 'C:\\Windows';
  const icacls = path.join(system, 'System32/icacls.exe'), powershell = path.join(system, 'System32/WindowsPowerShell/v1.0/powershell.exe');
  const { stdout: user } = await exec(path.join(system, 'System32/whoami.exe'), ['/user', '/fo', 'csv', '/nh']);
  const sid = user.match(/S-1-5-[0-9-]+/)?.[0]; assert.ok(sid);
  let denied = false, hiddenApp = false;
  // Hide only the test-owned packaging inputs, never a shared/installed runtime.
  // The actual compiler roots are independently checked in the real-native gate.
  const processes = async (): Promise<number[]> => {
    const script = `$p=@(Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith('${install.replaceAll("'", "''")}\\',[System.StringComparison]::OrdinalIgnoreCase) } | Select-Object -ExpandProperty ProcessId); ConvertTo-Json -Compress -InputObject $p`;
    const { stdout } = await exec(powershell, ['-NoProfile', '-NonInteractive', '-Command', script]);
    return JSON.parse(stdout.trim() || '[]');
  };
  t.after(async () => {
    for (const pid of await processes()) await exec(path.join(system, 'System32/taskkill.exe'), ['/PID', String(pid)]).catch(() => {});
    if (denied) await exec(icacls, [install, '/remove:d', `*${sid}`, '/T', '/Q']);
    if (hiddenApp) {
      await fs.rename(app + '.unavailable', app);
      await fs.rename(authorRuntime + '.unavailable', authorRuntime);
    }
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5 });
  });
  await fs.mkdir(app);
  await fs.writeFile(path.join(app, 'index.html'), '<!doctype html><html><head><title>Portable native smoke</title><style>body{background:#14532d;color:white;font:36px sans-serif;padding:60px}</style></head><body>Offline app rendered<script>document.body.dataset.ready="yes"</script></body></html>');
  await copyContent(await hostContent(runtime!), authorRuntime);
  const result = await buildDelivery(packager, { app, runtimeDir: authorRuntime, plugins: [], pluginDirs: {},
    selection: { input: 'none', inputs: [], display: 'desktop', platform: '' }, config: { input: 'none', inputs: [], display: 'desktop', platform: '', plugins: {} },
    projectName: 'Portable smoke', identity: { id: 'portable-smoke', title: 'Portable smoke', version: '1.0.0' },
    out: path.join(root, 'output'), workDir: path.join(root, 'work'), log: text => t.diagnostic(text),
  }, path.join(root, 'verified'));
  await fs.mkdir(install);
  const expected: Record<string, string> = {};
  await inspectZip(result.file, async (name, bytes) => {
    const file = path.join(install, name);
    if (name.endsWith('/')) { await fs.mkdir(file, { recursive: true }); return; }
    await fs.mkdir(path.dirname(file), { recursive: true });
    await pipeline(bytes, createWriteStream(file, { flags: 'wx' })); expected[name] = await digest(file);
  });
  const inventory = async () => {
    const files = (await fs.readdir(install, { recursive: true, withFileTypes: true })).filter(entry => entry.isFile());
    return Object.fromEntries(await Promise.all(files.map(async entry => {
      const file = path.join(entry.parentPath, entry.name);
      return [path.relative(install, file).replaceAll('\\', '/'), await digest(file)];
    })));
  };
  assert.deepEqual(await inventory(), expected);
  await fs.rename(app, app + '.unavailable');
  await fs.rename(authorRuntime, authorRuntime + '.unavailable'); hiddenApp = true;
  await exec(icacls, [install, '/deny', `*${sid}:(OI)(CI)(WD,AD,WEA,WA)`]); denied = true;
  await assert.rejects(fs.writeFile(path.join(install, 'must-not-write.txt'), 'no'), /EACCES|EPERM/);
  const { stdout, stderr } = await exec(path.join(install, 'portable-smoke.exe'), [
    '--exit-after=6', '--capture-after=3', `--capture=${capture}`, '--gpu=0', '--window=640x480',
  ], { cwd: install, env: { ...process.env, PATH: `${system}\\System32;${system}`, XRB_HOME: path.join(root, 'unavailable-workspace'), XRB_CORE: '', NODE_PATH: '', PYTHONPATH: '', PYTHONHOME: '' }, timeout: 45000, maxBuffer: 8 * 1024 * 1024 });
  t.diagnostic(stdout); if (stderr) t.diagnostic(stderr);
  assert.match(stdout, /first page frame/); assert.match(stdout, /capture .*: saved/); assert.match(stdout, /shutting down/);
  assert.ok((await fs.stat(capture)).size > 1000);
  assert.deepEqual(await inventory(), expected, 'no installed bytes or membership changed');
  assert.deepEqual(await processes(), [], 'normal exit must drain every relocated CEF child');
  t.diagnostic(`Relocated ${Object.keys(expected).length} members, ZIP ${result.sizeBytes} bytes, write ACL enforced, rendered PNG ${await digest(capture)}`);
});
