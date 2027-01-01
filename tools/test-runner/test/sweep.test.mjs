// Intent: interrupted test commands and browser tests run without the runner left 117 runs and about 300 test folders
// in the fallback scratch folder of a development PC, and nothing removed them. A later run removes old leftovers,
// never a folder a live run still uses (XR2-1048).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RUN_MARKER, RUN_PURPOSE, withScratchRun } from '../scratch.mjs';
import { CLAIMED, OLD_FOLDER_MS, sweepOldScratch } from '../sweep.mjs';
import { onTeardown, temporaryDirectory } from '../temp.mjs';
import { RECENT_RUN_MS } from '../wipe.mjs';

const windows = { skip: process.platform !== 'win32' && 'the sweep runs on Windows, where a rename proves nothing in a folder is open' };
const user = os.userInfo().username;
const exists = file => fs.access(file).then(() => true, () => false);
const later = ms => () => Date.now() + ms + 60_000;

/** A process that has run and exited, so its id is a real one that no longer runs. */
async function exitedPid() {
  const child = spawn(process.execPath, ['-e', ''], { stdio: 'ignore', windowsHide: true });
  await new Promise(resolve => child.once('exit', resolve));
  return child.pid;
}
/**
 * A process that keeps running, with `args` on its command line and `cwd` as its working folder. It is returned once its
 * code runs, since Windows opens a new process's working folder after its start is reported, and stopped before the
 * test's folders are removed: one it works in cannot be removed while it runs.
 */
async function running(t, args = [], cwd) {
  const child = spawn(process.execPath, ['-e', 'console.log("up"); setInterval(() => {}, 1000)', '--', ...args], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true, ...(cwd ? { cwd } : {}) });
  onTeardown(t, () => new Promise(resolve => { if (child.exitCode !== null || child.signalCode !== null) resolve(); else { child.once('exit', resolve); child.kill(); } }));
  await new Promise((resolve, reject) => { child.stdout.once('data', resolve); child.once('error', reject); });
  return child;
}
/** Resolves once `pid`, a process this user started, no longer runs. */
async function ended(pid) {
  for (;;) {
    try { process.kill(pid, 0); } catch (error) { if (error.code === 'ESRCH') return; throw error; }
    await new Promise(resolve => setTimeout(resolve, 50));
  }
}
async function folder(parent, name, marker) {
  const dir = path.join(parent, name);
  await fs.mkdir(path.join(dir, 'Default'), { recursive: true });
  await fs.writeFile(path.join(dir, 'Default', 'History'), 'x'.repeat(2048));
  if (marker) await fs.writeFile(path.join(dir, RUN_MARKER), JSON.stringify({ purpose: RUN_PURPOSE, version: 1, repo: 'repo', user, token: name, started: new Date().toISOString(), ...marker }));
  return dir;
}

test('a later run removes old runs and test folders, never one a live run uses', windows, async t => {
  const outside = await temporaryDirectory(t, { prefix: 'outside' }), parent = await temporaryDirectory(t, { prefix: 'sweep' });
  const dead = await exitedPid();
  const runner = await running(t);
  await folder(parent, 'r-dead01', { pid: dead, children: [dead] });
  await folder(parent, 'r-live01', { pid: runner.pid });
  await folder(parent, 'r-kept01', { pid: dead, keep: true });
  await folder(parent, 'r-other1', { pid: dead, user: `${user}-other` });
  // A run whose own removal failed after it took the marker, as older runners removed it first.
  await folder(parent, 'r-nomrk1');
  await folder(parent, 'shell-browser-OldAb1');
  const named = await folder(parent, 'shell-browser-NamedA');
  const browser = await running(t, [`--user-data-dir=${named}`]);
  const open = await folder(parent, 'panel-server-OpenB1');
  await running(t, [], path.join(open, 'Default'));
  // What a sweep stopped at its budget left behind: already claimed, by a process that is gone.
  await folder(parent, `${CLAIMED}${dead}-shell-browser-Half01`);
  await fs.mkdir(path.join(parent, 'notes')); await fs.writeFile(path.join(parent, 'task.json'), '{}');
  await fs.writeFile(path.join(outside, 'sentinel'), 'outside');
  await fs.symlink(outside, path.join(parent, 'r-link01'), 'junction');
  onTeardown(t, () => fs.unlink(path.join(parent, 'r-link01')));

  const first = await sweepOldScratch(parent, { now: later(RECENT_RUN_MS) });
  assert.equal(first.error, null);
  assert.deepEqual(first.removed.map(({ name }) => name).sort(), [`${CLAIMED}${dead}-shell-browser-Half01`, 'r-dead01']);
  assert.ok(first.removed.every(({ bytes }) => bytes >= 2048), 'the removed bytes are counted');
  const quiet = Object.fromEntries(first.kept.map(({ name, reason }) => [name, reason]));
  for (const name of ['r-nomrk1', 'shell-browser-OldAb1']) assert.equal(quiet[name], 'written to within 1440 minutes', 'an unmarked folder waits a day');

  const second = await sweepOldScratch(parent, { now: later(OLD_FOLDER_MS) });
  assert.deepEqual(second.removed.map(({ name }) => name).sort(), ['r-nomrk1', 'shell-browser-OldAb1']);
  assert.deepEqual(Object.fromEntries(second.kept.map(({ name, reason }) => [name, reason])), {
    'r-live01': `in use by process ${runner.pid}`,
    'r-kept01': 'kept on request',
    'r-other1': `owned by another user (${user}-other)`,
    'shell-browser-NamedA': `named by node.exe ${browser.pid}`,
    'panel-server-OpenB1': 'in use (EPERM)',
  });
  assert.deepEqual((await fs.readdir(parent)).sort(), ['notes', 'panel-server-OpenB1', 'r-kept01', 'r-link01', 'r-live01', 'r-other1', 'shell-browser-NamedA', 'task.json']);
  assert.ok(await exists(path.join(outside, 'sentinel')), 'a link is never followed');
});

