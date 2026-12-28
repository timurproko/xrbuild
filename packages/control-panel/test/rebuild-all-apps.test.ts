import assert from 'node:assert/strict';
import { APP_RUNTIME_SOURCE } from '../src/app-runtime.ts';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import path from 'node:path';
import { test } from 'node:test';
import { Panel } from '../src/panel.ts';
import { EventHub } from '../src/http.ts';
import { freePort } from '../src/host-runner.ts';
import { createServer } from '../src/server.ts';
import type { JobContext } from '../src/jobs.ts';
import { rebuildPresentation } from '../ui/features/console/rebuild-dialog.js';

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

test('a change only in the core runtime makes a workspace app with a current build need Rebuild', async t => {
  const root = await fs.realpath(await temporaryDirectory(t, { prefix: 'rebuild-runtime-change' }));
  const core = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  const dir = await app(workspace, 'headset-sample', 'Headset sample', writes('sample'));
  const pkg = JSON.parse(await fs.readFile(path.join(dir, 'package.json'), 'utf8'));
  await fs.writeFile(path.join(dir, 'package.json'), JSON.stringify({ ...pkg, dependencies: { '@app/runtime': 'file:./runtime' } }));
  const runtime = path.join(core, APP_RUNTIME_SOURCE);
  await fs.mkdir(path.join(runtime, 'src'), { recursive:true });
  await fs.writeFile(path.join(runtime, 'package.json'), JSON.stringify({ name:'@app/runtime' }));
  const stereo = path.join(runtime, 'src/stereo.ts');
  await fs.writeFile(stereo, 'export const inward = false;\n');
  await fs.cp(runtime, path.join(dir, 'runtime'), { recursive:true });
  const panel = new Panel(core, workspace, new EventHub());
  t.after(() => panel.dispose());
  const step = (panel as unknown as { rebuildStaleApps(ctx: JobContext): Promise<AppsStep> }).rebuildStaleApps.bind(panel);
  const lines: string[] = [], ctx: JobContext = { line:text=>lines.push(text), run:async()=>{ throw new Error('not used'); } };
  (panel as unknown as { executeBrowserBuild(p: { dir:string }): Promise<void> }).executeBrowserBuild = async p => {
    const version = await fs.readFile(path.join(p.dir, 'runtime/src/stereo.ts'), 'utf8');
    await fs.mkdir(path.join(p.dir, 'dist'), { recursive:true });
    await fs.writeFile(path.join(p.dir, 'dist/index.html'), `<html><body>${version}</body></html>`);
  };
  assert.deepEqual((await step(ctx)).rebuilt, ['Headset sample'], lines.join('\n'));
  assert.deepEqual((await step(ctx)).current, ['Headset sample']);
  await fs.writeFile(stereo, 'export const inward = true;\n');
  lines.length = 0;
  assert.deepEqual((await step(ctx)).rebuilt, ['Headset sample'], lines.join('\n'));
  assert.match(lines.join('\n'), /Headset sample: rebuilding \(runtime\/ differs from this core\)/);
  assert.match(await fs.readFile(path.join(dir, 'dist/index.html'), 'utf8'), /inward = true/);
});

// Pressed through the panel's own routes; only the host steps and the apps step are stood in, so the order and the job's result
// are the route's own.
test('Rebuild and Rebuild all run the apps step after the host steps and return it; GET host lists the apps that need it', { timeout: 120000 }, async t => {
  const root = await fs.realpath(await temporaryDirectory(t, { prefix: 'rebuild-route' }));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const port = await freePort(), origin = `http://127.0.0.1:${port}`, server = createServer({ repo: path.join(root, 'core'), workspace: path.join(root, 'workspace'), port }), panel = server.panel as any;
  server.server.listen(port, '127.0.0.1'); await once(server.server, 'listening'); t.after(() => server.close());
  const order: string[] = [], apps: AppsStep = { rebuilt: ['Headset sample'], current: ['Static page'], failed: [] };
  panel.prepareFor = async () => { order.push('host steps'); return false; };
  panel.rebuildStaleApps = async () => { order.push('apps'); return apps; };
  panel.appsNeedingRebuild = async () => ['Headset sample'];
  for (const all of [false, true]) {
    order.length = 0;
    const reply = await fetch(`${origin}/api/host/rebuild`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify({ all }) });
    assert.equal(reply.status, 202, await reply.clone().text());
    const job = await panel.jobs.wait(panel.jobs.get((await reply.json()).id));
    assert.equal(job.state, 'done', job.error);
    assert.deepEqual([order, job.result.apps], [['host steps', 'apps'], apps], all ? 'Rebuild all' : 'Rebuild');
  }
  assert.deepEqual((await (await fetch(`${origin}/api/host`)).json()).appsNeedRebuild, ['Headset sample'], 'GET host waits for the apps that need Rebuild');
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
