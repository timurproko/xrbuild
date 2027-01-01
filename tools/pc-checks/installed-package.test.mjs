import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { temporaryDirectory } from '../test-runner/temp.mjs';
import { captureInstalledPackage } from './installed-package.mjs';
import { RunLog } from './engine.mjs';

const host = fileURLToPath(new URL('./fixtures/installed-host.mjs', import.meta.url));
const WINDOWS_ONLY = { skip: process.platform !== 'win32' };
const previous = '    0.001 [host] startup from an earlier process\n';

/** `garble` has the host send one cut-off status line once the capture says it records for `seconds`. */
async function runPackage(t, state, { seconds = 0, garble = false } = {}) {
  const root = await temporaryDirectory(t, { prefix: 'installed-package' });
  const install = path.join(root, 'Installed Apps', 'Sample Station');
  const exe = path.join(install, 'Sample Station.exe');
  const local = path.join(root, 'Local AppData');
  const data = path.join(local, 'Apps', 'Sample Station');
  const logFile = path.join(data, 'logs', 'host.log');
  const cache = path.join(data, 'cache', 'hand-engines', 'tracker.engine');
  fs.mkdirSync(install, { recursive: true });
  fs.copyFileSync(process.execPath, exe);
  fs.writeFileSync(path.join(install, 'app.json'), '{"dataFolder":"Apps","appVersion":"0.1.7","platform":"station","input":"tracker"}');
  fs.mkdirSync(path.dirname(logFile), { recursive: true });
  fs.writeFileSync(logFile, state === 'stale' ? [
    `    0.001 [host] app-host start, exe dir ${install}`,
    `    0.002 [host] data ${data}, logs ${path.dirname(logFile)}`,
    '    7.554 [hands] Tracking hand frames', '',
  ].join('\n') : previous);
  fs.mkdirSync(path.dirname(cache), { recursive: true });
  fs.writeFileSync(cache, 'existing engine cache');
  const report = new RunLog(path.join(root, 'pc-check-installed-package-2026-12-29-120000.txt'));
  const env = { ...process.env, LOCALAPPDATA: local, APP_HOST_DATA_DIR: path.join(root, 'Panel'), APP_HOST_LOG_DIR: path.join(root, 'Panel Logs') };
  let child;
  const step = line => { report.say(line); if (garble && line.startsWith('recording')) child.stdin.write('garble\n'); };
  const capture = captureInstalledPackage(exe, {
    seconds, waitSeconds: 20, log: report, step, move: 'Move a hand.',
  }, {
    env,
    launch: (file, args, options) => (child = spawn(file, [host, ...args], { ...options, stdio: 'pipe', env: { ...options.env, TEST_INSTALLED_HOST_STATE: state } })),
    close: child => child.stdin.end(),
  });
  return { capture, read: () => fs.readFileSync(report.file, 'utf8'), exe, cache, logFile };
}

// Installed-package acceptance: run the selected executable in its own folder and keep the existing cache and fresh report.
test('installed capture identifies the child, prompts for hand motion, and records the fresh packaged log', WINDOWS_ONLY, async t => {
  const run = await runPackage(t, 'running');
  const { results, missing } = await run.capture;
  assert.match(results[0], /reported hand frames/);
  assert.deepEqual(missing, []);
  const text = run.read();
  assert.ok(text.includes(`Installed executable: ${run.exe}`));
  const hash = createHash('sha256').update(fs.readFileSync(run.exe)).digest('hex');
  assert.ok(text.includes(`Executable SHA-256: ${hash}`));
  assert.match(text, /Launched process ID: \d+/);
  assert.match(text, /hands 56\.9 fps \| 1 seen \| running[^]*Move a hand\./);
  assert.ok(text.includes(`host.log of this installed run (${run.logFile}):\n${fs.readFileSync(run.logFile, 'utf8').trimEnd()}`));
  assert.equal(fs.readFileSync(run.cache, 'utf8'), 'existing engine cache');
  assert.equal(fs.readFileSync(`${run.logFile}.prev`, 'utf8'), previous);
});

// XR2-1238: a status line the capture cannot read is a sample its counts leave out, so the capture is no whole reading and the
// run reads incomplete, with how many lines it lost.
test('a status line the installed host garbles during the capture leaves the capture missing its samples', WINDOWS_ONLY, async t => {
  const run = await runPackage(t, 'running', { seconds: 2, garble: true });
  const { results, missing } = await run.capture;
  assert.match(results[0], /reported hand frames/);
  assert.deepEqual(missing, ['Unreadable status lines: 1.']);
  assert.match(run.read(), /The installed host reported an unreadable status line\./);
});

// Failure acceptance: an early exit must retain the child's errors without reusing a log from a previous launch.
test('an installed host that cannot start does not attest the previous log', WINDOWS_ONLY, async t => {
  const run = await runPackage(t, 'exit');
  await assert.rejects(run.capture, /Another host may already be running/);
  const text = run.read();
  assert.match(text, /\[package stderr\] app-host is already running/);
  assert.match(text, /No attributable packaged host.log/);
  assert.doesNotMatch(text, /startup from an earlier process|Move a hand\./);
  assert.equal(fs.readFileSync(run.logFile, 'utf8'), previous);
});

// Attribution acceptance: timestamps and startup lines can repeat across two launches with the same package.
test('matching startup lines do not attest a log the installed host did not replace', WINDOWS_ONLY, async t => {
  const run = await runPackage(t, 'stale');
  await assert.rejects(run.capture, /The log was not replaced by this launch/);
  assert.match(run.read(), /Diagnostic output from the launched child:/);
  assert.doesNotMatch(run.read(), /host\.log of this installed run/);
});

// Failure acceptance: a newly written log is still evidence when tracking fails before moving a hand.
test('a tracker initialization failure retains the fresh installed log', WINDOWS_ONLY, async t => {
  const run = await runPackage(t, 'failed');
  await assert.rejects(run.capture, /Installed hand tracking failed: Hand model session failed to initialize/);
  const text = run.read();
  assert.match(text, /host\.log of this installed run[^]*3\.057 \[hands\] Hand model session failed to initialize/);
  assert.doesNotMatch(text, /Move a hand\./);
});
