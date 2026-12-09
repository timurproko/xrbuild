import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { REPO } from '../src/env.ts';
import { runProcess, type JobContext } from '../src/jobs.ts';
import { discoverProjectCatalog } from '../src/extension-catalog.ts';
import { UPGRADE_NOTE } from '../src/embedded-inputs.ts';
import { rebuildBundledProject, resolveProjectOutput } from '../src/project-build.ts';
import { embeddedSourcesChanged, prepareEmbeddedProject, refreshEmbeddedProject, workingCopyPreparedWithOneFingerprint } from '../src/embedded-project-state.ts';

async function inScope<T>(scope: 'units' | 'whole', work: () => Promise<T>): Promise<T> {
  const previous = process.env.XRB_REBUILD_SCOPE;
  process.env.XRB_REBUILD_SCOPE = scope;
  try { return await work(); } finally { if (previous === undefined) delete process.env.XRB_REBUILD_SCOPE; else process.env.XRB_REBUILD_SCOPE = previous; }
}

/** Apps `demo` (depends on the app library `ui`) and `other`, a plugin package `lib`, and a static app `still` with no package. */
async function fixture(t: TestContext) {
  const scratch = process.env.XRB_TEST_ROOT ?? path.join(REPO, '.artifacts');
  await fs.mkdir(scratch, { recursive: true });
  const root = await fs.mkdtemp(path.join(scratch, 'app-scope-')), core = path.join(root, 'core'), user = path.join(root, 'user'), projects = path.join(root, 'projects-home'), embedded = path.join(core, 'embedded');
  t.after(() => fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const write = async (relative: string, value: unknown) => { const file = path.join(root, relative); await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, typeof value === 'string' ? value : JSON.stringify(value)); };
  await write('core/embedded/package.json', { name: 'app-scope-fixture', private: true, packageManager: 'pnpm@9.15.9' });
  await write('core/embedded/pnpm-workspace.yaml', "packages:\n  - 'projects/*/*'\n  - 'plugins/*'\n");
  await write('core/embedded/README.md', '# Fixture\n');
  for (const [relative, name, dependencies] of [['plugins/lib', '@fixture/lib', {}], ['projects/core/ui', '@fixture/ui', {}], ['projects/core/demo', '@fixture/demo', { '@fixture/ui': 'workspace:*' }], ['projects/core/other', '@fixture/other', {}]] as const) {
    await write(`core/embedded/${relative}/package.json`, { name, version: '1.0.0', private: true, type: 'module', dependencies, scripts: { build: 'node build.mjs' } });
    await write(`core/embedded/${relative}/build.mjs`, `import fs from 'node:fs/promises';await fs.mkdir('dist',{recursive:true});await fs.writeFile('dist/index.html','<html><head></head><body>${name}</body></html>');`);
    await write(`core/embedded/${relative}/src/main.mjs`, `export const name = ${JSON.stringify(name)};\n`);
    if (relative.startsWith('projects/')) await write(`core/embedded/${relative}/xrb-project.json`, { name: path.basename(relative), kind: 'app', target: 'webxr', entry: 'dist', scripts: { build: 'build' } });
  }
  await write('core/embedded/projects/core/still/xrb-project.json', { name: 'still', kind: 'app', target: 'webxr', entry: 'dist' });
  await write('core/embedded/projects/core/still/dist/index.html', '<html><head></head><body>still</body></html>');
  await write('core/embedded/pnpm-lock.yaml', "lockfileVersion: '9.0'\nsettings:\n  autoInstallPeers: true\n  excludeLinksFromLockfile: false\nimporters:\n  .: {}\n  plugins/lib: {}\n  projects/core/ui: {}\n  projects/core/other: {}\n  projects/core/demo:\n    dependencies:\n      '@fixture/ui':\n        specifier: workspace:*\n        version: link:../ui\n");
  await fs.mkdir(user, { recursive: true }); await fs.mkdir(projects, { recursive: true });
  const lines: string[] = [], ctx: JobContext = { line(line) { lines.push(line); }, async run(command, args, options) {
    const code = await runProcess(command, args, line => lines.push(line), options); assert.equal(code, 0, lines.join('\n'));
  } };
  const project = async (key: string, home?: string) => (await discoverProjectCatalog(core, user, home)).projects.find(item => item.key === key)!.project;
  return { core, user, projects, embedded, ctx, lines, project, append: (relative: string) => fs.appendFile(path.join(embedded, relative), '\n// changed\n') };
}

