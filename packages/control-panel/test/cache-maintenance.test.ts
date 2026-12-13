import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { runEmbeddedWorkspace, embeddedStateRoot, EMBEDDED_LOCK } from '../src/embedded-workspace.ts';
import { setupEmbeddedServices } from '../src/service-artifacts.ts';
import { reviewWorkingCache, cleanWorkingCache, configureOutputRetention, runOutputRetention, scheduleOutputRetention, type OutputRetentionConfig } from '../src/cache-maintenance.ts';
import { cleanupLedgerFile, readCleanupLedger, retryPendingCleanup } from '../src/cleanup-pending.ts';
import { RETENTION_JOURNAL, WORKSPACE_OUTPUT_OWNER, walkGeneration, workspaceOutputRetry } from '../src/workspace-output-retention.ts';
import { canonicalFuturePath } from '../src/plugin-artifacts.ts';
import { afterReboot } from './workspace-output.fixture.ts';
import { lockPackageStore, packageStoreKey } from '../src/embedded-inputs.ts';
import { Panel } from '../src/panel.ts';
import { EventHub } from '../src/http.ts';
import { discoverProjectCatalog } from '../src/extension-catalog.ts';
import { rebuildBundledProject, requireProjectOutput, projectPreviewRoute } from '../src/project-build.ts';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { temporaryDirectory } from '@xr-build/test-runner/temp';

async function fixture(t: TestContext) {
  const root = await temporaryDirectory(t, { prefix: 'cache-maintenance' }), core = path.join(root, 'core'), workspace = path.join(root, 'user');
  const write = async (file: string, data: unknown) => { await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, typeof data === 'string' ? data : JSON.stringify(data)); };
  await write(path.join(core, 'embedded/package.json'), { name: 'cache-fixture', private: true, packageManager: 'pnpm@9.15.9' });
  await write(path.join(core, 'embedded/pnpm-workspace.yaml'), "packages:\n  - 'projects/*/*'\n");
  await write(path.join(core, 'embedded/pnpm-lock.yaml'), "lockfileVersion: '9.0'\nsettings:\n  autoInstallPeers: true\n  excludeLinksFromLockfile: false\nimporters:\n  .: {}\n");
  const ctx = { line() {}, async run() {} }, scope = { core, workspace };
  const first = await runEmbeddedWorkspace(core, workspace, 'setup', ctx);
  const protectedWork = await runEmbeddedWorkspace(core, workspace, 'setup', ctx);
  await write(path.join(path.dirname(protectedWork.workspace), 'KEEP'), 'preserve fixture evidence');
  const service = await setupEmbeddedServices(core, workspace, ctx);
  const current = await runEmbeddedWorkspace(core, workspace, 'setup', ctx);
  const unknown = path.join(first.root, 'w-AAAAAA'); await write(path.join(unknown, 'user-data.txt'), 'unowned');
  await write(path.join(workspace, 'config/projects/keep/run.json'), { private: 'preserve' });
  await write(path.join(first.root, 'r-retained/runtime.bin'), 'published runtime');
  return { root, core, workspace, scope, first, protectedWork, service, current, unknown, ctx, write };
}

