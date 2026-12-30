import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { REPO } from '../src/env.ts';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { discoverProjectCatalog } from '../src/extension-catalog.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { barrier, runOperationFixture } from './run-operation.fixture.ts';

// Item 31: a run starts with the saved settings, a change while it runs is temporary (that run reads it live, nothing is
// saved), and when the run ends the saved settings are back. Render settings and the cursor follow the same rule.
test('Render and cursor changes during a run are temporary for that run: never saved, even arriving after Stop, and merged per field', async t => {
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
  const runner = server.panel.runner as any, startedMs = Date.now();
  runner.s = { ...runner.state(), projectId, phase: 'running', startedMs };
  assert.deepEqual(server.panel.appRendering(await project()), { antialias: 'msaa-4' });
  assert.deepEqual(await server.panel.appCursor(await project()), { cursor: 'arrow', cursorScale: 1.5 });
  const temporary = (body: object) => put('runtime-settings', body);

  // During the run: a change names its run and reaches that run only; each sends just its changed field.
  assert.equal((await temporary({ run: startedMs, rendering: { antialias: 'fxaa' } })).status, 200);
  assert.equal((await temporary({ run: startedMs, cursor: { cursor: 'ring' } })).status, 200);
  assert.deepEqual(server.panel.appRendering(await project()), { antialias: 'fxaa' }, 'the run reads the temporary Render settings');
  assert.deepEqual(await server.panel.appCursor(await project()), { cursor: 'ring', cursorScale: 1.5 }, 'and the temporary cursor, over the saved scale');
  assert.deepEqual(await file(), saved, 'nothing is saved while the app runs');

  // Review 15, 2: a page reloaded during the run learns the run's choices, and a later change keeps the others.
  const hydrated = await fetch(new URL(`/api/projects/${projectId}/runtime-settings`, server.url)).then(r => r.json());
  assert.deepEqual(hydrated.rendering, { antialias: 'fxaa' }, 'a reloaded page receives sparse choices, not resolved defaults');
  assert.equal((await temporary({ run: startedMs, rendering: { renderScale: 1.5 } })).status, 200);
  assert.deepEqual(server.panel.appRendering(await project()), { antialias: 'fxaa', renderScale: 1.5 }, 'Render scale does not undo FXAA');
  assert.equal((await temporary({ run: startedMs, rendering: { quality: 'high', ambientOcclusion: 'off', renderScale: 1 } })).status, 200);
  assert.deepEqual(server.panel.appRendering(await project()), { antialias: 'fxaa', quality: 'high', ambientOcclusion: 'off', renderScale: 1 });
  assert.equal((await temporary({ run: startedMs, rendering: { ambientOcclusion: null, renderScale: null } })).status, 200);
  assert.deepEqual(server.panel.appRendering(await project()), { antialias: 'fxaa', quality: 'high' });
  assert.equal((await temporary({ run: startedMs, rendering: { antialias: 'ssaa' } })).status, 400, 'validated like a save');
  assert.equal((await temporary({ run: startedMs, rendering: { ambientOcclusion: 'quarter' } })).status, 400);
  assert.equal((await temporary({ run: startedMs, display: 'desktop' })).status, 400, 'only live-capable kinds');

  // A new run of the same app starts from the saved settings again; an edit made in the old run is refused there.
  runner.s = { ...runner.state(), startedMs: startedMs + 1 };
  assert.deepEqual(server.panel.appRendering(await project()), { antialias: 'msaa-4' }, 'a new run starts with the saved settings');
  assert.equal((await temporary({ run: startedMs, rendering: { antialias: 'fxaa' } })).status, 409, 'an edit from the ended run does not reach the new one');
  assert.deepEqual(server.panel.appRendering(await project()), { antialias: 'msaa-4' });

  // Review 15, 1: Stop while an edit is still on the way. It arrives after the run ended: refused, and never saved.
  runner.s = { ...runner.state(), phase: 'idle', projectId: null, startedMs: null };
  assert.equal((await temporary({ run: startedMs + 1, rendering: { antialias: 'fxaa' } })).status, 409, 'an edit arriving after Stop is refused');
  assert.deepEqual(await file(), saved, 'and never becomes permanent');
  assert.deepEqual(server.panel.appRendering(await project()), { antialias: 'msaa-4' }, 'the saved settings are back');
  assert.deepEqual(await server.panel.appCursor(await project()), { cursor: 'arrow', cursorScale: 1.5 });

  // A save is a save: idle, it is written.
  assert.equal((await put('app-rendering', { antialias: 'fxaa', renderScale: null })).status, 200);
  assert.deepEqual((await file()).rendering, { antialias: 'fxaa' }, 'idle, a change is saved');
  assert.equal((await put('app-rendering', { quality: 'high', ambientOcclusion: 'off', renderScale: 1 })).status, 200);
  assert.deepEqual((await file()).rendering, { antialias: 'fxaa', quality: 'high', ambientOcclusion: 'off', renderScale: 1 });
  assert.equal((await put('app-rendering', { quality: 'cinema' })).status, 400);
  assert.equal((await put('app-rendering', { preset: null })).status, 200);
  assert.equal((await file()).rendering, undefined, 'reset removes the empty manifest object');
  assert.equal((await put('app-rendering', { preset: 'medium' })).status, 200);
  assert.equal((await file()).renderingPreset, 'medium');
  assert.equal((await file()).rendering, undefined, 'no copied per-field choices');
  assert.equal((await put('app-rendering', { antialias: 'auto' })).status, 200);
  assert.deepEqual((await file()).rendering, { antialias: 'auto' });
  assert.equal((await put('app-rendering', { antialias: 'msaa-2' })).status, 200);
  assert.equal((await file()).rendering, undefined, 'choosing the inherited AA removes the override');
  assert.equal((await put('app-rendering', { preset: 'high' })).status, 200);
  assert.deepEqual(server.panel.appRendering(await project()), { quality: 'high', ambientOcclusion: 'full', antialias: 'msaa-2', renderScale: 1, eyeWidth: 'full' });
  assert.equal((await put('app-rendering', { preset: null })).status, 200);
  assert.equal((await file()).renderingPreset, undefined);
  // A project may explicitly author Auto to override an app-side FXAA fallback. Unrelated patches must preserve it.
  await fs.writeFile(path.join(dir, 'app.json'), JSON.stringify({ ...saved, rendering: { antialias: 'auto', renderScale: 1.75 } }));
  assert.equal((await put('app-rendering', { quality: 'high' })).status, 200);
  assert.deepEqual((await file()).rendering, { antialias: 'auto', renderScale: 1.75, quality: 'high' });
  runner.s = { ...runner.state(), phase: 'running', projectId, startedMs: startedMs + 2 };
  assert.equal((await temporary({ run: startedMs + 2, rendering: { ambientOcclusion: 'off' } })).status, 200);
  assert.deepEqual(server.panel.appRendering(await project()), { antialias: 'auto', renderScale: 1.75, quality: 'high', ambientOcclusion: 'off' });
  runner.s = { ...runner.state(), phase: 'idle', projectId: null, startedMs: null };
});

