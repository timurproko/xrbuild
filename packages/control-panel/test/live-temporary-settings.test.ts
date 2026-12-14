import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { REPO } from '../src/env.ts';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { discoverProjectCatalog } from '../src/extension-catalog.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

// Item 31: a run starts with the saved settings, a change while it runs is temporary (that run reads it live, nothing is
// saved), and when the run ends the saved settings are back. Render settings and the cursor follow the same rule.
test('Render and cursor changes during a run are temporary: saved values at start, run-only while live, saved again after', async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'live-temp' });
  const dir = path.join(workspace, 'projects/unsorted/viewer'); await fs.mkdir(path.join(dir, 'dist'), { recursive: true });
  await fs.writeFile(path.join(dir, 'dist/index.html'), '<title>viewer</title>');
  const saved = { name: 'viewer', kind: 'app', entry: 'dist', target: 'host', display: 'desktop', inputs: ['mouse'], rendering: { antialias: 'msaa-4' }, cursor: 'arrow', cursorScale: 1.5 };
  await fs.writeFile(path.join(dir, 'app.json'), JSON.stringify(saved));
  const server = createServer({ repo: REPO, workspace, port: await freePort() });
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  onTeardown(t, () => server.close());
  const projectId = 'viewer';
  const panel = server.panel as any;
  const project = async () => (await discoverProjectCatalog(REPO, workspace, panel.projects)).projects.find(({ project }: any) => project.id === projectId)!.project;
  const put = (route: string, body: object) => fetch(new URL(`/api/projects/${encodeURIComponent(projectId)}/${route}`, server.url), { method: 'PUT', headers: { origin: new URL(server.url).origin, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const file = async () => JSON.parse(await fs.readFile(path.join(dir, 'app.json'), 'utf8'));

  // Start: the run reads what is saved.
  const runner = server.panel.runner as any;
  runner.s = { ...runner.state(), projectId, phase: 'running', startedMs: Date.now() };
  assert.deepEqual(server.panel.appRendering(await project()), { antialias: 'msaa-4' });
  assert.deepEqual(await server.panel.appCursor(await project()), { cursor: 'arrow', cursorScale: 1.5 });

  // During the run: the changes reach that run only.
  assert.equal((await put('app-rendering', { antialias: 'fxaa', renderScale: 1.5 })).status, 200);
  assert.equal((await put('app-cursor', { cursor: 'ring', cursorScale: 2 })).status, 200);
  assert.deepEqual(server.panel.appRendering(await project()), { antialias: 'fxaa', renderScale: 1.5 }, 'the run reads the temporary Render settings');
  assert.deepEqual(await server.panel.appCursor(await project()), { cursor: 'ring', cursorScale: 2 }, 'and the temporary cursor');
  assert.deepEqual(await file(), saved, 'nothing is saved while the app runs');

  // A new run of the same app starts from the saved settings again.
  runner.s = { ...runner.state(), startedMs: Date.now() + 1 };
  assert.deepEqual(server.panel.appRendering(await project()), { antialias: 'msaa-4' }, 'a new run starts with the saved settings');

  // Stop: the saved settings are back, and an idle change saves as before.
  runner.s = { ...runner.state(), phase: 'idle', projectId: null, startedMs: null };
  assert.deepEqual(server.panel.appRendering(await project()), { antialias: 'msaa-4' });
  assert.deepEqual(await server.panel.appCursor(await project()), { cursor: 'arrow', cursorScale: 1.5 });
  assert.equal((await put('app-rendering', { antialias: 'fxaa', renderScale: 1 })).status, 200);
  assert.deepEqual((await file()).rendering, { antialias: 'fxaa' }, 'idle, a change is saved');
});
