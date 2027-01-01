// An app's browser build counts as current by what goes into it, not by the saved time of app.json (XR2-693, part 1:
// "saving a setting no longer brings back Rebuild and an edited source no longer leaves an out-of-date build counted as current").
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { closeSync, openSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { Panel } from '../src/panel.ts';
import { EventHub } from '../src/http.ts';
import type { JobContext } from '../src/jobs.ts';
import { readProject, saveManifest, type Manifest } from '../src/projects.ts';
import { hashFile } from '../src/file-hash-cache.ts';
import { verifyBuildReceipt, writeBuildReceipt } from '../src/publication.ts';

type Internals = {
  rebuildStaleApps(ctx: JobContext): Promise<{ rebuilt: string[]; current: string[]; failed: { name: string; error: string }[] }>;
  appRebuildReasons(p: unknown): Promise<string[]>;
  workspaceApps(): Promise<Array<{ id: string; manifest: Manifest }>>;
  ensureInstalled(ctx: unknown, refresh?: boolean, unfrozen?: boolean): Promise<void>;
};
type BrowserBuildInternals = {
  buildInputsOf(p: unknown, m: Manifest): Promise<unknown>;
  executeBrowserBuild: (p: { dir: string }, m: unknown, job: JobContext, refresh?: boolean) => Promise<void>;
};
const browserBuildOf = (panel: Panel) => panel.rebuild.browserBuild as unknown as BrowserBuildInternals;
const writes = (text: string) => `import fs from 'node:fs'; fs.mkdirSync('dist', { recursive: true }); fs.writeFileSync('dist/index.html', '<html><head></head><body>${text}</body></html>');`;
const settle = () => new Promise(resolve => setTimeout(resolve, 25));

async function lab(t: import('node:test').TestContext, manifest: Record<string, unknown> = {}) {
  const root = await fs.realpath(await temporaryDirectory(t, { prefix: 'build-freshness' }));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const core = path.join(root, 'core'), workspace = path.join(root, 'workspace'), dir = path.join(workspace, 'projects/apps', 'demo');
  await fs.mkdir(core, { recursive: true });
  await fs.mkdir(path.join(dir, 'src'), { recursive: true });
  await fs.writeFile(path.join(dir, 'app.json'), JSON.stringify({ name: 'Demo', kind: 'app', entry: 'dist', scripts: { build: 'build' }, ...manifest }));
  await fs.writeFile(path.join(dir, 'package.json'), JSON.stringify({ name: 'demo', private: true, packageManager: 'pnpm@9.15.9', scripts: { build: 'node build.mjs' } }));
  await fs.writeFile(path.join(dir, 'build.mjs'), writes('demo'));
  await fs.writeFile(path.join(dir, 'src/main.js'), 'export const value = 1;');
  const panel = new Panel(core, workspace, new EventHub()), internals = panel as unknown as Internals;
  let builds = 0;
  browserBuildOf(panel).executeBrowserBuild = async (p) => { builds++; execFileSync(process.execPath, ['build.mjs'], { cwd: p.dir, stdio: 'pipe' }); };
  const lines: string[] = [];
  const ctx: JobContext = { line: text => lines.push(text), run: async () => { throw new Error('not used'); } };
  const reasons = async () => panel.rebuild.appRebuildReasons((await panel.rebuild.workspaceApps())[0]);
  const rebuild = () => panel.rebuild.rebuildStaleApps(ctx);
  const save = async (change: (m: Manifest) => Manifest) => {
    const project = (await readProject(dir, 'apps/demo', 'apps'))!;
    assert.deepEqual((await saveManifest(dir, change(project.manifest!), project.manifestMtimeMs)).errors, []);
  };
  return { root, dir, workspace, panel, internals, lines, ctx, reasons, rebuild, save, builds: () => builds };
}

test('a saved launch-only setting, a Platform tab switch and a same-bytes rewrite of app.json keep the build current', { timeout: 120000 }, async t => {
  const { dir, reasons, rebuild, save, builds } = await lab(t, { display: 'desktop' });
  assert.deepEqual((await rebuild()).rebuilt, ['Demo']);
  assert.deepEqual(await reasons(), []);

  await save(m => ({ ...m, display: 'looking-glass', inputs: ['mouse'], plugins: { desktop: { fullscreen: 'true' } }, platformSettings: { 'host:': { display: 'desktop' } } }));
  assert.deepEqual(await reasons(), [], 'the Run settings and the Platform tab are saved into app.json but never reach the bundler');

  await settle();
  await fs.writeFile(path.join(dir, 'app.json'), await fs.readFile(path.join(dir, 'app.json')));
  assert.deepEqual(await reasons(), [], 'a git checkout or stash rewrites the same bytes');
  assert.equal(builds(), 1);
});

test('an edited source, a changed bundled setting and a package change each make the build out of date and name what changed', { timeout: 120000 }, async t => {
  const { dir, workspace, reasons, rebuild, save } = await lab(t, { componentLibraries: { 'workspace:a': { props: {} } } });
  await fs.writeFile(path.join(dir, '.gitignore'), 'cache/\n*.tmp\n');
  assert.deepEqual((await rebuild()).rebuilt, ['Demo']);

  await fs.mkdir(path.join(dir, 'cache'), { recursive: true });
  await fs.writeFile(path.join(dir, 'cache/state.json'), '{}');
  await fs.writeFile(path.join(dir, 'notes.tmp'), 'scratch');
  await fs.mkdir(path.join(dir, 'node_modules/x'), { recursive: true });
  await fs.writeFile(path.join(dir, 'node_modules/x/index.js'), 'installed');
  assert.deepEqual(await reasons(), [], 'git-ignored state and node_modules are not inputs');

  await fs.writeFile(path.join(dir, 'src/main.js'), 'export const value = 2;');
  assert.deepEqual(await reasons(), ['build inputs changed (file changed: src/main.js)']);
  assert.deepEqual((await rebuild()).rebuilt, ['Demo']);
  assert.deepEqual(await reasons(), []);

  await save(m => ({ ...m, componentLibraries: { ...m.componentLibraries, 'workspace:b': { props: {} } } }));
  assert.deepEqual(await reasons(), ['build inputs changed (setting changed: componentLibraries)']);
  assert.deepEqual((await rebuild()).rebuilt, ['Demo']);

  await fs.writeFile(path.join(dir, 'package.json'), JSON.stringify({ name: 'demo', private: true, packageManager: 'pnpm@9.15.9', scripts: { build: 'node build.mjs' }, dependencies: { 'left-pad': '1.3.0' } }));
  assert.deepEqual(await reasons(), ['build inputs changed (file changed: package.json)']);
  assert.deepEqual((await rebuild()).rebuilt, ['Demo']);

  await fs.writeFile(path.join(workspace, 'pnpm-workspace.yaml'), 'packages:\n  - "*/*"\n');
  assert.deepEqual(await reasons(), ['build inputs changed (workspace package files changed)']);
});

test('a build receipt from before fingerprints is adopted once instead of rebuilding', { timeout: 120000 }, async t => {
  const { dir, workspace, panel, internals, reasons, builds } = await lab(t);
  const [project] = await internals.workspaceApps.call(panel);
  await fs.mkdir(path.join(dir, 'dist'), { recursive: true });
  await fs.writeFile(path.join(dir, 'dist/index.html'), '<html>built before the upgrade</html>');
  const mtimeMs = (await fs.stat(path.join(dir, 'app.json'))).mtimeMs;
  await writeBuildReceipt(workspace, project.id, mtimeMs - 5000, path.join(dir, 'dist'));
  const receiptPath = path.join(workspace, '.xrb/state/builds', `${project.id.replace(/[^a-zA-Z0-9_.-]/g, '_')}.json`);
  assert.equal(JSON.parse(await fs.readFile(receiptPath, 'utf8')).inputs, undefined);

  assert.deepEqual(await reasons(), [], 'entry and output match, so the old receipt stands even though app.json is newer');
  assert.ok(JSON.parse(await fs.readFile(receiptPath, 'utf8')).inputs.digest, 'the receipt now carries the fingerprint');
  await fs.writeFile(path.join(dir, 'src/main.js'), 'export const value = 3;');
  assert.match((await reasons())[0], /^build inputs changed \(file changed: src\/main\.js\)$/, 'and from then on it judges by inputs');

  await writeBuildReceipt(workspace, project.id, mtimeMs, path.join(dir, 'dist'));
  await fs.writeFile(path.join(dir, 'dist/index.html'), '<html>changed by hand</html>');
  await assert.rejects(verifyBuildReceipt(workspace, project.id, mtimeMs, path.join(dir, 'dist'), undefined, await browserBuildOf(panel).buildInputsOf(project, project.manifest) as never), /build output changed/, 'changed output is never adopted');
  assert.equal(builds(), 0);
});

test('Rebuild installs packages only when the package graph changed, a core copy was refreshed or a local dependency changed', { timeout: 120000 }, async t => {
  const { dir, panel, internals, ctx, rebuild } = await lab(t);
  await fs.mkdir(path.join(dir, 'vendor/lib'), { recursive: true });
  await fs.writeFile(path.join(dir, 'vendor/lib/index.js'), 'export default 1;');
  await fs.writeFile(path.join(dir, 'package.json'), JSON.stringify({ name: 'demo', private: true, packageManager: 'pnpm@9.15.9', scripts: { build: 'node build.mjs' }, dependencies: { lib: 'file:./vendor/lib' } }));
  const refresh: boolean[] = [];
  const unrelated = Object.getPrototypeOf(panel.rebuild.browserBuild).executeBrowserBuild as (this: unknown, ...args: unknown[]) => Promise<void>;
  browserBuildOf(panel).executeBrowserBuild = (p, m, job, force) => unrelated.call(panel.rebuild.browserBuild, p, m, job, force);
  internals.ensureInstalled = async (_ctx, force) => { refresh.push(!!force); };
  const run = ctx.run;
  ctx.run = async (_command, _args, options) => { execFileSync(process.execPath, ['build.mjs'], { cwd: options?.cwd ?? dir, stdio: 'pipe' }); return run as never; };

  await rebuild();
  assert.deepEqual(refresh, [true], 'the first install records the local dependencies');
  await fs.writeFile(path.join(dir, 'src/main.js'), 'export const value = 4;');
  await rebuild();
  assert.deepEqual(refresh, [true, false], 'an edited source needs no install');
  await fs.writeFile(path.join(dir, 'vendor/lib/index.js'), 'export default 2;');
  await rebuild();
  assert.deepEqual(refresh, [true, false, true], 'pnpm copies a file: dependency at install time, so a changed one needs it');
});

test('a file hash is reused while its path, size and time are unchanged', async t => {
  const root = await fs.realpath(await temporaryDirectory(t, { prefix: 'file-hash' }));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const file = path.join(root, 'a.txt'), old = new Date(Date.now() - 60_000);
  await fs.writeFile(file, 'aaaa'); await fs.utimes(file, old, old);
  const first = await hashFile(file);
  await fs.writeFile(file, 'bbbb'); await fs.utimes(file, old, old);
  assert.equal(await hashFile(file), first, 'same path, size and time: not read again');
  await fs.writeFile(file, 'bbbbb'); await fs.utimes(file, old, old);
  assert.notEqual(await hashFile(file), first, 'a changed size is read again');
});

/** Opens `file` until the process has no file handle left and frees `spare` of them; null where no limit is reachable. */
function holdFileHandles(file: string, spare: number): (() => void) | null {
  const held: number[] = [];
  try { while (held.length < 100_000) held.push(openSync(file, 'r')); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EMFILE') { held.forEach(closeSync); throw error; } }
  if (held.length >= 100_000) { held.forEach(closeSync); return null; }
  for (const fd of held.splice(0, spare)) closeSync(fd);
  return () => { for (const fd of held.splice(0)) closeSync(fd); };
}

// XR2-747: after an Update the panel showed "EMFILE: too many open files" and rebuilt again and again. A file the check
// could not open counted as a changed or missing build, so an unchanged app looked out of date while handles were short.
test('while the panel is short of file handles an unchanged app is not reported as needing Rebuild', { timeout: 120000 }, async t => {
  const { dir, panel, internals, rebuild } = await lab(t);
  // About as many sources as a real app (some 380 files), all saved a minute ago, so an idle panel knows their hashes.
  const files = Array.from({ length: 400 }, (_, i) => [path.join(dir, 'src', `part-${i}.js`), `export const part${i} = ${i};\n`] as const);
  for (const [file, text] of files) await fs.writeFile(file, text);
  const earlier = new Date(Date.now() - 60_000);
  for (const entry of await fs.readdir(dir, { recursive: true, withFileTypes: true })) if (entry.isFile()) await fs.utimes(path.join(entry.parentPath, entry.name), earlier, earlier);
  assert.deepEqual((await rebuild()).rebuilt, ['Demo']);
  const [app] = await internals.workspaceApps.call(panel);
  const reasons = () => internals.appRebuildReasons.call(panel, app);
  assert.deepEqual(await reasons(), []);
  const holding = async (spare: number, check: () => Promise<void>) => {
    const release = holdFileHandles(path.join(dir, 'app.json'), spare);
    if (!release) { t.skip('this system has no reachable file handle limit'); return; }
    try { await check(); } finally { release(); }
  };
  // An Update's checkout writes the same bytes again with a new time, so the next check reads every file once more.
  const rewrite = async () => { for (const [file, text] of files) await fs.writeFile(file, text); };

  await holding(0, () => assert.rejects(reasons(), { code: 'EMFILE' }, 'an idle panel that cannot open the build receipt does not answer that the app was never built'));
  await rewrite();
  await holding(64, async () => assert.deepEqual(await reasons(), [], 'with a few handles to spare the rewritten files are read a few at a time and match'));
  await rewrite();
  await holding(0, () => assert.rejects(browserBuildOf(panel).buildInputsOf(app, app.manifest), { code: 'EMFILE' }, 'a file that cannot be opened now is not counted as its content'));
  assert.deepEqual(await reasons(), [], 'with handles free again the same files count as current');
});
