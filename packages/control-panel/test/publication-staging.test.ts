// Per-job staging lifetime: publication, package and source inputs exist only while their job runs; every terminal
// state removes them, a removal that does not complete is recorded and retried, and final builds are never touched.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import test, { type TestContext } from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { Panel } from '../src/panel.ts';
import { readProject, type Manifest } from '../src/projects.ts';
import { writeBuildReceipt } from '../src/publication.ts';
import { readCleanupLedger, retryPendingCleanup } from '../src/cleanup-pending.ts';
import { JOB_STAGING_OWNER, STAGE_KEEP, STAGE_MARKER, jobStagingRetry, type StageRemover } from '../src/job-staging.ts';
import type { Job } from '../src/jobs.ts';
import { HEADSET_DECLARATION } from './fixtures/headset-run-declaration.ts';

async function fixture(t: TestContext) {
  const root = await fs.realpath(await temporaryDirectory(t, { prefix: 'job-staging' }));
  const core = path.join(root, 'core'), workspace = path.join(root, 'workspace'), state = path.join(root, 'state');
  for (const dir of [core, workspace, state]) await fs.mkdir(dir);
  const write = async (file: string, value: unknown) => { await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, typeof value === 'string' ? value : JSON.stringify(value)); };
  const dir = path.join(workspace, 'projects/unsorted/demo');
  const manifest: Manifest = { name: 'Demo', kind: 'app', entry: 'dist', target: 'webxr', publication: { enabled: true, publisher: 'fixture', id: '11111111-1111-4111-8111-111111111111', slug: 'demo' } };
  await write(path.join(dir, 'xrb-project.json'), manifest);
  await write(path.join(dir, 'dist/index.html'), '<html><head></head><body>staged app</body></html>');
  await write(path.join(dir, 'dist/asset.txt'), 'asset');
  const project = async () => (await readProject(dir, 'demo', 'unsorted'))!;
  const receipt = async () => { const p = await project(); await writeBuildReceipt(workspace, p.id, p.manifestMtimeMs, path.join(dir, 'dist')); };
  await receipt();
  // Final outputs that exist before any job: never staging, never touched.
  const finals = { [path.join(workspace, 'builds/fixture/0.9.0/old.zip')]: 'old package', [path.join(workspace, 'builds/source/demo-old.zip')]: 'old source' };
  for (const [file, text] of Object.entries(finals)) await write(file, text);
  const panel = new Panel(core, workspace, { send() {} } as unknown as ConstructorParameters<typeof Panel>[2]);
  onTeardown(t, () => panel.dispose());
  panel.nativeProviders = async () => ({ providers: [], rejected: [], error: null });
  const ledger = path.join(state, 'cleanup-pending-v1.json');
  panel.stagingCleanup = { ledger, ledgerOptions: { restrict: async () => {} } };
  const stages = async (folder: string) => (await fs.readdir(path.join(workspace, 'build', folder)).catch(() => [])).filter(name => /^[ps]-/.test(name));
  const finished = async (job: Job) => { await panel.jobs.wait(job); return job; };
  const finalsUnchanged = async () => { for (const [file, text] of Object.entries(finals)) assert.equal(await fs.readFile(file, 'utf8'), text, file); };
  return { root, workspace, dir, write, panel, project, receipt, ledger, stages, finished, finalsUnchanged };
}

