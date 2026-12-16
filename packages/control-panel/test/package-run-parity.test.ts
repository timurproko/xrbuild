import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { REPO } from '../src/env.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { discoverProjectCatalog } from '../src/extension-catalog.ts';
import { portableHostConfig } from '../src/package-content.ts';
import { readProject } from '../src/projects.ts';
import { mutateRunPresets, readRunPresets } from '../src/run-presets-state.ts';
import { recordOf } from '../ui/run-model.js';
import { resolveRun } from '../ui/run-resolver.js';

type Recorded = { config: any; plugins: string[]; selection: any };

// Build and Export package what the RUN section shows: the same Run preset (or Custom values) gives the same display,
// inputs, fullscreen, monitor, 2D/3D, display fallback, the app's cursor and its scale and plugin set, through both entry points.
test('Build and Export package the same run configuration from the same Run preset or Custom values', async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'run-parity' });
  const dir = path.join(workspace, 'projects/unsorted/sample'); await fs.mkdir(path.join(dir, 'dist'), { recursive: true });
  await fs.writeFile(path.join(dir, 'dist/index.html'), '<title>sample</title>');
  const server = createServer({ repo: REPO, workspace, port: await freePort() });
  server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  onTeardown(t, () => server.close());
  const panel = server.panel as any;
  // No workspace dependencies to prepare here: each entry point goes straight to resolving what it packages.
  panel.preparationNeeded = async () => false;
  // Each entry point's resolved run configuration, as it hands it on to packaging.
  let recorded: Recorded | null = null;
  const shared = panel.packageRunInputs.bind(panel);
  panel.packageRunInputs = async (...args: unknown[]) => { const result = await shared(...args); recorded = structuredClone({ config: result.config, plugins: result.plugins, selection: result.selection }); return result; };
  const through = async (start: () => Promise<unknown>) => {
    recorded = null;
    // Each entry point goes on to need a built host, package tools or a lockfile, which this workspace does not have.
    await start().catch(error => { if (process.env.PARITY_DEBUG) console.log("entry point:", error.message); });
    for (let i = 0; i < 50 && !recorded; i++) await new Promise(r => setTimeout(r, 20));
    assert.ok(recorded, 'the entry point resolved its run configuration');
    // A job it started ends (it stops at the missing host) before the next entry point runs.
    for (let i = 0; i < 200 && panel.jobs.list().some((job: any) => job.state === 'running' || job.state === 'queued'); i++) await new Promise(r => setTimeout(r, 25));
    return recorded as Recorded;
  };
  const project = async () => (await discoverProjectCatalog(REPO, workspace, panel.projects)).projects.find(({ project }: any) => project.id === 'sample')!.project;
  const view = (r: Recorded) => ({ display: r.config.display, inputs: r.config.inputs, platform: r.config.platform || '', fullscreen: r.config.plugins.desktop?.fullscreen, monitor: r.config.plugins.desktop?.monitor,
    view: r.config.view, cameraProjection: r.config.cameraProjection, displayFallback: r.config.displayFallback, cursor: r.config.cursor, cursorScale: r.config.cursorScale, plugins: [...r.plugins].sort() });
  const cases = [
    { name: 'stereo-panel Run preset', app: { display: 'stereo-panel', inputs: ['mouse', 'keyboard'], cursor: 'ring-dot', cursorScale: 2.5 }, run: { display: 'stereo-panel', monitor: 0, inputs: ['mouse', 'keyboard'], fullscreen: true, flat: false },
      expected: { display: 'stereo-panel', cursor: 'ring-dot', cursorScale: 2.5, fullscreen: undefined, view: undefined, cameraProjection: undefined, displayFallback: 'desktop', plugins: ['stereo-panel'] } },
    { name: 'desktop Run preset, fullscreen and 2D', app: { display: 'desktop', inputs: ['mouse'], cursor: 'ring', plugins: { desktop: { monitor: 1 } } }, run: { display: 'desktop', monitor: 1, inputs: ['mouse'], fullscreen: true, flat: true },
      expected: { display: 'desktop', cursor: 'ring', cursorScale: undefined, fullscreen: true, monitor: 1, view: undefined, cameraProjection: 'orthographic', displayFallback: undefined, plugins: [] } },
    { name: 'Custom values: desktop, windowed, 3D', app: { display: 'desktop', inputs: ['mouse', 'keyboard'] }, run: { display: 'desktop', monitor: 0, inputs: ['mouse', 'keyboard'], fullscreen: false, flat: false },
      expected: { display: 'desktop', cursor: undefined, cursorScale: undefined, fullscreen: false, monitor: 0, view: undefined, cameraProjection: undefined, displayFallback: undefined, plugins: [] } },
    { name: 'stereo-panel 2D', app: { display: 'stereo-panel', inputs: ['mouse'] }, run: { display: 'stereo-panel', monitor: 0, inputs: ['mouse'], fullscreen: true, flat: true },
      expected: { display: 'stereo-panel', view: '2d', cameraProjection: 'orthographic', displayFallback: 'desktop', plugins: ['stereo-panel'] } },
  ];
  for (const c of cases) {
    await fs.writeFile(path.join(dir, 'app.json'), JSON.stringify({ name: 'sample', kind: 'app', entry: 'dist', target: 'host', ...c.app }));
    // The same Run preset for both, saved in the workspace as the RUN section saves it.
    const store = await fetch(`${server.url}api/run/presets`).then(r => r.json());
    const added = await fetch(`${server.url}api/run/presets`, { method: 'POST', headers: { origin: new URL(server.url).origin, 'content-type': 'application/json' },
      body: JSON.stringify({ name: c.name, values: c.run, revision: store.revision }) }).then(r => r.json());
    const body = c.name.startsWith('Custom') ? { run: c.run } : { runPreset: added.id, run: c.run };
    const built = await through(async () => panel.packageBuild(await project(), body));
    const exported = await through(async () => panel.sourceExport(await project(), body));
    assert.deepEqual(view(exported), view(built), `${c.name}: Export packages what Build packages`);
    for (const [key, value] of Object.entries(c.expected)) assert.deepEqual((view(built) as Record<string, unknown>)[key], value, `${c.name}: ${key}`);
    // The packaged host configuration keeps only the selected providers' sections: a 3D display carries no desktop
    // fullscreen or monitor (those are the desktop display's settings), and 3D is the default, written as no view.
    const packaged = (r: Recorded) => portableHostConfig({ plugins: r.plugins, selection: r.selection, config: r.config } as any);
    assert.deepEqual(packaged(exported), packaged(built), `${c.name}: the same packaged host configuration`);
    const host = packaged(built) as any;
    if (c.run.display === 'desktop') assert.deepEqual([host.plugins.desktop?.fullscreen, host.plugins.desktop?.monitor], [c.run.fullscreen, c.run.monitor], `${c.name}: desktop fullscreen and monitor are packaged`);
    else assert.equal(host.plugins.desktop, undefined, `${c.name}: no desktop settings for a 3D display`);
    // The app's own Cursor setting is packaged, so the built app starts with the cursor it runs with.
    assert.equal(host.cursor, (c.app as { cursor?: string }).cursor, `${c.name}: the app's cursor is packaged`);
    assert.equal(host.cursorScale, (c.app as { cursorScale?: number }).cursorScale, `${c.name}: the app's cursor scale is packaged`);
  }
});

