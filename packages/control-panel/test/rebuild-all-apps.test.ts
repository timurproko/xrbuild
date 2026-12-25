import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import fs from 'node:fs/promises';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import path from 'node:path';
import { test } from 'node:test';
import { Panel } from '../src/panel.ts';
import { EventHub } from '../src/http.ts';
import type { JobContext } from '../src/jobs.ts';
import { rebuildNeeded, rebuildReason } from '../ui/features/console/status-bar.js';
import { rebuildPresentation } from '../ui/features/console/rebuild-dialog.js';

const source = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');
type AppsStep = { rebuilt: string[]; current: string[]; failed: { name: string; error: string }[] };

async function app(workspace: string, id: string, name: string, build: string | null) {
  const dir = path.join(workspace, 'projects/Unsorted', id);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'xrb-project.json'), JSON.stringify({ name, kind: 'app', entry: 'dist', ...(build ? { scripts: { build: 'build' } } : {}) }));
  await fs.writeFile(path.join(dir, 'package.json'), JSON.stringify({ name: id, private: true, packageManager: 'pnpm@9.15.9', ...(build ? { scripts: { build: 'node build.mjs' } } : {}) }));
  if (build) await fs.writeFile(path.join(dir, 'build.mjs'), build);
  else { await fs.mkdir(path.join(dir, 'dist'), { recursive: true }); await fs.writeFile(path.join(dir, 'dist/index.html'), '<html><body>static</body></html>'); }
  return dir;
}
const writes = (text: string) => `import fs from 'node:fs'; fs.mkdirSync('dist', { recursive: true }); fs.writeFileSync('dist/index.html', '<html><head></head><body>${text}</body></html>');`;

test('the apps step of Rebuild rebuilds every workspace app that needs it, skips current ones and keeps going past a failure', { timeout: 240000 }, async t => {
  const root = await fs.realpath(await temporaryDirectory(t, { prefix: 'rebuild-all-apps' }));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const core = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  await fs.mkdir(core, { recursive: true });
  const current = await app(workspace, 'current', 'Current', writes('current'));
  const stale = await app(workspace, 'stale', 'Stale', writes('stale'));
  await app(workspace, 'broken', 'Broken', "throw new Error('the app does not build');");
  await app(workspace, 'static', 'Static', null);
  const panel = new Panel(core, workspace, new EventHub());
  const step = (panel as unknown as { rebuildStaleApps(ctx: JobContext): Promise<AppsStep> }).rebuildStaleApps.bind(panel);
  const lines: string[] = [];
  const ctx: JobContext = { line: text => lines.push(text), run: async () => { throw new Error('not used'); } };
  // The real per-app Rebuild runs pnpm; this test runs only the app's build script.
  (panel as unknown as { executeBrowserBuild: (p: { dir: string }, m: unknown, job: JobContext) => Promise<void> }).executeBrowserBuild = async (p, _m, job) => {
    const { execFileSync } = await import('node:child_process');
    try { execFileSync(process.execPath, ['build.mjs'], { cwd: p.dir, stdio: 'pipe' }); }
    catch (error) { job.line(String((error as { stderr?: Buffer }).stderr ?? '')); throw new Error('build failed'); }
  };

  const first = await step(ctx);
  assert.deepEqual([first.rebuilt.sort(), first.current, first.failed.map(item => item.name)], [['Current', 'Stale'], ['Static'], ['Broken']], lines.join('\n'));
  assert.match(lines.join('\n'), /^Stale: rebuilding \(not built yet\)\.$/m);
  assert.match(lines.join('\n'), /^Static: no build script; skipped\.$/m);
  assert.match(lines.join('\n'), /^Broken: Rebuild failed: build failed$/m, 'a failure is logged under its app');
  assert.match(lines.at(-1)!, /^Apps: 2 rebuilt, 1 current, 1 failed; failed: Broken \(build failed\)\.$/, 'and summarised at the end');
  assert.match(await fs.readFile(path.join(current, 'dist/index.html'), 'utf8'), /current/);

  // The next Rebuild skips what is current and rebuilds an app whose output changed since its build.
  await fs.writeFile(path.join(stale, 'dist/index.html'), 'changed by hand');
  lines.length = 0;
  const second = await step(ctx);
  assert.deepEqual(second.rebuilt, ['Stale']);
  assert.match(lines.join('\n'), /^Current: current; skipped\.$/m);
  assert.match(lines.join('\n'), /^Stale: rebuilding \(its build output changed\)\.$/m);
  assert.match(await fs.readFile(path.join(stale, 'dist/index.html'), 'utf8'), /stale/);
});

test('Rebuild and Rebuild all run the apps step after the host steps and return it; the status bar shows apps that need it', () => {
  const panel = source('../src/panel.ts');
  assert.match(panel, /'rebuild all' : 'rebuild app-host', async ctx => \{[\s\S]*?const apps = await this\.rebuildStaleApps\(ctx\);[\s\S]*?return \{ \.\.\.await resolvedHostFreshness\(this\.repo, this\.workspace\), apps \};/);
  assert.match(panel, /appsNeedRebuild: await this\.appsNeedingRebuild\(\)/, 'GET host waits for the apps that need Rebuild');
  assert.ok(rebuildNeeded({ exists: true, appsNeedRebuild: ['Ascendis'] }));
  assert.equal(rebuildReason({ exists: true, appsNeedRebuild: ['Ascendis', 'Demo'] }), 'Apps out of date: Ascendis, Demo');
  assert.equal(rebuildNeeded({ exists: true, appsNeedRebuild: [] }), false);
});

test('the Rebuild dialog names apps that could not be rebuilt and counts the rebuilt ones', () => {
  const failed = rebuildPresentation({ kind: 'host-rebuild', state: 'done', lines: [], result: { apps: { rebuilt: ['A'], current: [], failed: [{ name: 'Broken', error: 'x' }] } } });
  assert.equal(failed.title, 'Rebuilt, apps need attention');
  assert.equal(failed.message, 'The host is ready; Broken could not be rebuilt. See the output below.');
  assert.equal(failed.succeeded, false, 'the dialog stays open');
  const done = rebuildPresentation({ kind: 'host-rebuild', state: 'done', lines: [], result: { apps: { rebuilt: ['A', 'B'], current: [], failed: [] } } });
  assert.equal(done.message, 'The host and workspace plugins are ready, and 2 apps were rebuilt.');
  assert.equal(done.succeeded, true);
});
