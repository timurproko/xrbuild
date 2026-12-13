import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { pruneWorkspaceOutputs, retentionRoots, workspaceRetentionPlan, RETENTION_PRODUCERS, type RootFacts, type GenerationFacts } from '../src/workspace-output-retention.ts';
import { readCleanupLedger, pendingCleanupSummary } from '../src/cleanup-pending.ts';
import { outputFixture, afterReboot } from './workspace-output.fixture.ts';

const reasons = (report: Awaited<ReturnType<typeof pruneWorkspaceOutputs>>, root: string) =>
  Object.fromEntries(report.outcomes.filter(item => path.dirname(item.path) === root).map(item => [path.basename(item.path), `${item.result}:${item.reason}`]));

test('retention converges under repeated successful generations', async t => {
  const f = await outputFixture(t), project = f.projectRoot();
  const prune = async (ledger?: string) => pruneWorkspaceOutputs({ targets: await retentionRoots(f), ledger, ...afterReboot });
  let removed = 0;
  for (let i = 0; i < 100; i++) {
    // The lock file changes every 25 generations: its new store becomes the only referenced one.
    if (i % 25 === 0) { await f.write(path.join(f.core, 'embedded/pnpm-lock.yaml'), `lockfileVersion: '9.0'\n# revision ${i}\n`); await f.store(await f.storeKey()); }
    await f.embeddedRun('complete');
    await f.projectBuild('complete');
    const report = await prune();
    removed += report.outcomes.filter(item => item.result === 'removed').length;
    assert.equal(report.outcomes.filter(item => item.result === 'failed').length, 0, JSON.stringify(report.outcomes.filter(item => item.result === 'failed')));
  }
  assert.ok(removed >= 99 * 3 - 1, `older generations were removed (${removed})`);
  // Current w only; current r plus one verified rollback with the current w; one store for the current lock.
  assert.deepEqual((await f.list(f.embedded)).map(item => item.slice(0, 2)), ['st', 'w-']);
  assert.equal((await f.list(f.embedded, /^store-/))[0], `store-${await f.storeKey()}`);
  assert.equal((await f.list(project, /^r-/)).length, 2);
  assert.equal((await f.list(project, /^w-/)).length, 1);
  // A failure keeps the last successful w and the latest failed diagnostic; earlier diagnostics do not pile up.
  const lastGood = (await f.list(f.embedded, /^w-/))[0];
  await f.embeddedRun('failed'); await prune();
  const failed = await f.embeddedRun('failed');
  let report = await prune(f.ledger);
  assert.deepEqual(await f.list(f.embedded, /^w-/), [lastGood, failed.gen].sort());
  assert.equal(reasons(report, f.embedded)[failed.gen], 'kept:latest-failed-diagnostic');
  assert.equal(reasons(report, f.embedded)[lastGood], 'kept:last-successful-working');
  const projectFailure = await f.projectBuild('failed');
  report = await prune(f.ledger);
  assert.equal((await f.list(project, /^r-/)).length, 2, 'a failure never removes the last successful output or its rollback');
  assert.match(reasons(report, project)[projectFailure.working], /latest-failed-diagnostic/);
  // The next success clears the stale failure trees.
  const next = await f.embeddedRun('complete'), nextProject = await f.projectBuild('complete');
  report = await prune(f.ledger);
  assert.deepEqual(await f.list(f.embedded, /^w-/), [next.gen]);
  assert.ok(!(await f.list(project, /^w-/)).includes(projectFailure.working));
  assert.ok((await f.list(project, /^r-/)).includes(nextProject.generation!));
  assert.equal(report.ledgerError, null);
  // Removed items are tombstones; what is kept stays visible as required current storage, not as a leak.
  const summary = pendingCleanupSummary(await readCleanupLedger(f.ledger));
  assert.ok(summary.items.every(item => item.state === 'kept' && item.protectedCurrent), JSON.stringify(summary.items.filter(item => !item.protectedCurrent)));
  assert.deepEqual(summary.warnings, []);
});