test('explicit cache cleanup removes only reviewed owned obsolete work and preserves published/current/KEEP/unknown/config state', async t => {
  const f = await fixture(t), first = path.dirname(f.first.workspace);
  // Pnpm-style internal junctions are unlinked, never followed during quarantine/removal.
  await f.write(path.join(first, 'store/package.txt'), 'generated dependency');
  await fs.symlink(path.join(first, 'store'), path.join(first, 'workspace/node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
  const review = await reviewWorkingCache(f.scope);
  assert.equal(review.problem, null); assert.deepEqual(review.candidates.map(item => item.name), [path.basename(first)]);
  assert.ok(review.retained.some(item => /published service/.test(item.reason)));
  assert.ok(review.retained.some(item => /protected/.test(item.reason)));
  assert.ok(review.retained.some(item => /unknown/.test(item.reason)));
  const removed = await cleanWorkingCache(f.scope, { revision: review.revision, generations: review.candidates.map(item => item.name), confirm: true });
  assert.deepEqual(removed.removed, [path.basename(first)]); await assert.rejects(fs.access(first));
  assert.equal(await fs.readFile(path.join(f.unknown, 'user-data.txt'), 'utf8'), 'unowned');
  assert.equal(await fs.readFile(path.join(path.dirname(f.protectedWork.workspace), 'KEEP'), 'utf8'), 'preserve fixture evidence');
  assert.ok(await fs.stat(f.service.runtime)); assert.ok(await fs.stat(f.current.workspace));
  assert.equal(await fs.readFile(path.join(f.first.root, 'r-retained/runtime.bin'), 'utf8'), 'published runtime');
  assert.equal(await fs.readFile(path.join(f.workspace, 'config/projects/keep/run.json'), 'utf8'), '{"private":"preserve"}');
});

test('stale reviews, arbitrary paths, locks and changed/protected generations fail without deleting data', async t => {
  const f = await fixture(t), review = await reviewWorkingCache(f.scope), name = review.candidates[0].name;
  await f.write(path.join(f.first.root, name, 'changed.txt'), 'new data');
  await assert.rejects(cleanWorkingCache(f.scope, { revision: review.revision, generations: [name], confirm: true }), /stale/);
  const current = await reviewWorkingCache(f.scope);
  for (const generations of [['../outside'], ['r-retained'], [path.basename(path.dirname(f.current.workspace))], ['w-AAAAAA']])
    await assert.rejects(cleanWorkingCache(f.scope, { revision: current.revision, generations, confirm: true }));
  await assert.rejects(cleanWorkingCache(f.scope, { revision: current.revision, generations: [name], confirm: false }), /Confirm/);
  await f.write(path.join(embeddedStateRoot(f.core, f.workspace), EMBEDDED_LOCK), 'foreign');
  await assert.rejects(cleanWorkingCache(f.scope, { revision: current.revision, generations: [name], confirm: true }), /stale|unsafe/);
  assert.equal(await fs.readFile(path.join(f.first.root, EMBEDDED_LOCK), 'utf8'), 'foreign');
  assert.equal(await fs.readFile(path.join(f.first.root, name, 'changed.txt'), 'utf8'), 'new data');
});

test('external links and preservation markers stop reclamation, and the panel refuses active consumers', async t => {
  const f = await fixture(t), first = path.dirname(f.first.workspace), outside = path.join(f.root, 'outside');
  await f.write(path.join(outside, 'keep.txt'), 'outside');
  await fs.symlink(outside, path.join(first, 'outside'), process.platform === 'win32' ? 'junction' : 'dir');
  const review = await reviewWorkingCache(f.scope);
  assert.equal(review.candidates.length, 0); assert.ok(review.retained.some(item => /outside/.test(item.reason)));
  const panel = new Panel(f.core, f.workspace, new EventHub());
  let release!: () => void;
  const job = panel.jobs.start('web-build', null, 'active', () => new Promise<void>(resolve => { release = resolve; }));
  assert.throws(() => panel.cleanupWorkingCache(undefined, { revision: review.revision, generations: [], confirm: true }), /Stop apps/);
  release(); await panel.jobs.wait(job);
  await f.write(path.join(f.workspace, '.artifacts/KEEP'), 'preserve all user evidence');
  assert.match((await reviewWorkingCache(f.scope)).problem!, /KEEP/);
  assert.equal(await fs.readFile(path.join(outside, 'keep.txt'), 'utf8'), 'outside');
});

test('cache APIs retain explicit review and confirmation while pinned output stays readable without browser controls', async t => {
  const f = await fixture(t), embedded = path.join(f.core, 'embedded'), source = path.join(embedded, 'projects/core/demo');
  await f.write(path.join(source, 'xrb-project.json'), { name: 'Cache demo', kind: 'app', target: 'webxr', entry: 'dist', scripts: { build: 'build' } });
  await f.write(path.join(source, 'package.json'), { name: 'demo', private: true, scripts: { build: 'node build.mjs' } });
  await f.write(path.join(source, 'build.mjs'), '// synthetic fixture build');
  await f.write(path.join(source, 'dist/index.html'), '<html>packaged output</html>');
  await f.write(path.join(embedded, 'pnpm-lock.yaml'), `lockfileVersion: '9.0'
settings:
  autoInstallPeers: true
  excludeLinksFromLockfile: false
importers:
  .: {}
  projects/core/demo: {}
`);
  await fs.mkdir(path.join(f.workspace, 'projects'), { recursive: true });
  const p = (await discoverProjectCatalog(f.core, f.workspace)).projects.find(item => item.key === 'bundled:demo')!.project;
  const ctx = { line() {}, async run(_command: string, args: string[], options: any) { if (args.join(' ').includes(' run ')) { await fs.mkdir(path.join(options.cwd, 'dist')); await fs.writeFile(path.join(options.cwd, 'dist/index.html'), '<html><head></head><body>cached output</body></html>'); } } };
  await rebuildBundledProject(f.core, f.workspace, p, ctx); const pinned = await requireProjectOutput(f.core, f.workspace, p);
  await rebuildBundledProject(f.core, f.workspace, p, ctx);
  const review = await reviewWorkingCache({ ...f.scope, project: p }); assert.equal(review.candidates.length, 1);
  const old = path.join(path.dirname(pinned.entry), '..', review.candidates[0].name);
  const server = createServer({ repo: f.core, workspace: f.workspace, port: await freePort() });
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  try {
    const url = new URL('/api/projects/bundled%3Ademo/cache', server.url);
    const response = await fetch(url);
    assert.equal(response.status, 200);
    const current = await response.json() as typeof review;
    assert.equal(current.revision, review.revision);
    assert.deepEqual(current.candidates, review.candidates);
    const cleanup = async (confirm: boolean) => {
      const response = await fetch(url, { method: 'DELETE', headers: { origin: new URL(server.url).origin, 'content-type': 'application/json' }, body: JSON.stringify({ revision: current.revision, generations: [current.candidates[0].name], confirm }) });
      assert.equal(response.status, 202, await response.clone().text());
      const job = await response.json() as { id: string };
      return server.panel.jobs.wait(server.panel.jobs.get(job.id)!);
    };
    const refused = await cleanup(false);
    assert.equal(refused.state, 'failed'); assert.match(refused.error!, /Confirm/);
    assert.ok(await fs.stat(old));
    const removed = await cleanup(true);
    assert.equal(removed.state, 'done', removed.error ?? '');
    await assert.rejects(fs.access(old));
    assert.equal((await fetch(server.url + projectPreviewRoute(p, pinned).slice(1))).status, 200);
    assert.equal(await fs.readFile(path.join(f.workspace, 'config/projects/keep/run.json'), 'utf8'), '{"private":"preserve"}');
  } finally { await server.close(); }
});

test('cleanup keeps the package store of the current lock file and offers the stores of other lock files', async t => {
  const f = await fixture(t), root = embeddedStateRoot(f.core, f.workspace);
  const current = `store-${packageStoreKey(await fs.readFile(path.join(f.core, 'embedded/pnpm-lock.yaml')), 'pnpm@9.15.9')}`;
  await fs.access(path.join(root, current)); // made by the fixture's installs
  const obsolete = 'store-0123456789abcdef0123';
  await f.write(path.join(root, obsolete, 'v3/files/aa/package'), 'a package of an older lock file');
  const review = await reviewWorkingCache(f.scope);
  assert.equal(review.problem, null);
  assert.ok(review.candidates.some(item => item.name === obsolete && item.bytes > 0));
  assert.ok(!review.candidates.some(item => item.name === current));
  assert.ok(review.retained.some(item => item.name === current && /current lock file/.test(item.reason)));
  await assert.rejects(cleanWorkingCache(f.scope, { revision: review.revision, generations: [current], confirm: true }), /stale|unsafe/);
  await assert.rejects(cleanWorkingCache(f.scope, { revision: review.revision, generations: ['store-../x'], confirm: true }), /Confirm/);
  // A store an install holds is never offered, and one taken after the review is not removed.
  const release = await lockPackageStore(path.join(root, obsolete), { line() {} });
  const busy = await reviewWorkingCache(f.scope);
  assert.ok(!busy.candidates.some(item => item.name === obsolete));
  assert.ok(busy.retained.some(item => item.name === obsolete && item.reason === 'in use by an install'));
  await assert.rejects(cleanWorkingCache(f.scope, { revision: review.revision, generations: [obsolete], confirm: true }), /stale|changed after review|in use/);
  await fs.access(path.join(root, obsolete, 'v3/files/aa/package'));
  await release();
  const fresh = await reviewWorkingCache(f.scope);
  const removed = await cleanWorkingCache(f.scope, { revision: fresh.revision, generations: [obsolete], confirm: true });
  assert.deepEqual(removed.removed, [obsolete]);
  await assert.rejects(fs.access(path.join(root, obsolete)));
  await fs.access(path.join(root, current));
});

test('maintenance failure never fails the completed producer', async t => {
  const f = await fixture(t), root = embeddedStateRoot(f.core, f.workspace), home = path.join(f.root, 'home');
  t.after(() => configureOutputRetention(null));
  // 1. The ledger cannot be committed (a file where its folder belongs): the producer still completes, and the pass
  //    refuses every deletion with a named failure instead of deleting without durable state.
  await f.write(path.join(home, '.xrb'), 'not a folder');
  const base: OutputRetentionConfig = { ledger: cleanupLedgerFile(home), core: f.core, workspace: f.workspace, commitDelayMs: 0, idleDelayMs: 0, ...afterReboot };
  configureOutputRetention(base);
  const produced = await runEmbeddedWorkspace(f.core, f.workspace, 'setup', f.ctx);
  assert.equal(produced.status, 'complete');
  let report = (await scheduleOutputRetention({ kind: 'commit', core: f.core, workspace: f.workspace }))!;
  assert.match(report.ledgerError ?? '', /ledger/i);
  assert.ok(report.outcomes.some(item => item.result === 'failed' && item.reason === 'ledger-unavailable'));
  assert.equal(report.outcomes.filter(item => item.result === 'removed').length, 0);
  await fs.access(f.first.workspace);
  assert.equal(JSON.parse(await fs.readFile(path.join(root, 'operation.json'), 'utf8')).status, 'complete');
  await fs.rm(path.join(home, '.xrb'));

  // 2. Held file, permission and long path: each item ends removed, kept with a reason or failed with its error.
  const long = path.join(root, 'w-LONGPT'), deep = path.join(long, 'workspace', ...Array(10).fill('a-long-directory-name-for-path-limits'));
  await fs.mkdir(path.toNamespacedPath(deep), { recursive: true });
  await fs.writeFile(path.toNamespacedPath(path.join(deep, 'payload.bin')), 'long path payload');
  await fs.writeFile(path.join(long, '.xrb-working.json'), JSON.stringify({ version: 1, core: canonicalFuturePath(f.core), workspace: canonicalFuturePath(f.workspace), cacheRoot: canonicalFuturePath(root), source: canonicalFuturePath(path.join(f.core, 'embedded')), generation: 'w-LONGPT', inputs: 'a'.repeat(64), status: 'complete' }));
  const longBytes = (await walkGeneration(long)).bytes!;
  const held = path.basename(path.dirname(f.first.workspace)), denied = path.basename(path.dirname(f.current.workspace));
  const io: OutputRetentionConfig['io'] = {
    remove: async (boundary, name, options) => {
      const journal = JSON.parse(await fs.readFile(path.join(root, RETENTION_JOURNAL), 'utf8'));
      if (journal.entries.some((entry: { quarantine: string; generation: string }) => entry.quarantine === name && entry.generation === held))
        return { result: 'failed', reason: 'owned-removal-failed', removedBytes: 0, removedFiles: 0, errors: [{ path: name, code: 'EBUSY', error: 'resource busy or locked' }], inventory: { path: name, bytes: 1, files: 1, size: 'complete', fingerprint: null, entries: [], errors: [], absent: false } };
      const { removeOwnedTree } = await import('@xr-build/panel-bootstrap/owned-storage');
      return removeOwnedTree(boundary, name, options);
    },
    rename: async (from, to) => { if (path.basename(from) === denied) throw Object.assign(new Error('operation not permitted'), { code: 'EACCES' }); await fs.rename(from, to); },
  };
  const config = { ...base, io };
  configureOutputRetention(config);
  const started = Date.now(), pending = scheduleOutputRetention({ kind: 'startup-idle' });
  assert.ok(Date.now() - started < 50, 'scheduling the startup pass never waits for it');
  report = (await pending)!;
  const result = (name: string) => report.outcomes.find(item => path.basename(item.path) === name)!;
  assert.equal(result(held).result, 'failed'); assert.match(result(held).error!, /EBUSY/);
  assert.equal(result(denied).result, 'failed'); assert.equal(result(denied).reason, 'quarantine-failed'); assert.match(result(denied).error!, /EACCES/);
  await fs.access(path.dirname(f.current.workspace));
  assert.equal(result('w-LONGPT').result, 'removed');
  await assert.rejects(fs.access(path.toNamespacedPath(long)));
  // Truthful accounting: confirmed removed bytes only.
  assert.equal(report.removedBytes, longBytes);
  assert.equal(result(path.basename(path.dirname(f.protectedWork.workspace))).reason, 'keep-git-or-private-data');
  // The interrupted removal is journaled; both failures stay pending in the ledger.
  const journal = JSON.parse(await fs.readFile(path.join(root, RETENTION_JOURNAL), 'utf8'));
  assert.deepEqual(journal.entries.map((entry: { generation: string; phase: string }) => [entry.generation, entry.phase]), [[held, 'removing']]);
  let ledger = await readCleanupLedger(base.ledger);
  const state = (name: string) => ledger.items.find(item => item.owner === WORKSPACE_OUTPUT_OWNER && path.basename(item.path) === name && item.state !== 'removed')?.state ?? 'resolved';
  assert.equal(state(held), 'failed'); assert.equal(state(denied), 'failed');

  // 3. A probe that fails is a failure, never an empty success.
  report = await runOutputRetention({ ...base, io: { ...io, walk: async (dir, original) => path.basename(dir) === denied ? { identity: '', signature: null, bytes: null, links: [], protection: null, probe: 'EACCES: permission denied' } : walkGeneration(dir, original) } }, { kind: 'startup-idle' });
  assert.equal(result(denied).result, 'failed'); assert.equal(result(denied).reason, 'inspection-failed');
  assert.equal(result(held).result, 'failed', 'the held file still holds its journaled removal');

  // 4. The next retry, with the filesystem working again, finishes both from fresh facts and the journal.
  await retryPendingCleanup(base.ledger, { [WORKSPACE_OUTPUT_OWNER]: workspaceOutputRetry(afterReboot) });
  ledger = await readCleanupLedger(base.ledger);
  assert.equal(state(held), 'resolved'); assert.equal(state(denied), 'resolved');
  await assert.rejects(fs.access(path.dirname(f.first.workspace)));
  await assert.rejects(fs.access(path.join(root, RETENTION_JOURNAL)));
  assert.deepEqual((await fs.readdir(root)).filter(name => name.startsWith('q-')), []);
  // The producer's own state was never touched by any of it.
  assert.equal(JSON.parse(await fs.readFile(path.join(root, 'operation.json'), 'utf8')).working, path.basename(path.dirname(produced.workspace)));
  await fs.access(produced.workspace);
});

test('triggers coalescing into a queued pass widen it to every joined root', async t => {
  const f = await fixture(t), embedded = canonicalFuturePath(embeddedStateRoot(f.core, f.workspace));
  const project = path.join(f.workspace, 'build', 'projects', 'b'.repeat(24)); await fs.mkdir(project, { recursive: true });
  t.after(() => configureOutputRetention(null));
  let open!: () => void; const gate = new Promise<void>(resolve => { open = resolve; });
  let first = true;
  configureOutputRetention({ ledger: cleanupLedgerFile(path.join(f.root, 'home')), core: f.core, workspace: f.workspace, commitDelayMs: 0, idleDelayMs: 0, ...afterReboot,
    io: { walk: async (dir, original) => { if (first) { first = false; await gate; } return walkGeneration(dir, original); } } });
  const running = scheduleOutputRetention({ kind: 'lease-release', root: embedded });
  await new Promise(resolve => setTimeout(resolve, 20));
  const queued = scheduleOutputRetention({ kind: 'lease-release', root: project });
  const roots = (report: { roots: Array<{ target: { root: string } }> } | null) => report!.roots.map(item => path.basename(item.target.root)).sort();
  open();
  assert.deepEqual(roots(await running), [path.basename(embedded)]);
  assert.deepEqual(roots(await queued), ['b'.repeat(24)]);
  // Behind a running pass, a second lease root and then a commit join one queued pass: it covers every root.
  first = true;
  let reopen!: () => void; const gate2 = new Promise<void>(resolve => { reopen = resolve; });
  configureOutputRetention({ ledger: cleanupLedgerFile(path.join(f.root, 'home')), core: f.core, workspace: f.workspace, commitDelayMs: 0, idleDelayMs: 0, ...afterReboot,
    io: { walk: async (dir, original) => { if (first) { first = false; await gate2; } return walkGeneration(dir, original); } } });
  const busy = scheduleOutputRetention({ kind: 'lease-release', root: embedded });
  await new Promise(resolve => setTimeout(resolve, 20));
  const joined = scheduleOutputRetention({ kind: 'lease-release', root: project });
  const commit = scheduleOutputRetention({ kind: 'commit', core: f.core, workspace: f.workspace });
  assert.equal(joined, commit, 'the commit joins the queued pass');
  reopen(); await busy;
  assert.deepEqual(roots(await commit), [path.basename(embedded), 'b'.repeat(24)].sort());
});
