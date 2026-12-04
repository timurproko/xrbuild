import assert from 'node:assert/strict';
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