test('a run starts from what was admitted; edits are its own until it ends, and no other app or later run sees them', async t => {
  const f = await runOperationFixture(t), project = async (id: string) => (await discoverProjectCatalog(f.core, f.workspace, f.panel.projects)).projects.find(({ project }: any) => project.id === id)!.project;
  const saved = { mouse: { cursor: 'ring', cursorScale: 1.5 }, render: { renderScale: .5, antialias: 'fxaa' } }; await f.client.choose('desk', saved); const before = await f.client.view('desk');
  const edit = (run: number, body: object, id = 'desk') => f.client.request('PUT', `/api/projects/${id}/runtime-settings`, { run, ...body }), read = async (id = 'desk') => [await f.panel.appCursor(await project(id)), f.panel.appRendering(await project(id))];
  assert.equal((await f.client.act('desk', 'run', { mode: 'built' })).status, 200); const first = f.panel.runner.state().startedMs, admitted = [{ cursor: 'ring', cursorScale: 1.5 }, { renderScale: .5, antialias: 'fxaa' }];
  assert.deepEqual(await read(), admitted);
  // Saved meanwhile for the next run: this one keeps what it has.
  await f.client.choose('desk', { mouse: { cursor: 'arrow' }, render: { renderScale: 2 } }); assert.deepEqual(await read(), admitted); await f.client.choose('desk', saved);
  assert.equal((await edit(first, { cursor: { cursorScale: 2 }, rendering: { renderScale: 1 } })).status, 200); assert.deepEqual(await read(), [{ cursor: 'ring', cursorScale: 2 }, { renderScale: 1, antialias: 'fxaa' }]);
  assert.equal((await edit(first, { cursor: { cursor: 'arrow' } }, 'page')).status, 409, 'another app, also one opened from this one, is not this run'); assert.deepEqual((await read('page'))[0].cursorScale, 1);
  assert.deepEqual((await f.client.view('desk')).values, before.values, 'nothing is saved');
  // The edit is read while the run ends and another starts: it belongs to neither.
  const held = barrier(), reached = barrier();
  const set = f.panel.setRunSettings.bind(f.panel); f.panel.setRunSettings = async (...args: unknown[]) => { reached.open(); await held.opened; return set(...args); };
  const late = edit(first, { cursor: { cursorScale: 2 } }); await reached.opened; f.idle(); assert.equal((await f.client.act('desk', 'run', { mode: 'built' })).status, 200); held.open(); assert.equal((await late).status, 409); f.panel.setRunSettings = set;
  assert.deepEqual(await read(), admitted, 'the next run starts with the saved settings'); assert.equal((await edit(first, { rendering: { renderScale: 1 } })).status, 409);
  // A run that never came up leaves nothing behind either.
  f.idle(); const start = f.panel.runner.start; f.panel.runner.start = async () => { throw new Error('fixture start'); }; assert.notEqual((await f.client.act('desk', 'run', { mode: 'built' })).status, 200); f.panel.runner.start = start;
  assert.deepEqual([f.panel.activeRun, f.panel.runtimeSettings('desk'), f.panel.runHands, f.panel.previewProjection], [null, null, null, null]);
});
