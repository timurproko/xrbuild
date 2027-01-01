// Intent: every file of one Debug Tests run sits in one folder, `.xrbuild/diagnostics/<test>/<run>/` under the person's
// folder, instead of two folders under the app's local data. Runs saved in the earlier two-folder layout move there once;
// Results, the ZIP, Delete and the paired report read keep working on them. Intent (lighter reads): the state read loads
// saved results only when they change, and Results still follows a run that ends or a result that is deleted.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import path from 'node:path';
import fs from 'node:fs/promises';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { TestArchive, appReference } from '../src/debug-test-archive.ts';
import { inspectZip } from '../src/artifact-zip.ts';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { REPO } from '../src/env.ts';
import type { CheckRun, TestState } from '../ui/shared/models/debug-tests.ts';
import { resolveReport } from '@xr-build/pc-checks/reports';

const day = 86400000;
type Legacy = { id: string; check: string; part: string; log: string; logText: string; outcome: CheckRun['outcome']; start: number; journal: boolean };
/** Writes one finalized run as earlier versions saved it: the report in test-runs, the log and program files in test-captures. */
async function legacyRun(legacy: string, source: string, run: Legacy) {
  const reference = `xrbuild-log://v1/${source}/${run.id}/report`, finalized = run.start + 39000;
  const row = { source, run: run.id, check: run.check, scope: run.part, app: appReference('bundled:ui-kit'), build: 'unavailable', platform: 'desktop', start: run.start, finalized, outcome: run.outcome, artifacts: ['report'] };
  const bytes = Buffer.from(JSON.stringify({ ...row, reference, completed: [run.part], attempts: 1, observations: [], events: [{ at: run.start, stage: 'prepare' }] }, null, 2));
  await fs.mkdir(path.join(legacy, 'test-runs', run.id), { recursive: true });
  await fs.writeFile(path.join(legacy, 'test-runs', run.id, 'report.json'), bytes);
  const captures = path.join(legacy, 'test-captures', run.id);
  await fs.mkdir(captures, { recursive: true });
  await fs.writeFile(path.join(captures, run.log), run.logText);
  await fs.writeFile(path.join(captures, 'evidence.json'), JSON.stringify({ observations: [], events: [] }));
  if (run.journal) {
    const journal: CheckRun = { id: run.id, check: run.check, part: run.part, platform: 'desktop', app: 'bundled:ui-kit', appLabel: 'UI Kit', start: run.start, build: 'unavailable', status: 'Done', outcome: run.outcome,
      current: run.part, completed: [run.part], instruction: 'Measurements recorded.', attempt: 1, prompt: null, shareableLog: true, files: [{ id: 'report', name: 'report.json', reference }, { id: 'local-1', name: run.log }] };
    await fs.writeFile(path.join(captures, 'journal.json'), JSON.stringify(journal, null, 2));
  }
  return { ...row, manifest: [{ id: 'report', bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') }] };
}
const gone = (file: string) => assert.rejects(fs.stat(file), { code: 'ENOENT' }, `${file} is gone`);

test('Debug Tests moves runs saved in the earlier two-folder layout into one folder per run, once', async t => {
  const root = await temporaryDirectory(t, { prefix: 'debug-test-move' }), workspace = path.join(root, 'workspace');
  const legacy = path.join(root, 'Local', 'XRBuild', 'diagnostics'), diagnosticsDir = path.join(root, 'profile', '.xrbuild', 'diagnostics');
  const source = randomUUID(), now = Date.now();
  // A Recorder run saved on Dec 31, with its journal; an older run saved before journals listed their files; and a run
  // whose log the move cannot take, because its name is already used in the new folder.
  const recorded = { id: '0cd51e6c-c226-40f3-a46e-b3d533a0c386', check: 'recordings', part: 'capture', log: 'pc-check-recordings-2026-12-31-191916.txt',
    logText: 'Photo: 1920x1080 single desktop; opened again, 842617 bytes.\nHands: stored 5.06 s on desktop; opened again with 48 frames over 5.1 s.\n', outcome: 'recorded' as const, start: now - day, journal: true };
  const older = { id: randomUUID(), check: 'sync', part: 'all', log: 'pc-check-sync-2026-12-30-101500.txt', logText: 'Hand delay, from the 60-second hand timeline (during Sync ON):\n', outcome: 'stopped' as const, start: now - 2 * day, journal: false };
  const blocked = { id: randomUUID(), check: 'inputs', part: 'all', log: 'pc-check-inputs-2026-12-29-090000.txt', logText: 'Controls responded on the first attempt.\n', outcome: 'recorded' as const, start: now - 3 * day, journal: true };
  const rows = [];
  for (const run of [recorded, older, blocked]) rows.push(await legacyRun(legacy, source, run));
  await fs.writeFile(path.join(legacy, 'test-runs', 'index.json'), JSON.stringify(rows, null, 2));
  await fs.writeFile(path.join(legacy, 'test-runs', 'source.json'), JSON.stringify(source));
  await fs.writeFile(path.join(legacy, 'test-captures', 'active.json'), 'null');
  const taken = path.join(diagnosticsDir, blocked.check, blocked.id);
  await fs.mkdir(taken, { recursive: true }); await fs.writeFile(path.join(taken, blocked.log), 'a different file');

  const panel = createServer({ repo: REPO, workspace, diagnosticsDir, legacyDiagnosticsDir: legacy, port: await freePort() });
  await new Promise<void>(resolve => panel.server.listen(panel.port, '127.0.0.1', resolve)); t.after(() => panel.close());
  const post = (route: string, body: object) => fetch(`${panel.url}api/debug/tests/${route}`, { method: 'POST', headers: { origin: new URL(panel.url).origin, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const state = async () => (await (await fetch(panel.url + 'api/debug/tests')).json()) as TestState;
  const { history, error } = await state();
  assert.equal(error, null);
  assert.deepEqual(history.map(run => [run.id, run.check, run.outcome]), [[recorded.id, 'recordings', 'recorded'], [older.id, 'sync', 'stopped'], [blocked.id, 'inputs', 'recorded']]);
  for (const run of [recorded, older]) {
    const folder = path.join(diagnosticsDir, run.check, run.id);
    assert.deepEqual((await fs.readdir(folder)).sort(), ['report.json', run.log].sort(), 'the report and log share one folder, without journal or evidence');
    assert.deepEqual(history.find(item => item.id === run.id)!.files.map(file => file.name).slice(1), ['report.json', run.log]);
  }
  assert.equal(history[0].appLabel, 'UI Kit', 'a run keeps what its journal said');

  // Paired readers resolve the earlier reference against the new folder: the computer keeps its source.
  const read = (key: string) => fs.readFile(path.join(diagnosticsDir, key));
  const report = JSON.parse((await resolveReport(read, `xrbuild-log://v1/${source}/${recorded.id}/report`)).toString());
  assert.deepEqual([report.run, report.check, report.outcome], [recorded.id, 'recordings', 'recorded']);

  // The ZIP and the folder button use the run's one folder.
  const bundle = await post('download-file', { run: recorded.id, artifact: 'archive' });
  assert.equal(bundle.status, 200);
  const zip = path.join(root, 'recorded.zip'); await fs.writeFile(zip, Buffer.from(await bundle.arrayBuffer()));
  const members = new Map<string, string>();
  await inspectZip(zip, async (name, stream) => { const chunks: Buffer[] = []; for await (const chunk of stream) chunks.push(Buffer.from(chunk)); members.set(name, Buffer.concat(chunks).toString()); });
  assert.deepEqual([...members.keys()].sort(), ['report.json', recorded.log].sort());
  assert.equal(members.get(recorded.log), recorded.logText);
  const logId = history[0].files.find(file => file.name === recorded.log)!.id;
  assert.deepEqual(await (await post('path', { run: recorded.id, artifact: logId })).json(), { path: path.join(diagnosticsDir, 'recordings', recorded.id, recorded.log) });

  // The log that could not move stays where it was, still listed and readable, and nothing else of the earlier layout is left.
  const kept = history[2].files.find(file => file.name === blocked.log)!;
  assert.deepEqual(await (await post('path', { run: blocked.id, artifact: kept.id })).json(), { path: path.join(legacy, 'test-captures', blocked.id, blocked.log) });
  assert.equal(await (await post('download-file', { run: blocked.id, artifact: kept.id })).text(), blocked.logText);
  assert.equal(await fs.readFile(path.join(taken, blocked.log), 'utf8'), 'a different file');
  assert.deepEqual(await fs.readdir(legacy), ['test-captures']);
  assert.deepEqual(await fs.readdir(path.join(legacy, 'test-captures')), [blocked.id]);
  assert.deepEqual(await fs.readdir(path.join(legacy, 'test-captures', blocked.id)), [blocked.log]);

  // Deleting that run removes what it left behind too, and the emptied earlier folders with it.
  assert.equal((await post('delete', { run: blocked.id })).status, 200);
  await gone(taken); await gone(path.join(diagnosticsDir, blocked.check)); await gone(legacy);
  assert.deepEqual((await state()).history.map(run => run.id), [recorded.id, older.id]);
});

test('Debug Tests finalizes a run an earlier version left interrupted, in its new folder', async t => {
  const root = await temporaryDirectory(t, { prefix: 'debug-test-move-active' }), workspace = path.join(root, 'workspace');
  const legacy = path.join(root, 'Local', 'XRBuild', 'diagnostics'), diagnosticsDir = path.join(root, 'profile', '.xrbuild', 'diagnostics');
  const run: CheckRun = { id: randomUUID(), check: 'headset', part: 'wifi', platform: 'headset', app: 'bundled:ui-kit', start: Date.now() - 60000, build: 'unavailable', status: 'Running', outcome: 'running', current: 'wifi', completed: ['cable'], instruction: 'Unplug the USB cable from the Quest.', attempt: 1, prompt: null, files: [] };
  const captures = path.join(legacy, 'test-captures', run.id), log = 'pc-check-headset-2026-12-31-101010.txt';
  await fs.mkdir(captures, { recursive: true });
  await fs.writeFile(path.join(captures, 'journal.json'), JSON.stringify(run));
  await fs.writeFile(path.join(captures, 'evidence.json'), JSON.stringify({ observations: [{ part: 'cable', attempt: 1, question: 'Is the app drawing?', answer: 'Yes' }], events: [{ at: run.start, stage: 'part:cable' }] }));
  await fs.writeFile(path.join(captures, log), 'Cable: confirmed startup, reload and Stop.\n');
  await fs.writeFile(path.join(legacy, 'test-captures', 'active.json'), JSON.stringify(run));
  const panel = createServer({ repo: REPO, workspace, diagnosticsDir, legacyDiagnosticsDir: legacy, port: await freePort() });
  await new Promise<void>(resolve => panel.server.listen(panel.port, '127.0.0.1', resolve)); t.after(() => panel.close());
  const { history, error } = await (await fetch(panel.url + 'api/debug/tests')).json() as TestState;
  assert.equal(error, null);
  assert.deepEqual(history.map(item => [item.id, item.outcome, item.completed]), [[run.id, 'interrupted', ['cable']]]);
  const folder = path.join(diagnosticsDir, 'headset', run.id);
  assert.deepEqual((await fs.readdir(folder)).sort(), ['report.json', log].sort());
  const report = JSON.parse(await fs.readFile(path.join(folder, 'report.json'), 'utf8'));
  assert.deepEqual(report.observations.map((item: { answer: string }) => item.answer), ['Yes'], 'the interrupted run keeps the evidence it had saved');
  assert.equal(JSON.parse(await fs.readFile(path.join(diagnosticsDir, 'active.json'), 'utf8')), null);
  await gone(legacy);
});

test('Debug Tests reads saved results again only after a run ends or a result is deleted, by this panel or another', async t => {
  const root = await temporaryDirectory(t, { prefix: 'debug-test-reads' });
  // Two panels share the person's diagnostics folder, as a development panel and the installed one do.
  const archive = new TestArchive(root), other = new TestArchive(root);
  const finish = async (owner: TestArchive, check: string) => {
    const run: CheckRun = { id: randomUUID(), check, part: 'all', platform: 'desktop', app: 'bundled:ui-kit', start: Date.now(), build: 'unavailable', status: 'Running', outcome: 'running', current: null, completed: [], instruction: '', attempt: 1, prompt: null, files: [] };
    const lease = await owner.lock();
    try { await owner.begin(run); await owner.finish({ ...run, status: 'Done', outcome: 'recorded' }, [], []); } finally { await lease.release(); }
    return run.id;
  };
  const first = await finish(archive, 'recordings');
  assert.deepEqual((await archive.history()).map(run => run.id), [first]);
  const opened = t.mock.method(fs, 'open');
  await archive.history(); await archive.history();
  assert.equal(opened.mock.callCount(), 0, 'a read with nothing changed opens no saved file');
  const second = await finish(other, 'sync');
  assert.deepEqual((await archive.history()).map(run => run.id), [second, first], 'a run another panel finished appears');
  await other.remove(first);
  assert.deepEqual((await archive.history()).map(run => run.id), [second], 'a result another panel deleted goes');
  await archive.remove(second);
  assert.deepEqual(await archive.history(), []);
});

test('Delete all results removes every saved result of one test with its folder, keeps other tests\' results, and keeps a result whose files cannot go', async t => {
  const root = await temporaryDirectory(t, { prefix: 'debug-test-delete-all' }), archive = new TestArchive(root);
  const finish = async (check: string) => {
    const run: CheckRun = { id: randomUUID(), check, part: 'all', platform: 'desktop', app: 'bundled:ui-kit', start: Date.now(), build: 'unavailable', status: 'Running', outcome: 'running', current: null, completed: [], instruction: '', attempt: 1 } as CheckRun;
    const lease = await archive.lock();
    try { await archive.begin(run); await archive.finish({ ...run, status: 'Done', outcome: 'recorded' }, [], []); } finally { await lease.release(); }
    return run.id;
  };
  const [a, b, other] = [await finish('recordings'), await finish('recordings'), await finish('sync')];
  const stuck = await finish('recordings');
  const real = fs.rm.bind(fs);
  const refuse = t.mock.method(fs, 'rm', (target: string, options: object) => String(target).includes(stuck) ? Promise.reject(new Error('The file is in use.')) : real(target, options));
  const { deleted, failed } = await archive.removeAll('recordings');
  assert.equal(deleted, 2);
  assert.deepEqual(failed.map(item => [item.run, item.reason]), [[stuck, 'The file is in use.']]);
  assert.deepEqual((await archive.history()).map(run => run.id).sort(), [other, stuck].sort(), 'the other test and the failed result stay listed');
  await gone(path.join(root, 'recordings', a)); await gone(path.join(root, 'recordings', b));
  refuse.mock.restore();
  assert.equal((await archive.removeAll('recordings')).deleted, 1);
  assert.deepEqual((await archive.history()).map(run => run.id), [other]);
  await assert.rejects(() => archive.removeAll('../outside'), /Invalid test/);
});
