// Intent: after a browser test file ends, passed, failed or stopped, no browser process it started still runs (XR2-1038).
// Chrome helpers left suspended by a browser ended mid-launch ran for days on a development PC with their test profiles named.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { endProfileProcesses, endTestBrowser, userDataDirs } from '../browser.mjs';
import { runInScratch } from '../run.mjs';
import { temporaryDirectory } from '../temp.mjs';
import { chromeHelperArguments, running, startSuspended, stop } from './suspended-process.mjs';

const windows = { skip: process.platform !== 'win32' && 'suspended helpers are a Windows process-creation state' };

test('a profile is read in the forms Chrome and Node quote it', () => {
  const left = '"C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe" --type=utility --utility-sub-type=quarantine.mojom.Quarantine --lang=en-US --service-sandbox-type=none --noerrdialogs --user-data-dir="C:\\ProgramData\\XRBuild\\s\\r-wyuaua\\shell-browser-czxF31" --no-pre-read-main-dll';
  assert.deepEqual(userDataDirs(left), ['C:\\ProgramData\\XRBuild\\s\\r-wyuaua\\shell-browser-czxF31']);
  assert.deepEqual(userDataDirs('chrome.exe --headless=new "--user-data-dir=C:\\test owner\\profile" about:blank'), ['C:\\test owner\\profile']);
  assert.deepEqual(userDataDirs('chrome.exe --user-data-dir=C:\\s\\shell-browser-a --x'), ['C:\\s\\shell-browser-a']);
  assert.deepEqual(userDataDirs('tool.exe --no-user-data-dir=C:\\s\\x'), []);
});

test('a browser that does not exit in its grace is ended with every process using its profile, and no other', windows, async t => {
  const root = await temporaryDirectory(t, { prefix: 'end-browser' });
  const [profile, other] = [path.join(root, 'shell-browser-a1'), path.join(root, 'shell-browser-a12')];
  // A process that keeps running stands in for a browser that never exits by itself.
  const browser = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)', '--', `--user-data-dir=${profile}`], { stdio: 'ignore', windowsHide: true });
  const helper = await startSuspended(process.execPath, chromeHelperArguments(profile));
  const foreign = await startSuspended(process.execPath, chromeHelperArguments(other));
  t.after(() => { stop(helper); stop(foreign); browser.kill(); });
  const ended = await endTestBrowser(browser, { profile, graceMs: 200 });
  assert.equal(ended.forced, true, 'the browser did not exit by itself');
  assert.notEqual(browser.exitCode ?? browser.signalCode, null, 'the browser has exited');
  assert.deepEqual(ended.ended.map(({ pid }) => pid), [helper], 'only the helper left with its profile is ended');
  assert.equal(running(helper), false);
  assert.equal(running(foreign), true, 'a helper of another profile is not this browser’s');
});

test('a browser that exits by itself in its grace is left to exit', async t => {
  const root = await temporaryDirectory(t, { prefix: 'end-browser' });
  const browser = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 300)', '--', `--user-data-dir=${path.join(root, 'shell-browser-b1')}`], { stdio: 'ignore', windowsHide: true });
  t.after(() => browser.kill());
  const ended = await endTestBrowser(browser, { profile: path.join(root, 'shell-browser-b1'), graceMs: 10_000 });
  assert.deepEqual(ended, { forced: false, ended: [] });
  assert.equal(browser.exitCode, 0, 'it exited by itself');
});

// A hosted run reported browsers as not exiting after they were ended, in two test files at once while the runner was
// slow: a test process kept busy past a limit runs the limit's timer before the exit Windows reported meanwhile.
test('a browser that exits while the test process is busy past its grace is read as having exited by itself', { skip: process.platform !== 'win32' && 'an exited child stays listed until Node reaps it, which needs the busy process' }, async t => {
  const root = await temporaryDirectory(t, { prefix: 'end-browser' }), profile = path.join(root, 'shell-browser-c1');
  const browser = spawn(process.execPath, ['-e', '', '--', `--user-data-dir=${profile}`], { stdio: 'ignore', windowsHide: true });
  t.after(() => browser.kill());
  const graceMs = 200, ending = endTestBrowser(browser, { profile, graceMs }), started = performance.now();
  while (running(browser.pid) || performance.now() - started < graceMs * 2) { /* busy: no event runs */ }
  assert.deepEqual(await ending, { forced: false, ended: [] });
  assert.equal(browser.exitCode, 0, 'it exited by itself');
});

test('a run whose tests failed ends a helper left with a browser profile inside the run, not one outside it', windows, async t => {
  const base = await temporaryDirectory(t, { prefix: 'run-browser' }), record = path.join(base, 'helper-pid');
  const outside = await startSuspended(process.execPath, chromeHelperArguments(path.join(base, 'shell-browser-out')));
  let inside;
  t.after(async () => { stop(outside); inside ??= Number(await fs.readFile(record, 'utf8').catch(() => '0')); if (inside) stop(inside); });
  // The test command leaves a helper with a profile in its run, then fails, as a file stopped at its deadline does.
  const failing = `import fs from 'node:fs'; import path from 'node:path';
    const { startSuspended, chromeHelperArguments } = await import(${JSON.stringify(pathToFileURL(path.join(import.meta.dirname, 'suspended-process.mjs')).href)});
    const pid = await startSuspended(process.execPath, chromeHelperArguments(path.join(process.env.XRB_TEST_ROOT, 'shell-browser-in')));
    fs.writeFileSync(${JSON.stringify(record)}, String(pid)); process.exitCode = 1;`;
  const lines = [], env = { ...process.env, XRB_TEST_ROOT: base, XRB_TEST_RUN: '' };
  assert.equal(await runInScratch(process.execPath, ['--input-type=module', '-e', failing], { env, tail: 0, log: line => lines.push(line) }), 1);
  inside = Number(await fs.readFile(record, 'utf8'));
  assert.equal(running(inside), false, 'the helper inside the run is ended');
  assert.ok(lines.some(line => line.includes(`Ended 1 process(es) still using a browser profile`) && line.includes(String(inside))), lines.join('\n'));
  assert.equal(running(outside), true, 'a helper outside the run is not the run’s');
  assert.deepEqual(await endProfileProcesses({ within: base }).then(found => found.map(({ pid }) => pid)), [outside]);
});