test('a run its own cleanup could not finish keeps its marker and goes at a later start once nothing holds it', windows, async t => {
  const base = await temporaryDirectory(t, { prefix: 'sweep-e2e' }), fallback = path.join(base, 'XRBuild', 's'), record = path.join(base, 'holder');
  const env = { ...process.env, ProgramData: base, XRB_TEST_ROOT: '', XRB_TEST_RUN: '', DELIVERY_SCRATCH: '' };
  let holder;
  onTeardown(t, async () => { if (holder) { try { process.kill(holder); } catch {} await ended(holder); } });
  // The test command leaves a process working in its run, as a killed test file's worker does.
  const leave = `const { spawn } = require('node:child_process'), fs = require('node:fs'), p = require('node:path');
    const held = p.join(process.env.XRB_TEST_ROOT, 'held'); fs.mkdirSync(held);
    const child = spawn(process.execPath, ['-e', 'console.log("up"); setInterval(() => {}, 1000)'], { cwd: held, detached: true, stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
    child.stdout.once('data', () => { fs.writeFileSync(${JSON.stringify(record)}, String(child.pid)); child.stdout.destroy(); child.unref(); });`;
  const cli = spawn(process.execPath, [fileURLToPath(new URL('../run.mjs', import.meta.url)), '--path-tail=0', '--exec', '--', 'node', '-e', leave], { env, stdio: 'ignore', windowsHide: true });
  assert.equal(await new Promise(resolve => cli.once('exit', resolve)), 1, 'a run that could not be removed fails');
  holder = Number(await fs.readFile(record, 'utf8'));
  const [left] = await fs.readdir(fallback);
  assert.match(left, /^r-[a-z0-9]{6}$/);
  assert.ok(await exists(path.join(fallback, left, RUN_MARKER)), 'the marker is removed last, so it stays');

  const lines = [], start = now => withScratchRun(() => {}, { env, tail: 0, log: line => lines.push(line), sweep: { now } });
  await start(later(RECENT_RUN_MS));
  assert.ok(await exists(path.join(fallback, left)), 'kept while a process still works in it');
  process.kill(holder); await ended(holder); holder = undefined;
  await withScratchRun(() => {}, { env: { ...env, XRB_TEST_ROOT: fallback }, tail: 0, log: line => lines.push(line), sweep: { now: later(RECENT_RUN_MS) } });
  assert.ok(await exists(path.join(fallback, left)), 'an explicit XRB_TEST_ROOT is never swept');
  assert.deepEqual(lines, []);
  await start(later(RECENT_RUN_MS));
  assert.deepEqual(await fs.readdir(fallback), []);
  assert.equal(lines.length, 1);
  assert.match(lines[0], new RegExp(`^\\[test-runner\\] Removed 1 old test folder\\(s\\) \\(\\d+ KiB\\) from ${fallback.replace(/\\/g, '\\\\')}$`));
});