type Publish = (input: { app: string; version?: string }) => Promise<Record<string, unknown>>;
function publisher(f: Awaited<ReturnType<typeof fixture>>, publish: Publish, releases?: Publish) {
  f.panel.publishers = { found: [{ dir: f.workspace, publisher: { name: 'fixture', origin: 'https://example.test', validate: () => [],
    status: async () => ({ state: 'unpublished', selectedUrl: '' }), publish: publish as never, unpublish: async () => ({}),
    ...(releases ? { releases: { catalog: async () => ({ revision: 'r1', releases: [], requestedReleaseId: null, liveReleaseId: null, legacyLive: false }),
      publish: releases as never, activate: async () => ({}) as never, delete: async () => ({}) as never } } : {}) } as never }], problems: [] };
}
/** Build packages a page only when the saved build target is a headset. */
async function useHeadset(f: Awaited<ReturnType<typeof fixture>>, platform = 'headset') {
  const { platform: _drop, ...rest } = (await f.project()).manifest as Manifest & { platform?: string };
  await f.write(path.join(f.dir, 'xrb-project.json'), platform === 'headset' ? { ...rest, target: 'webxr', platform } : rest);
  await f.receipt();
}
/** A target that reads every staged file after a delay, so disposal must wait for it. */
async function readAll(app: string) {
  await new Promise(resolve => setTimeout(resolve, 20));
  const files = (await fs.readdir(app, { recursive: true })).map(String).sort();
  const texts: Record<string, string> = {};
  for (const file of files) if ((await fs.stat(path.join(app, file))).isFile()) texts[file.split(path.sep).join('/')] = await fs.readFile(path.join(app, file), 'utf8');
  return texts;
}

test('publish and embedded Build freeze App values without rewriting the shared built page', async t => {
  const f = await fixture(t), entry = path.join(f.dir, 'dist/index.html');
  const pages: string[] = [], packages: string[] = [];
  publisher(f, async input => {
    pages.push(await fs.readFile(path.join(input.app, 'index.html'), 'utf8'));
    return { url: 'https://example.test/demo/' };
  });
  const base = (await f.project()).manifest!;
  const save = async (fields: Partial<Manifest>) => {
    await f.write(path.join(f.dir, 'xrb-project.json'), { ...base, ...fields });
    await f.receipt();
  };
  const release = async () => {
    const job = await f.finished(await f.panel.publish(await f.project()));
    assert.equal(job.state, 'done', job.error);
  };
  await release();
  // Ordinary build preparation can refresh the app icon. Only the App stamp must stay out of shared output.
  const before = await fs.readFile(entry, 'utf8');
  assert.doesNotMatch(pages[0], /__APP_SETTINGS__/);
  const appSettings: Manifest['appSettings'] = [{ id: 'music', label: 'Music', type: 'toggle', default: true }];
  await save({ appSettings });
  await release();
  assert.match(pages[1], /__APP_SETTINGS__=\{"music":true\}/);
  await save({ appSettings, appSettingValues: { music: false } });
  assert.equal(pages.length, 2, 'saving settings does not touch the live release');
  assert.match(pages.at(-1)!, /__APP_SETTINGS__=\{"music":true\}/);
  f.panel.packagers = { found: [{ dir: f.workspace, plugin: { key: 'bundled:platform-headset' } as never, run: HEADSET_DECLARATION, packager: { name: 'headset', label: 'Headset', target: 'webxr', identityFields: [], validate: () => [],
    async build(input: { app: string; out: string }) {
      packages.push(await fs.readFile(path.join(input.app, 'index.html'), 'utf8'));
      await fs.mkdir(input.out, { recursive: true });
      const file = path.join(input.out, 'demo.zip'); await fs.writeFile(file, 'fixture package');
      return { file, sizeBytes: 15 };
    } } as never }], problems: [] };
  await useHeadset(f);
  const build = await f.finished(await f.panel.packageBuild(await f.project(), {}));
  assert.equal(build.state, 'done', build.error);
  assert.match(packages[0], /__APP_SETTINGS__=\{"music":false\}/);
  await useHeadset(f, 'browser');
  await release();
  assert.match(pages[2], /__APP_SETTINGS__=\{"music":false\}/);
  assert.doesNotMatch(pages[2], /app-preview-token|app-panel/);
  assert.equal(await fs.readFile(entry, 'utf8'), before);
});

