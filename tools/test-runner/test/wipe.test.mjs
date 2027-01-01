import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { RUN_MARKER, RUN_PURPOSE } from '../scratch.mjs';
import { onTeardown, temporaryDirectory } from '../temp.mjs';
import { liveProcesses } from '../processes.mjs';
import { listScratchRuns, wipeScratchRuns } from '../wipe.mjs';

const user = os.userInfo().username;
async function run(parent, name, marker, payload = 'x'.repeat(100)) {
  const dir = path.join(parent, name);
  await fs.mkdir(path.join(dir, 'deep'), { recursive: true });
  await fs.writeFile(path.join(dir, 'deep', 'output.bin'), payload);
  if (marker) await fs.writeFile(path.join(dir, RUN_MARKER), JSON.stringify({ purpose: RUN_PURPOSE, version: 1, repo: 'repo', user, pid: 999999, token: name, started: new Date().toISOString(), ...marker }));
  return dir;
}
const exists = file => fs.access(file).then(() => true, () => false);

test('wipe includes idle xrbuild runs never workflow owners', async t => {
  // The link target is allocated first so teardown removes the run parent (and its link) before the target.
  const outside = await temporaryDirectory(t, { prefix: 'outside' }), parent = await temporaryDirectory(t, { prefix: 'wipe' });
  // Workflow-owned content of the task folder: its marker and other folders are not runs.
  await fs.writeFile(path.join(parent, '.delivery-task.json'), '{"owner":"workflow"}');
  await fs.mkdir(path.join(parent, 'task-notes')); await fs.writeFile(path.join(parent, 'task-notes', 'keep.txt'), 'keep');
  const idle = await run(parent, 'r-idle01', {});
  const unmarked = await run(parent, 'r-unmark', null);
  const foreign = await run(parent, 'r-foreig', { user: `${user}-other` });
  const live = await run(parent, 'r-live01', { pid: process.pid });
  const current = await run(parent, 'r-curr01', { token: 'current-token' });
  const malformed = await run(parent, 'r-badmrk', null); await fs.writeFile(path.join(malformed, RUN_MARKER), '{not json');
  await fs.writeFile(path.join(outside, 'sentinel'), 'outside');
  await fs.symlink(outside, path.join(parent, 'r-link01'), 'junction');
  // Owned removal refuses external links by design: the test removes its own link before its folders go.
  onTeardown(t, () => fs.unlink(path.join(parent, 'r-link01')));
  const options = { current: 'current-token', mayRun: pid => pid === process.pid, recentMs: 0 };

  const listed = await listScratchRuns(parent, options);
  assert.deepEqual(listed.runs.map(r => r.name), ['r-idle01']);
  const reasons = Object.fromEntries(listed.untouched.map(u => [u.name, u.reason]));
  assert.deepEqual(Object.keys(reasons).sort(), ['r-badmrk', 'r-curr01', 'r-foreig', 'r-link01', 'r-live01', 'r-unmark']);
  assert.match(reasons['r-link01'], /link/); assert.match(reasons['r-unmark'], /marker/); assert.match(reasons['r-foreig'], /another user/);
  assert.match(reasons['r-live01'], /in use/); assert.match(reasons['r-curr01'], /current run/); assert.match(reasons['r-badmrk'], /marker/);

  const report = await wipeScratchRuns([parent, parent], options);
  assert.equal(report.parents.length, 1, 'the same parent is scanned once');
  const [wiped] = report.parents[0].runs;
  assert.equal(wiped.result, 'removed'); assert.ok(wiped.bytes >= 100); assert.equal(report.removedBytes, wiped.removedBytes);
  assert.ok(report.removedBytes >= 100, 'only bytes actually removed are counted');
  assert.equal(await exists(idle), false);
  for (const kept of [unmarked, foreign, live, current, malformed, path.join(parent, '.delivery-task.json'), path.join(parent, 'task-notes', 'keep.txt'), path.join(outside, 'sentinel'), path.join(parent, 'r-link01')]) assert.ok(await exists(kept), kept);

  // A run that starts again between listing and removal is left and reported, with no bytes counted.
  const restarted = await run(parent, 'r-again1', {});
  let calls = 0;
  const raced = await wipeScratchRuns([parent], { current: 'current-token', mayRun: pid => pid === process.pid || pid === 999999 && ++calls > 1, recentMs: 0 });
  const again = raced.parents[0].runs.find(r => r.name === 'r-again1');
  assert.equal(again.result, 'skipped'); assert.equal(raced.removedBytes, 0); assert.ok(await exists(restarted));

  // A missing parent is no error; a relative or volume-root parent is refused.
  assert.deepEqual((await wipeScratchRuns([path.join(parent, 'missing')], { recentMs: 0 })).parents[0].absent, true);
  await assert.rejects(listScratchRuns('relative'), /absolute/);
  await assert.rejects(listScratchRuns(path.parse(parent).root), /volume root/);
  const mayRun = liveProcesses({ snapshot: async () => ({ running: new Set() }) });
  assert.equal(await mayRun(process.pid), true); assert.equal(await mayRun(0), true, 'an invalid pid is never proof of absence');
});