test('workspace pins and unique user edits always win', async t => {
  const f = await outputFixture(t), project = f.projectRoot();
  const old = await f.embeddedRun('complete'), keep = await f.embeddedRun('complete'), git = await f.embeddedRun('complete');
  await f.write(path.join(keep.dir, 'workspace/KEEP'), 'preserve this evidence');
  await f.write(path.join(git.dir, 'workspace/.git/HEAD'), 'ref: refs/heads/main');
  const unknown = path.join(f.embedded, 'w-UNKNWN'); await f.write(path.join(unknown, 'user-data.txt'), 'not ours');
  // pnpm-style links: an internal (absolute, junction on Windows) link is unlinked by name after quarantine; a link out
  // of its generation protects it.
  const kind = process.platform === 'win32' ? 'junction' : 'dir';
  await f.write(path.join(old.dir, 'workspace/.pnpm/pkg/index.js'), 'module');
  await fs.symlink(path.join(old.dir, 'workspace/.pnpm/pkg'), path.join(old.dir, 'workspace/node_modules'), kind);
  const linked = await f.embeddedRun('complete'), outsideTarget = path.join(f.base, 'outside');
  await f.write(path.join(outsideTarget, 'keep.txt'), 'outside');
  await fs.symlink(outsideTarget, path.join(linked.dir, 'workspace/node_modules'), kind);
  await f.embeddedRun('complete');
  // Project output: an old output edited after its receipt, an output without a receipt and the current pair.
  const edited = await f.projectBuild('complete'); await f.projectBuild('complete'); await f.projectBuild('complete');
  await f.write(path.join(project, edited.generation!, 'out/index.html'), '<html>edited by hand</html>');
  await f.write(path.join(project, 'r-NORCPT/out/index.html'), '<html>no receipt</html>');
  // A second project root whose receipt is unknown: nothing in it is touched.
  const foreign = f.projectRoot('e'.repeat(24));
  await f.write(path.join(foreign, 'build.json'), '{"version":7}'); await f.write(path.join(foreign, 'w-AAAAAA/file.txt'), 'kept');
  // Embedded sources: a legacy (version 1) root with an older generation, and a changed prior source.
  const legacy = await f.sourceRoot({ 'a.txt': 'current' }, 'f'.repeat(24), 1);
  const legacyOld = await legacy.sourceGeneration({ 'a.txt': 'current' }, null); await legacy.setState([legacyOld]);
  const changed = await f.sourceRoot({ 'a.txt': 'current' });
  const prior = await changed.sourceGeneration({ 'a.txt': 'my local edit' }, { 'projects/core/demo/a.txt': createHash('sha256').update('installed').digest('hex') }); await changed.setState([prior]);
  // Things that are never retention roots: recordings, keys, final packages, publication state, vendor trees, ledger.
  const outside = ['build/project-state/demo/recording.bin', 'config/plugins/platform-headset/signing/app/android.keystore', 'builds/app.zip', '.xrb/publication/local/catalog.json', 'third_party/vendor/lib.bin', 'build/update/journal.json'];
  for (const file of outside) await f.write(path.join(f.workspace, file), 'user data');
  const report = await pruneWorkspaceOutputs({ targets: await retentionRoots(f), ledger: f.ledger, ...afterReboot });
  const embedded = reasons(report, f.embedded), output = reasons(report, project);
  assert.equal(embedded[path.basename(old.dir)], 'removed:retention-pruned');
  assert.equal(embedded[path.basename(keep.dir)], 'kept:keep-git-or-private-data');
  assert.equal(embedded[path.basename(git.dir)], 'kept:keep-git-or-private-data');
  assert.equal(embedded['w-UNKNWN'], 'kept:unknown-ownership');
  assert.equal(embedded[path.basename(linked.dir)], 'kept:link-outside-generation');
  assert.equal(await fs.readFile(path.join(outsideTarget, 'keep.txt'), 'utf8'), 'outside');
  assert.equal(output[edited.generation!], 'kept:output-changed-since-receipt');
  assert.equal(output['r-NORCPT'], 'kept:unknown-receipt');
  assert.equal(reasons(report, foreign)['w-AAAAAA'], 'kept:unknown-receipt');
  assert.equal(reasons(report, legacy.root)[legacyOld], 'kept:legacy-no-baseline');
  assert.equal(reasons(report, changed.root)[prior], 'kept:unique-user-source');
  for (const file of outside) assert.equal(await fs.readFile(path.join(f.workspace, file), 'utf8'), 'user data');
  assert.equal(await fs.readFile(path.join(unknown, 'user-data.txt'), 'utf8'), 'not ours');
  assert.equal(await fs.readFile(path.join(project, edited.generation!, 'out/index.html'), 'utf8'), '<html>edited by hand</html>');
  // Unique material is flagged unique in the ledger, so age can never authorize deleting it.
  const items = (await readCleanupLedger(f.ledger)).items;
  assert.ok(items.find(item => item.path.endsWith(prior))?.unique);
  assert.ok(items.find(item => item.path.endsWith('w-UNKNWN'))?.unique);
  // A KEEP marker above the roots (an .artifacts proof folder of the workspace) pins everything.
  await f.embeddedRun('complete'); await f.embeddedRun('complete');
  await f.write(path.join(f.workspace, '.artifacts/KEEP'), 'proof');
  const pinned = await pruneWorkspaceOutputs({ targets: await retentionRoots(f), ...afterReboot });
  assert.equal(pinned.outcomes.filter(item => item.result === 'removed').length, 0);
  const underWorkspace = pinned.outcomes.filter(item => item.path.startsWith(f.workspace));
  assert.ok(underWorkspace.length && underWorkspace.every(item => item.result === 'kept' && item.reason === 'keep-marker'));
});