test('publication staging is disposed after every terminal job', async t => {
  const f = await fixture(t);
  const seen: Array<{ app: string; texts: Record<string, string>; marker: boolean }> = [];
  const capture: Publish = async input => {
    // The stage is complete and marked while the target reads it.
    seen.push({ app: input.app, texts: await readAll(input.app), marker: !!await fs.stat(path.join(input.app, '../..', STAGE_MARKER)).catch(() => null) });
    return { url: 'https://example.test/demo/', ...(input.version ? { releaseId: 'rel-1', version: input.version } : {}) };
  };
  const fail: Publish = async input => { await readAll(input.app); throw new Error('synthetic publisher failure'); };

  // Unversioned publisher: success, then failure.
  publisher(f, capture);
  let job = await f.finished(await f.panel.publish(await f.project()));
  assert.equal(job.state, 'done', job.error ?? '');
  assert.match(seen[0].app, /publication-inputs[\\/]p-[A-Za-z0-9]{6}[\\/]inputs[\\/]app$/);
  assert.equal(seen[0].texts['asset.txt'], 'asset'); assert.match(seen[0].texts['index.html'], /staged app/); assert.ok(seen[0].marker);
  await assert.rejects(fs.access(seen[0].app)); assert.deepEqual(await f.stages('publication-inputs'), []);
  publisher(f, fail);
  job = await f.finished(await f.panel.publish(await f.project()));
  assert.equal(job.state, 'failed'); assert.match(job.error!, /synthetic publisher failure/);
  assert.deepEqual(await f.stages('publication-inputs'), []);

  // Versioned publisher: the stamped page is read, then removed; failure too.
  publisher(f, capture, capture);
  job = await f.finished(await f.panel.publish(await f.project(), { version: '1.0.0', expectedRevision: 'r1' }));
  assert.equal(job.state, 'done', job.error ?? '');
  assert.match(seen[1].texts['index.html'], /1\.0\.0/);
  await assert.rejects(fs.access(seen[1].app)); assert.deepEqual(await f.stages('publication-inputs'), []);
  publisher(f, capture, fail);
  job = await f.finished(await f.panel.publish(await f.project(), { version: '1.0.1', expectedRevision: 'r1' }));
  assert.equal(job.state, 'failed'); assert.deepEqual(await f.stages('publication-inputs'), []);

  // Stage construction throws (a hard-linked input is refused while copying): the partial stage is removed.
  await fs.link(path.join(f.dir, 'dist/asset.txt'), path.join(f.dir, 'dist/linked.txt')); await f.receipt();
  publisher(f, async () => assert.fail('a refused stage never reaches the publisher'));
  job = await f.finished(await f.panel.publish(await f.project()));
  assert.equal(job.state, 'failed'); assert.match(job.error!, /unlinked/);
  assert.deepEqual(await f.stages('publication-inputs'), []);
  publisher(f, async () => assert.fail('a refused stage never reaches the publisher'), async () => assert.fail('nor the versioned one'));
  job = await f.finished(await f.panel.publish(await f.project(), { version: '1.0.2', expectedRevision: 'r1' }));
  assert.equal(job.state, 'failed'); assert.deepEqual(await f.stages('publication-inputs'), []);
  await fs.unlink(path.join(f.dir, 'dist/linked.txt')); await f.receipt();

  // Package staging: success (its final package stays), failure and cancellation.
  let built = '', entered!: () => void;
  const target = { name: 'headset', label: 'Headset', target: 'webxr', identityFields: [], validate: () => [] };
  f.panel.packagers = { found: [{ dir: f.workspace, plugin: { key: 'bundled:platform-headset' } as never, run: HEADSET_DECLARATION, packager: { ...target, build: async (input: any) => {
    built = input.app; await readAll(input.app);
    await fs.mkdir(input.out, { recursive: true }); const file = path.join(input.out, 'demo.zip'); await fs.writeFile(file, 'package');
    return { file, sizeBytes: 7 };
  } } as never }], problems: [] };
  await useHeadset(f);
  job = await f.finished(await f.panel.packageBuild(await f.project(), {}));
  assert.equal(job.state, 'done', job.error ?? '');
  assert.match(built, /package-inputs[\\/]p-/); await assert.rejects(fs.access(built));
  const zip = (job.result as { zip: string }).zip;
  assert.equal(await fs.readFile(zip, 'utf8'), 'package'); assert.ok(zip.startsWith(path.join(f.workspace, 'builds')));
  assert.deepEqual(await f.stages('package-inputs'), []);
  f.panel.packagers.found[0].packager = { ...target, build: async (input: any) => { await readAll(input.app); throw new Error('synthetic target failure'); } } as never;
  job = await f.finished(await f.panel.packageBuild(await f.project(), {}));
  assert.equal(job.state, 'failed'); assert.deepEqual(await f.stages('package-inputs'), []);
  const started = new Promise<void>(resolve => { entered = resolve; });
  f.panel.packagers.found[0].packager = { ...target, build: async (input: any) => {
    entered(); await new Promise<void>(resolve => input.signal.addEventListener('abort', () => resolve(), { once: true }));
    await readAll(input.app); throw new Error('aborted');
  } } as never;
  const cancelled = await f.panel.packageBuild(await f.project(), {}); await started;
  assert.equal((await f.stages('package-inputs')).length, 1, 'only the running job has a stage');
  f.panel.jobs.cancel(cancelled.id); await f.finished(cancelled);
  assert.equal(cancelled.state, 'cancelled'); assert.deepEqual(await f.stages('package-inputs'), []);

  // Source staging: the export fails inside its stage (no lockfile in this fixture) and the stage is gone.
  job = await f.finished(await f.panel.sourceExport(await f.project(), {}));
  assert.equal(job.state, 'failed'); assert.match(job.error!, /lockfile/);
  await fs.access(path.join(f.workspace, 'build/source-inputs')); assert.deepEqual(await f.stages('source-inputs'), []);

  await f.finalsUnchanged();
  assert.equal(await fs.readFile(zip, 'utf8'), 'package');
  // Nothing was left behind, so nothing was recorded.
  assert.deepEqual((await readCleanupLedger(f.ledger)).items, []);
});