test('units scope: an app build stays current when another app or a plugin changes and goes stale when its dependency changes', { timeout: 180000 }, async t => {
  const f = await fixture(t);
  await inScope('units', async () => {
    const demo = await f.project('bundled:demo');
    await rebuildBundledProject(f.core, f.user, demo, f.ctx);
    assert.equal((await resolveProjectOutput(f.core, f.user, demo)).problem, null);
    await f.append('projects/core/other/src/main.mjs');
    await f.append('plugins/lib/src/main.mjs');
    assert.equal((await resolveProjectOutput(f.core, f.user, demo)).problem, null, 'another app and a plugin leave the build current');
    await f.append('projects/core/ui/src/main.mjs');
    assert.match((await resolveProjectOutput(f.core, f.user, demo)).problem ?? '', /inputs changed/, 'a dependency makes the build stale');
    f.lines.length = 0;
    await rebuildBundledProject(f.core, f.user, demo, f.ctx);
    assert.ok(f.lines.indexOf('Build prerequisite @fixture/ui') >= 0 && f.lines.indexOf('Build prerequisite @fixture/ui') < f.lines.indexOf('Building bundled:demo in the user cache'), f.lines.join('\n'));
    assert.equal((await resolveProjectOutput(f.core, f.user, demo)).problem, null);
    await fs.appendFile(path.join(f.embedded, 'pnpm-lock.yaml'), '# changed\n');
    assert.match((await resolveProjectOutput(f.core, f.user, demo)).problem ?? '', /inputs changed/, 'a shared input makes the build stale');
  });
});

test('whole scope: any embedded change makes an app build stale, as before', { timeout: 180000 }, async t => {
  const f = await fixture(t);
  await inScope('whole', async () => {
    const demo = await f.project('bundled:demo');
    await rebuildBundledProject(f.core, f.user, demo, f.ctx);
    assert.equal((await resolveProjectOutput(f.core, f.user, demo)).problem, null);
    await f.append('plugins/lib/src/main.mjs');
    assert.match((await resolveProjectOutput(f.core, f.user, demo)).problem ?? '', /inputs changed/);
  });
});

test('an app build made with one fingerprint is rebuilt once after the upgrade, and the job log says so', { timeout: 180000 }, async t => {
  const f = await fixture(t), demo = await f.project('bundled:demo');
  await inScope('whole', () => rebuildBundledProject(f.core, f.user, demo, f.ctx));
  await inScope('units', async () => {
    assert.match((await resolveProjectOutput(f.core, f.user, demo)).problem ?? '', /inputs changed/);
    f.lines.length = 0;
    await rebuildBundledProject(f.core, f.user, demo, f.ctx);
    assert.ok(f.lines.includes(`The cached build of bundled:demo was ${UPGRADE_NOTE}`), f.lines.join('\n'));
    assert.equal((await resolveProjectOutput(f.core, f.user, demo)).problem, null);
  });
});

test('units scope: a working copy follows its own app, its dependencies and the shared inputs only', { timeout: 120000 }, async t => {
  const f = await fixture(t);
  await inScope('units', async () => {
    const changed = async (key: string) => embeddedSourcesChanged(f.core, f.user, f.projects, await f.project(key, f.projects));
    await prepareEmbeddedProject(f.core, f.user, f.projects, await f.project('bundled:demo', f.projects));
    await prepareEmbeddedProject(f.core, f.user, f.projects, await f.project('bundled:still', f.projects));
    assert.equal(await changed('bundled:demo'), false); assert.equal(await changed('bundled:still'), false);
    await f.append('projects/core/other/src/main.mjs');
    await f.append('plugins/lib/src/main.mjs');
    assert.equal(await changed('bundled:demo'), false, 'another app and a plugin leave the working copy current');
    assert.equal(await changed('bundled:still'), false, 'a static app follows the shared inputs only');
    await f.append('projects/core/ui/src/main.mjs');
    assert.equal(await changed('bundled:demo'), true, 'a dependency makes the working copy outdated');
    assert.equal(await changed('bundled:still'), false);
    await refreshEmbeddedProject(f.core, f.user, f.projects, await f.project('bundled:demo', f.projects));
    assert.equal(await changed('bundled:demo'), false);
    await f.append('README.md');
    assert.equal(await changed('bundled:demo'), true, 'a shared input makes every working copy outdated');
    assert.equal(await changed('bundled:still'), true);
  });
});

test('a working copy made with one fingerprint is updated once and says so; whole scope follows every input', { timeout: 120000 }, async t => {
  const f = await fixture(t);
  await inScope('whole', async () => {
    await prepareEmbeddedProject(f.core, f.user, f.projects, await f.project('bundled:demo', f.projects));
    await f.append('plugins/lib/src/main.mjs');
    assert.equal(await embeddedSourcesChanged(f.core, f.user, f.projects, await f.project('bundled:demo', f.projects)), true);
    await refreshEmbeddedProject(f.core, f.user, f.projects, await f.project('bundled:demo', f.projects));
    assert.equal(await workingCopyPreparedWithOneFingerprint(f.core, f.user, f.projects, await f.project('bundled:demo', f.projects)), false, 'no note in whole scope');
  });
  await inScope('units', async () => {
    const demo = await f.project('bundled:demo', f.projects);
    assert.equal(await workingCopyPreparedWithOneFingerprint(f.core, f.user, f.projects, demo), true);
    assert.equal(await embeddedSourcesChanged(f.core, f.user, f.projects, demo), true);
    await refreshEmbeddedProject(f.core, f.user, f.projects, demo);
    const after = await f.project('bundled:demo', f.projects);
    assert.equal(await workingCopyPreparedWithOneFingerprint(f.core, f.user, f.projects, after), false);
    assert.equal(await embeddedSourcesChanged(f.core, f.user, f.projects, after), false);
  });
});