test('legacy adoption needs full equivalence not size marker or age', async t => {
  const f = await outputFixture(t);
  const current = { 'a.txt': 'alpha', 'b.txt': 'bravo', 'c.txt': 'charl' };
  const root = await f.sourceRoot(current);
  const installed = Object.fromEntries(Object.entries({ 'a.txt': 'ALPHA', 'b.txt': 'BRAVO', 'c.txt': 'CHARL' }).map(([file, text]) => [`projects/core/demo/${file}`, createHash('sha256').update(text).digest('hex')]));
  // Three equal-sized files that differ from the current source and from the installed baseline: unique user edits.
  const sameSize = await root.sourceGeneration({ 'a.txt': 'alphX', 'b.txt': 'bravX', 'c.txt': 'charX' }, installed);
  // Unedited installed files (equal to their baseline): redundant, even though they differ from the current source.
  const olderRedundant = await root.sourceGeneration({ 'a.txt': 'ALPHA' }, installed);
  const newerRedundant = await root.sourceGeneration(current, installed);
  // A tampered marker claims nothing about content; a very old age does not either.
  const ancient = await root.sourceGeneration({ 'a.txt': 'alphY' }, installed);
  await fs.utimes(path.join(root.root, ancient), 1, 1);
  // An unmarked stage, and a marked generation the state does not list.
  await f.write(path.join(root.root, 'w-UNMARK/workspace/projects/core/demo/a.txt'), 'alpha');
  const unlisted = await root.sourceGeneration(current, installed);
  await root.setState([olderRedundant, sameSize, ancient, newerRedundant]);
  // A root whose state cannot be read, and one of another projects folder (wrong workspace) are refused.
  const broken = path.join(f.projects, '.xrb', 'embedded-projects', '1'.repeat(24));
  await f.write(path.join(broken, 'state.json'), '{not json'); await f.write(path.join(broken, 'w-BROKEN/file.txt'), 'kept');
  const wrong = await f.sourceRoot(current, '2'.repeat(24));
  const wrongState = JSON.parse(await fs.readFile(path.join(wrong.root, 'state.json'), 'utf8'));
  await f.write(path.join(wrong.root, 'state.json'), { ...wrongState, scope: { ...wrongState.scope, projects: path.join(f.base, 'elsewhere') } });
  const report = await pruneWorkspaceOutputs({ targets: await retentionRoots(f), ledger: f.ledger, ...afterReboot });
  const result = reasons(report, root.root);
  assert.equal(result[sameSize], 'kept:unique-user-source');
  assert.equal(result[ancient], 'kept:unique-user-source');
  assert.equal(result[newerRedundant], 'kept:verified-redundant-rollback');
  assert.equal(result[olderRedundant], 'removed:retention-pruned');
  assert.equal(result['w-UNMARK'], 'kept:unknown-ownership');
  assert.equal(result[unlisted], 'kept:unreferenced-source-generation');
  assert.equal(result[root.working], 'kept:current-source-generation');
  assert.equal(reasons(report, broken)['w-BROKEN'], 'failed:inspection-failed');
  assert.equal(reasons(report, wrong.root)[wrong.working], 'kept:unknown-receipt');
  // The removed generation leaves `previous`; everything else and every file of the unique ones is unchanged.
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(root.root, 'state.json'), 'utf8')).previous, [sameSize, ancient, newerRedundant]);
  assert.equal(await fs.readFile(path.join(root.root, sameSize, 'workspace/projects/core/demo/b.txt'), 'utf8'), 'bravX');
  // Precise retained reasons with sizes, not a claim that everything was reclaimed.
  const pending = pendingCleanupSummary(await readCleanupLedger(f.ledger)).items.filter(item => !item.protectedCurrent);
  assert.ok(pending.some(item => item.reason === 'unique-user-source' && item.unique && (item.bytes ?? 0) > 0));
  assert.ok(pending.some(item => item.reason === 'inspection-failed' && item.state === 'failed' && item.error));
});