test('a stage removal that does not complete stays pending, never fails the job, and is retried until removed', async t => {
  const f = await fixture(t);
  let app = '';
  publisher(f, async input => { app = input.app; await readAll(input.app); return {}; });
  const held: StageRemover = async (root, name) => ({ result: 'failed', reason: 'owned-removal-failed', removedBytes: 0, removedFiles: 0,
    errors: [{ path: path.join(root, name), code: 'EBUSY', error: 'resource busy or locked' }],
    inventory: { path: path.join(root, name), bytes: 42, files: 2, size: 'complete', fingerprint: 'x', entries: [], errors: [], absent: false } });
  f.panel.stagingCleanup.remove = held;
  let job = await f.finished(await f.panel.publish(await f.project()));
  assert.equal(job.state, 'done', 'a cleanup failure never fails the completed producer');
  assert.ok(job.lines.some(line => /WARNING: staging folder was not removed \(owned-removal-failed: EBUSY/.test(line)));
  const stage = path.dirname(path.dirname(app));
  await fs.access(stage);
  let items = (await readCleanupLedger(f.ledger)).items;
  assert.equal(items.length, 1);
  assert.deepEqual({ owner: items[0].owner, state: items[0].state, path: items[0].path, bytes: items[0].bytes }, { owner: JOB_STAGING_OWNER, state: 'failed', path: stage, bytes: 42 });
  assert.match(items[0].error!, /EBUSY/);

  // A permission error thrown by the remover is a named failure too; the second stage stays pending beside the first.
  f.panel.stagingCleanup.remove = async () => { throw Object.assign(new Error('operation not permitted'), { code: 'EPERM' }); };
  job = await f.finished(await f.panel.publish(await f.project()));
  assert.equal(job.state, 'done');
  items = (await readCleanupLedger(f.ledger)).items.filter(item => item.state !== 'removed');
  assert.equal(items.length, 2); assert.ok(items.some(item => item.reason === 'stage-removal-error' && /EPERM/.test(item.error!)));

  // The ledger retry removes the first with fresh proof (this process's finished stage); the next job recovers the rest.
  delete f.panel.stagingCleanup.remove;
  const first = (await readCleanupLedger(f.ledger)).items.find(item => item.path === stage)!;
  const retried = await retryPendingCleanup(f.ledger, { [JOB_STAGING_OWNER]: jobStagingRetry() }, { item: first.id, restrict: async () => {} });
  assert.equal(retried.records[0].state, 'removed'); await assert.rejects(fs.access(first.path));
  job = await f.finished(await f.panel.publish(await f.project()));
  assert.equal(job.state, 'done');
  assert.deepEqual(await f.stages('publication-inputs'), []);
  assert.deepEqual((await readCleanupLedger(f.ledger)).items.filter(item => item.state !== 'removed'), []);
});

test('recovery removes only stages whose marker proves a dead owner; live, unknown, legacy and KEEP stages stay', async t => {
  const f = await fixture(t);
  const boundary = path.join(f.workspace, 'build/publication-inputs');
  const stage = async (name: string, marker?: object | string, extra: Record<string, string> = {}) => {
    await f.write(path.join(boundary, name, 'inputs/app/index.html'), 'leftover');
    if (marker) await f.write(path.join(boundary, name, STAGE_MARKER), typeof marker === 'string' ? marker : JSON.stringify({ version: 1, purpose: 'xr-build-job-stage', kind: 'publication', token: randomUUID(), started: new Date().toISOString(), ...marker }));
    for (const [file, text] of Object.entries(extra)) await f.write(path.join(boundary, name, file), text);
    return path.join(boundary, name);
  };
  const dead = await stage('p-dead01', { pid: 4343 }), live = await stage('p-live01', { pid: 4242 }), unsure = await stage('p-unsure', { pid: 4444 });
  const legacy = await stage('p-legacy'), foreign = await stage('p-forein', '{"purpose":"someone else"}'), kept = await stage('p-keep01', { pid: 4343 }, { [STAGE_KEEP]: '' });
  const other = await stage('p-kind01', { pid: 4343, kind: 'package' });
  const unrelated = path.join(boundary, 'notes'); await f.write(path.join(unrelated, 'readme.txt'), 'not a stage');
  f.panel.stagingCleanup.probe = pid => pid === 4242 ? 'live' : pid === 4444 ? 'uncertain' : 'dead';
  const outcomes = await f.panel.recoverJobStages(() => {});
  const by = Object.fromEntries(outcomes.map(outcome => [path.basename(outcome.path), `${outcome.result}:${outcome.reason}`]));
  assert.deepEqual(by, { 'p-dead01': 'removed:owned-tree-removed', 'p-forein': 'kept:unknown-stage-marker', 'p-keep01': 'kept:debug-keep', 'p-kind01': 'kept:unknown-stage-marker',
    'p-legacy': 'kept:unmarked-legacy-stage', 'p-live01': 'kept:owner-live', 'p-unsure': 'kept:owner-uncertain' });
  await assert.rejects(fs.access(dead));
  for (const dir of [live, unsure, legacy, foreign, kept, other, unrelated]) await fs.access(dir);
  const items = (await readCleanupLedger(f.ledger)).items;
  assert.deepEqual(items.filter(item => item.state === 'kept').map(item => path.basename(item.path)).sort(), ['p-forein', 'p-keep01', 'p-kind01', 'p-legacy', 'p-live01', 'p-unsure']);
  assert.ok(items.find(item => path.basename(item.path) === 'p-legacy')!.unique, 'age never authorizes removing an unproven legacy stage');
  // The owner ended: the next retry proves it dead and removes it; the legacy stage is still only reported.
  f.panel.stagingCleanup.probe = () => 'dead';
  const retried = await retryPendingCleanup(f.ledger, { [JOB_STAGING_OWNER]: jobStagingRetry({ probe: () => 'dead' }) }, { restrict: async () => {} });
  const states = Object.fromEntries(retried.records.map(record => [path.basename(record.path), record.state]));
  assert.equal(states['p-live01'], 'removed'); assert.equal(states['p-unsure'], 'removed'); assert.equal(states['p-legacy'], 'kept'); assert.equal(states['p-keep01'], 'kept');
  await assert.rejects(fs.access(live)); await fs.access(legacy); await fs.access(kept);
});

test('an explicit debug keep retains the job stage and records it as kept', async t => {
  const f = await fixture(t);
  let app = '';
  publisher(f, async input => { app = input.app; return {}; });
  f.panel.stagingCleanup.keep = true;
  const job = await f.finished(await f.panel.publish(await f.project()));
  assert.equal(job.state, 'done');
  await fs.access(app);
  const items = (await readCleanupLedger(f.ledger)).items;
  assert.deepEqual(items.map(item => [item.state, item.reason, item.unique]), [['kept', 'debug-keep', true]]);
});