test('a run stays while its test command or recent writes survive a killed runner', async t => {
  const parent = await temporaryDirectory(t, { prefix: 'wipe' });
  // The runner (999999) is gone but the test command it recorded still runs.
  const orphaned = await run(parent, 'r-child1', { children: [process.pid] });
  // Nothing recorded is alive, but a test worker wrote into the run a moment ago.
  const recent = await run(parent, 'r-recnt1', {});
  const old = await run(parent, 'r-old001', {});
  const past = new Date(Date.now() - 60 * 60 * 1000);
  for (const file of [path.join(old, 'deep', 'output.bin'), path.join(old, 'deep'), path.join(old, RUN_MARKER), old]) await fs.utimes(file, past, past);
  const options = { mayRun: pid => pid === process.pid };
  const listed = await listScratchRuns(parent, options);
  assert.deepEqual(listed.runs.map(r => r.name), ['r-old001']);
  const reasons = Object.fromEntries(listed.untouched.map(u => [u.name, u.reason]));
  assert.equal(reasons['r-child1'], `in use by process ${process.pid}`);
  assert.match(reasons['r-recnt1'], /^in use: written to within the last 15 minutes$/);
  await wipeScratchRuns([parent], options);
  assert.ok(await exists(orphaned)); assert.ok(await exists(recent)); assert.equal(await exists(old), false);
});

test('a run that cannot be inspected is kept with its reason and the other runs are still listed', async t => {
  const parent = await temporaryDirectory(t, { prefix: 'wipe' });
  const unreadable = await run(parent, 'r-noread', {}), idle = await run(parent, 'r-idle02', {});
  const newestChange = async dir => { if (dir === unreadable) throw Object.assign(new Error('permission denied'), { code: 'EACCES' }); return 0; };
  const options = { mayRun: () => false, newestChange };
  const listed = await listScratchRuns(parent, options);
  assert.deepEqual(listed.runs.map(r => r.name), ['r-idle02']);
  assert.deepEqual(listed.untouched, [{ name: 'r-noread', path: unreadable, reason: 'in use: could not be inspected (EACCES)' }]);
  await wipeScratchRuns([parent], options);
  assert.ok(await exists(unreadable)); assert.equal(await exists(idle), false);
});

// Intent: the explicit wipe behind pnpm panel:dev:clean removes an idle run whose process has exited even when Windows
// refuses to open its id, and never a run whose process still runs (XR2-1048's sweep checks the same ids this way).
test('an exited run whose process id Windows refuses to open is wiped, a running one is kept', async t => {
  const parent = await temporaryDirectory(t, { prefix: 'wipe' });
  const exited = await run(parent, 'r-gone01', { pid: 424242 });
  const live = await run(parent, 'r-runs01', { pid: 424343, children: [424344] });
  const refused = pid => { if ([424242, 424343, 424344].includes(pid)) throw Object.assign(new Error('access denied'), { code: 'EPERM' }); };
  // Until the listing is read, nothing is known: a failed listing keeps the run.
  const unlistable = liveProcesses({ kill: refused, snapshot: async () => { throw new Error('Could not list processes'); } });
  assert.deepEqual((await listScratchRuns(parent, { mayRun: unlistable, recentMs: 0 })).runs, []);
  const mayRun = liveProcesses({ kill: refused, snapshot: async () => ({ running: new Set([424343, 424344]) }) });
  const listed = await listScratchRuns(parent, { mayRun, recentMs: 0 });
  assert.deepEqual(listed.runs.map(r => r.name), ['r-gone01']);
  assert.equal(Object.fromEntries(listed.untouched.map(u => [u.name, u.reason]))['r-runs01'], 'in use by process 424343');
  const report = await wipeScratchRuns([parent], { mayRun, recentMs: 0 });
  assert.equal(report.parents[0].runs[0].result, 'removed');
  assert.equal(await exists(exited), false); assert.ok(await exists(live));
});