test('Build queued behind a host rebuild still reads the selected Run values at start', async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'queued-run' });
  const dir = path.join(workspace, 'projects/unsorted/sample');
  await fs.mkdir(dir, { recursive: true });
  const manifest = { name: 'Sample', kind: 'app', inputs: ['mouse'] };
  const file = path.join(dir, 'app.json'), bytes = JSON.stringify(manifest);
  await fs.writeFile(file, bytes);
  const project = (await readProject(dir, 'sample', 'unsorted'))!;
  const server = createServer({ repo: REPO, workspace, port: await freePort() });
  onTeardown(t, () => server.close());
  const panel = server.panel as any;
  panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  // Exercise the real queue and package resolver without building an artifact.
  const captures: unknown[] = [];
  panel.preparePackageBuild = async (p: typeof project, body: object) => {
    const { config } = await panel.packageRunInputs(p.manifest, body);
    return { work: async () => { captures.push([config.plugins.desktop.monitor, config.plugins.desktop.fullscreen, config.cameraProjection]); } };
  };
  const registry = server.panel.runRegistry();
  const current = (fullscreen: boolean, monitor: number) => {
    const view = resolveRun({ operation: 'view', registry, manifest: { ...manifest, plugins: { desktop: { monitor } } }, preferences: { fullscreen, flat: fullscreen } })!;
    return recordOf(view.entry, view.snapshot.effective);
  };
  const initial = await readRunPresets(REPO, workspace, registry);
  const added = await mutateRunPresets(REPO, workspace, 'add', undefined, { name: 'Desktop work', values: current(false, 0), revision: initial.revision }, registry);
  await panel.remoteUpdates.pause();
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const rebuild = panel.jobs.start('host-rebuild', null, 'fixture rebuild', () => gate);
  let job: Awaited<ReturnType<typeof server.panel.packageBuild>> | undefined;
  try {
    assert.equal(rebuild.state, 'running');
    job = await server.panel.packageBuild(project, { runPreset: added.id, run: current(false, 0) });
    assert.equal(job.state, 'queued');
    assert.deepEqual(captures, []);
    await mutateRunPresets(REPO, workspace, 'overwrite', added.id, { values: current(true, 3), revision: added.revision }, registry);
  } finally {
    release();
    await panel.jobs.wait(rebuild);
    if (job) await panel.jobs.wait(job);
  }
  assert.equal(job?.state, 'done', job?.error);
  assert.deepEqual(captures, [[3, true, 'orthographic']]);
  assert.equal(await fs.readFile(file, 'utf8'), bytes, 'resolution did not persist the projected settings');
});
