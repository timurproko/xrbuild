import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import fs from 'node:fs/promises';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { REPO } from '../src/env.ts';
import { prepareDevSnapshot } from '../src/dev-workspace.ts';
import { discoverProjectCatalog } from '../src/extension-catalog.ts';
import { prepareEmbeddedProject } from '../src/embedded-project-state.ts';
import { projectStateKey } from '../src/project-run-settings.ts';

async function fixture(t: TestContext) {
  const scratch = process.env.XRB_TEST_ROOT ?? path.join(REPO, '.artifacts');
  await fs.mkdir(scratch, { recursive: true });
  const base = await fs.mkdtemp(path.join(scratch, 'dev-embedded-'));
  t.after(() => fs.rm(base, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const installed = path.join(base, 'installed'), core = path.join(base, 'development'), source = path.join(installed, '.xrbuild');
  const sourceUserRoot = path.join(base, 'runtimes'), root = path.join(base, 'snapshot');
  const write = async (file: string, value: unknown) => {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, typeof value === 'string' ? value : JSON.stringify(value));
  };
  await fs.mkdir(sourceUserRoot); await fs.mkdir(source, { recursive: true });
  for (const checkout of [installed, core]) {
    await write(path.join(checkout, 'embedded/projects/core/shell/app.json'), { name: 'Shell', kind: 'app', display: 'desktop', inputs: [], entry: '.' });
    await write(path.join(checkout, 'embedded/projects/core/shell/index.html'), '<h1>Shell</h1>');
  }
  const raw = (await discoverProjectCatalog(installed, source)).projects[0].project;
  const normal = await prepareEmbeddedProject(installed, source, source, raw);
  const manifestFile = path.join(normal.dir, 'app.json');
  const personal = { ...normal.manifest, inputs: ['mouse', 'hand'], handPreset: 'default',
    plugins: { desktop: { monitor: 1 }, tracker: { quality: 4 } },
    componentSettings: { 'bundled:theme': { theme: 'glass' } },
    platformSettings: { 'host:': { inputs: ['mouse', 'hand'], display: 'desktop', monitor: 1 }, 'host:station': { inputs: ['hand'], display: 'screen' } } };
  await write(manifestFile, personal);
  const stateRoot = path.dirname(path.dirname(normal.workingRoot!)), work = path.dirname(normal.workingRoot!);
  await write(path.join(work, 'node_modules/cache.txt'), 'not durable settings');
  await write(path.join(work, 'store/cache.txt'), 'not durable settings');
  await write(path.join(normal.workingRoot!, 'projects/core/shell/node_modules/cache.txt'), 'not durable settings');
  await write(path.join(stateRoot, 'w-old123/unknown.txt'), 'not the selected generation');
  await write(path.join(source, '.xrb/embedded-locks/active.lock'), 'source lease stays here');
  // Another checkout's records must not be discovered by scanning arbitrary state directories.
  await write(path.join(source, '.xrb/embedded-projects/foreign/state.json'), { scope: { core: 'another checkout' } });
  return { core, source, sourceUserRoot, root, options: { core, source, sourceUserRoot, root }, normal, manifestFile, stateRoot, personal, write };
}

test('snapshot preserves current embedded project choices in a rebound independent generation, not all .xrb state', async t => {
  const f = await fixture(t), original = await fs.readFile(f.manifestFile, 'utf8');
  const state = await fs.readFile(path.join(f.stateRoot, 'state.json'), 'utf8');
  const baseline = await fs.readFile(path.join(path.dirname(f.normal.workingRoot!), 'source-baseline.json'), 'utf8');
  const snapshot = await prepareDevSnapshot(f.options);
  const p = (await discoverProjectCatalog(f.core, snapshot.workspace)).projects.find(p => p.key === 'bundled:shell')!.project;
  assert.equal(p.stateProblem, undefined);
  assert.equal(p.readOnly, false);
  assert.deepEqual(p.manifest, f.personal);
  assert.ok(p.workingRoot!.startsWith(snapshot.workspace));
  assert.equal(p.workingOutputKey, projectStateKey(f.core, p));
  const root = path.dirname(path.dirname(p.workingRoot!)), work = path.dirname(p.workingRoot!);
  for (const file of [path.join(work, 'node_modules'), path.join(work, 'store'), path.join(p.dir, 'node_modules'), path.join(root, 'w-old123'), path.join(snapshot.workspace, '.xrb/embedded-locks'), path.join(snapshot.workspace, '.xrb/embedded-projects/foreign')])
    await assert.rejects(fs.access(file), { code: 'ENOENT' });
  assert.equal(await fs.readFile(path.join(work, 'source-baseline.json'), 'utf8'), baseline, 'baseline digest is not rewritten');
  const marker = JSON.parse(await fs.readFile(path.join(work, '.xrb-working.json'), 'utf8'));
  assert.equal(marker.core, f.core); assert.equal(marker.workspace, snapshot.workspace); assert.equal(marker.cacheRoot, root);
  assert.equal((await fs.stat(path.join(p.dir, 'app.json'))).nlink, 1);
  await fs.writeFile(path.join(p.dir, 'app.json'), JSON.stringify({ ...p.manifest, inputs: [] }));
  assert.equal(await fs.readFile(f.manifestFile, 'utf8'), original);
  assert.equal(await fs.readFile(path.join(f.stateRoot, 'state.json'), 'utf8'), state);
  assert.equal(await fs.readFile(path.join(f.source, '.xrb/embedded-locks/active.lock'), 'utf8'), 'source lease stays here');
});

test('reuse never overwrites embedded development settings; explicit refresh adopts source with a backup', async t => {
  const f = await fixture(t), first = await prepareDevSnapshot(f.options);
  const p = (await discoverProjectCatalog(f.core, first.workspace)).projects[0].project;
  const local = JSON.stringify({ ...p.manifest, inputs: ['keyboard'] });
  await fs.writeFile(path.join(p.dir, 'app.json'), local);
  await f.write(f.manifestFile, { ...f.personal, inputs: ['hand'] });
  assert.equal((await prepareDevSnapshot(f.options)).reused, true);
  assert.equal(await fs.readFile(path.join(p.dir, 'app.json'), 'utf8'), local);
  const refreshed = await prepareDevSnapshot({ ...f.options, refresh: true });
  const after = (await discoverProjectCatalog(f.core, refreshed.workspace)).projects[0].project;
  assert.deepEqual(after.manifest?.inputs, ['hand']);
  assert.equal(await fs.readFile(path.join(refreshed.backup!, 'workspace', path.relative(first.workspace, path.join(p.dir, 'app.json'))), 'utf8'), local);
});

test('invalid scoped embedded state refuses refresh without replacing existing snapshot or source', async t => {
  const f = await fixture(t), first = await prepareDevSnapshot(f.options);
  const file = path.join(f.stateRoot, 'state.json'), saved = JSON.parse(await fs.readFile(file, 'utf8'));
  saved.scope.workspace = 'another workspace'; await f.write(file, saved);
  const invalid = await fs.readFile(file, 'utf8');
  await assert.rejects(prepareDevSnapshot({ ...f.options, refresh: true }), /Invalid embedded working state/);
  assert.equal(await fs.readFile(file, 'utf8'), invalid);
  assert.equal((await discoverProjectCatalog(f.core, first.workspace)).projects[0].project.stateProblem, undefined);
});

test('source paths in saved choices rebase only in the copy and old snapshots warn rather than overwrite', async t => {
  const f = await fixture(t);
  await f.write(f.manifestFile, { ...f.personal, plugins: { tracker: { data: path.join(f.source, 'config/data.json') } } });
  const original = await fs.readFile(f.manifestFile, 'utf8'), snapshot = await prepareDevSnapshot(f.options);
  const p = (await discoverProjectCatalog(f.core, snapshot.workspace)).projects[0].project;
  assert.equal(p.manifest?.plugins?.tracker.data, path.join(snapshot.workspace, 'config/data.json'));
  assert.equal(await fs.readFile(f.manifestFile, 'utf8'), original);
  const receiptFile = path.join(snapshot.root, 'snapshot.json'), receipt = JSON.parse(await fs.readFile(receiptFile, 'utf8'));
  delete receipt.embeddedProjects; await f.write(receiptFile, receipt);
  const lines: string[] = [], copies: number[] = [];
  await prepareDevSnapshot({ ...f.options, log: line => lines.push(line), progress: files => copies.push(files) });
  assert.ok(lines.some(line => /predates saved embedded project copying.*--refresh/.test(line)));
  assert.deepEqual(copies, [], 'old snapshot reuse still never imports over development edits');
});

test('a source manifest changed during selected-generation copying refuses atomic refresh', async t => {
  const f = await fixture(t), snapshot = await prepareDevSnapshot(f.options);
  const receipt = await fs.readFile(path.join(snapshot.root, 'snapshot.json'), 'utf8');
  let copying = false, changed = false;
  await assert.rejects(prepareDevSnapshot({ ...f.options, refresh: true,
    log: line => { if (line.includes('Copying saved embedded project')) copying = true; },
    progress: () => { if (copying && !changed) { changed = true; writeFileSync(f.manifestFile, JSON.stringify({ ...f.personal, inputs: ['keyboard'] })); } },
  }), /Saved embedded project changed while copying/);
  assert.equal(changed, true);
  assert.equal(await fs.readFile(path.join(snapshot.root, 'snapshot.json'), 'utf8'), receipt);
});

test('copied embedded choices still use the existing baseline-aware refresh when product sources change', async t => {
  const f = await fixture(t), snapshot = await prepareDevSnapshot(f.options);
  const before = (await discoverProjectCatalog(f.core, snapshot.workspace)).projects[0].project;
  await f.write(path.join(f.core, 'embedded/projects/core/shell/index.html'), '<h1>New product</h1>');
  const updated = await prepareEmbeddedProject(f.core, snapshot.workspace, snapshot.workspace, before);
  assert.deepEqual(updated.manifest, f.personal);
  assert.equal(await fs.readFile(path.join(updated.dir, 'index.html'), 'utf8'), '<h1>New product</h1>');
  assert.equal(await fs.readFile(path.join(f.normal.dir, 'index.html'), 'utf8'), '<h1>Shell</h1>');
});
