import assert from 'node:assert/strict';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { createServer } from '../src/server.ts';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { debugRunValues, headsetCheckSource } from '@xr-build/pc-checks/headset-test-settings';
import { headsetPackageIdentity } from '@xr-build/pc-checks/headset-package';
import { packageJob } from '@xr-build/pc-checks/preparation';

test('real panel packages Debug Test and personal Headset Run values after a library install', { timeout: 600000, skip: process.platform !== 'win32' }, async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'headset-panel-package' });
  for (const file of ['package.json', 'pnpm-workspace.yaml', '.gitignore']) await fs.copyFile(path.join(REPO, 'templates/workspace', file), path.join(workspace, file));
  await fs.mkdir(path.join(workspace, 'projects'), { recursive: true });
  await fs.mkdir(path.join(workspace, 'plugins'), { recursive: true });
  const port = await freePort(), app = createServer({ repo: REPO, workspace, port, workspaceKind: 'user' });
  t.after(() => app.close());
  await app.panel.readPluginServices();
  app.server.listen(port, '127.0.0.1'); await once(app.server, 'listening');
  await app.panel.prepareManagedTools();
  await app.panel.plugins.prepareInitialServices(); await app.panel.plugins.loadInitialServices();
  const registry = app.panel.plugins.packagers;
  const found = registry.found.find(item => item.packager.name === 'headset');
  assert.ok(found, 'headset packager is available');
  const calls = [];
  found.packager = { ...found.packager, setupStatus: async () => ({ state: 'ready' }), prepareBuild: async () => {}, prepare: undefined,
    build: async input => { calls.push(input); throw new Error('test reached headset target'); } };
  const base = `http://127.0.0.1:${port}`;
  const api = async (_port, method, route, body) => {
    const response = await fetch(base + route, { method, headers: { origin: base, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    const data = await response.json();
    if (!response.ok) throw new Error(`${method} ${route} answered ${response.status}: ${data.error}`);
    return data;
  };
  const projects = await api(port, 'GET', '/api/projects');
  const kit = projects.projects.find(item => item.id === 'bundled:ui-kit'); assert.ok(kit);
  for (const [index, kind] of ['debug', 'personal'].entries()) {
    const folder = `pc-headset-package-regression-${kind}`;
    const copy = await api(port, 'POST', `/api/projects/${encodeURIComponent(kit.id)}/duplicate`, { folder, name: 'Embedded Check' });
    const id = encodeURIComponent(copy.id);
    let view = await api(port, 'GET', `/api/projects/${id}/portable-run`);
    if (view.platform !== 'headset') {
      await api(port, 'PUT', `/api/projects/${id}/active-run-slot`, { platform: 'headset', revision: view.slotRevision });
      view = await api(port, 'GET', `/api/projects/${id}/portable-run`);
    }
    const source = headsetCheckSource(workspace, copy.dir, folder);
    const values = kind === 'debug' ? debugRunValues(view.values, 'headset', false, source)
      : { ...view.values, general: { ...view.values.general, mode: 'mr' }, render: { ...view.values.render, renderScale: 1.5, antialias: 'on' } };
    await api(port, 'PUT', `/api/projects/${id}/portable-run`, { action: 'write', platform: 'headset', revision: view.workingRevision, values });
    const check = await api(port, 'GET', `/api/projects/${id}`);
    const headset = { ...check.manifest.plugins?.headset, ...headsetPackageIdentity }; delete headset.embed;
    await api(port, 'PUT', `/api/projects/${id}/manifest`, { manifest: { ...check.manifest, target: 'webxr', platform: 'headset', plugins: { ...check.manifest.plugins, headset } }, mtimeMs: check.manifestMtimeMs });
    if (kind === 'personal') {
      const install = path.join(workspace, 'config/plugins/platform-headset/toolchains/packaging-library-test');
      await fs.mkdir(install, { recursive: true }); await fs.writeFile(path.join(install, 'package.json'), '{}');
    }
    const { receipt } = await api(port, 'GET', `/api/projects/${id}/portable-run/build`);
    const lines = [], run = { port, id, log: { record: line => lines.push(line) } };
    const watch = (projectId, line) => { const listener = (job, text) => { if (job.kind === 'package' && job.projectId === projectId) line(text); }; app.panel.jobs.on('line', listener); return () => app.panel.jobs.off('line', listener); };
    await assert.rejects(packageJob(run, api, ms => new Promise(resolve => setTimeout(resolve, ms)), receipt, `${index + 1}.0.0`, watch), /test reached headset target/);
    assert.equal(calls.length, index + 1, `${kind} reaches the actual packager build boundary: ${lines.join(' | ')}`);
  }
});