test('the plan is pure and every inspected generation gets exactly one named decision', () => {
  const g = (name: string, extra: Partial<GenerationFacts>): GenerationFacts => ({ name, kind: 'output', status: 'complete', order: 0, bytes: 1, identity: '1:1', signature: 's', unowned: null, protection: null, probe: null, verified: true, storeKey: null, locked: false, source: null, ...extra });
  const facts = (generations: GenerationFacts[], extra: Partial<RootFacts> = {}): RootFacts => ({ target: { producer: 'project-output', root: '/w/build/projects/x', core: '/core', owner: '/w' }, refusal: null, receiptStatus: 'complete',
    current: new Map([['r-000004', 'current-output']]), storeKeys: [], previous: [], leases: new Map(), fenced: false, generations, receipts: {}, journal: [], ...extra });
  const outputs = [1, 2, 3, 4].map(order => g(`r-00000${order}`, { order }));
  const plan = (input: RootFacts) => Object.fromEntries(workspaceRetentionPlan(input).map(d => [d.name, `${d.action}:${d.reason}`]));
  assert.deepEqual(plan(facts(outputs)), { 'r-000004': 'keep:current-output', 'r-000003': 'keep:verified-rollback', 'r-000002': 'remove:superseded-output', 'r-000001': 'remove:superseded-output' });
  // A leased older output is kept in addition to N; the fence keeps older outputs until readers are proven gone.
  assert.equal(plan(facts(outputs, { leases: new Map([['r-000001', 'reader-lease']]) }))['r-000001'], 'keep:reader-lease');
  assert.equal(plan(facts(outputs, { fenced: true }))['r-000002'], 'keep:old-client-fence');
  // Probe failures fail; a refusal names itself for every generation; nothing becomes an empty success.
  assert.equal(plan(facts([...outputs, g('r-000009', { probe: 'EACCES: denied' })]))['r-000009'], 'fail:inspection-failed');
  assert.deepEqual(new Set(Object.values(plan(facts(outputs, { refusal: { reason: 'producer-lock-held' } })))), new Set(['keep:producer-lock-held']));
  assert.ok(RETENTION_PRODUCERS.every(producer => producer.receipts.length && producer.generations instanceof RegExp && producer.policy));
});
