import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { once } from 'node:events';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { HostRunner } from '../src/host-runner.ts';
import { resolvedHostPaths } from '../src/host-artifacts.ts';
import { REPO } from '../src/env.ts';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { test } from 'node:test';
import { assertIsolatedWindowsDesktop } from './isolated-windows.ts';
const exec = promisify(execFile);
const runner = process.env.XRB_TEST_DESKTOP_RUNNER;

test('GUI isolation cannot be granted by an environment label alone', { skip: !runner }, async () => {
  await assertIsolatedWindowsDesktop();
  await assert.rejects(exec(runner!, ['--assert', 'xrb-fixture-forged'], { windowsHide: true }), /private, inactive desktop/);
});
test('isolated desktop executes the canonical package-manager shell command, not an idle cmd prompt', { skip: !runner }, async () => {
  await assertIsolatedWindowsDesktop();
  const { stdout } = await exec(runner!, ['--', 'cmd.exe', '/d', '/s', '/c', 'pnpm --version && echo %XRB_TEST_WINDOW_DESKTOP%'], { windowsHide: true, timeout: 10000 });
  assert.match(stdout, /^\d+\.\d+\.\d+\r?\n/m);
  assert.match(stdout, /^xrb-fixture-[0-9a-f]{32}\r?$/m);
  assert.doesNotMatch(stdout, /Microsoft Windows|>\s*$/m);
});
test('isolated desktop preserves ordinary Windows argument boundaries', { skip: !runner }, async () => {
  await assertIsolatedWindowsDesktop();
  const args = ['plain', 'with spaces', 'embedded"quote', 'trailing slash \\', ''];
  const { stdout } = await exec(runner!, ['--', process.execPath, '-e', 'console.log(JSON.stringify(process.argv.slice(1)))', '--', ...args], { windowsHide: true, timeout: 10000 });
  assert.deepEqual(JSON.parse(stdout.trim()), args);
});
test('isolated desktop job reaps abandoned descendants when a test fails', { skip: !runner }, async () => {
  await assertIsolatedWindowsDesktop();
  const child = `const {spawn}=require('node:child_process');const p=spawn(process.execPath,['-e','setInterval(()=>{},1000)','owned-gui-fixture'],{windowsHide:true,stdio:'ignore'});console.log(p.pid);setTimeout(()=>process.exit(7),100)`;
  let pid = 0;
  try { await exec(runner!, ['--', process.execPath, '-e', child], { windowsHide: true, timeout: 10000 }); assert.fail('failure exit must propagate'); }
  catch (error: any) { assert.equal(error.code, 7); pid = Number(error.stdout.trim()); }
  assert.ok(pid > 0);
  assert.throws(() => process.kill(pid, 0), /ESRCH|no such process/);
});

// Live Sync render with tracking must work with the real Windows stdin handle, including a launch with timing disabled.
test('managed desktop host confirms Sync render with tracking changes on the same process', { skip: !runner || !process.env.XRB_TEST_NATIVE_WORKSPACE, timeout: 45000 }, async t => {
  await assertIsolatedWindowsDesktop();
  const entry = await temporaryDirectory(t, { prefix: 'adaptive-fps' });
  await fs.writeFile(path.join(entry, 'index.html'), '<title>Viewer</title>');
  const { exe } = await resolvedHostPaths(REPO, process.env.XRB_TEST_NATIVE_WORKSPACE!);
  const host = new HostRunner();
  try {
    await host.start({ projectId: 'viewer', mode: 'built', projectDir: entry, entryDir: entry, hostExe: exe,
      hostArgs: ['--display=desktop', '--platform=none', '--input=none', '--gpu=0', '--frame-governor=off', '--exit-after=30'] });
    const signal = AbortSignal.timeout(20000);
    while (host.state().status?.frameGovernor === undefined) await once(host, 'status', { signal });
    const { capture, pid, status } = host.state();
    assert.equal(status?.frameGovernor, false);
    for (const enabled of [true, false, true]) {
      const applied = await host.setFrameGovernor('viewer', capture!.epoch, enabled);
      assert.deepEqual([host.state().pid, applied.frameGovernor, applied.pageFpsCap], [pid, enabled, 60]);
      t.diagnostic(`Sync render with tracking ${enabled ? 'On' : 'Off'}: ${applied.pageFpsCap} fps limit, same desktop process`);
    }
  } finally { await host.stop(); }
});
