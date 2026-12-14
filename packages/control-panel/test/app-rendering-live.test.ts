import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { watchAppRendering } from '@app/runtime';

const read = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');

// A running app reads its Render settings live from GET /api/app-rendering, in the same run scope as its cursor.
test('live Render settings: run-scoped, saved during the run, and the running app gets each change', async t => {
  const f = await componentSettingsFixture(t), panel = f.server.panel as any;
  let active = true;
  t.mock.getter(panel.runner, 'busy', () => active);
  t.mock.getter(panel.runner, 'projectId', () => 'launcher');
  panel.previewProjection = null; panel.nativeHandPolicy = 'off'; panel.liveHands = { envelope: { runId: 'native-run' }, close() {} };
  try {
    const native = '/api/app-rendering?project=launcher&run=native-run';
    assert.equal((await f.request('GET', '/api/app-rendering?project=launcher')).status, 404, 'a bare project id gets nothing');
    assert.equal((await f.request('GET', native.replace('native-run', 'retired'))).status, 404, 'another run gets nothing');
    assert.deepEqual((await f.request('GET', native)).json, { antialias: 'auto', renderScale: 1 }, 'unset: the runtime defaults');
    const cross = await fetch(new URL(native, f.server.url), { headers: { origin: 'https://app.local' } });
    assert.equal(cross.headers.get('access-control-allow-origin'), 'https://app.local', 'a built Desktop run may read it');
    const seen: unknown[] = [];
    const stop = watchAppRendering({ href: `https://app.local/index.html?app-panel=${encodeURIComponent(f.server.url)}&app-project=launcher&app-hand-profile-run=native-run`,
      initial: { antialias: 'auto', renderScale: 1 }, intervalMs: 50, apply: choice => seen.push(choice) });
    assert.ok(stop);
    try {
      const until = async (check: () => boolean) => { for (let i = 0; i < 60 && !check(); i++) await new Promise(r => setTimeout(r, 50)); };
      await new Promise(r => setTimeout(r, 150));
      assert.deepEqual(seen, [], 'what the run started with is not applied again');
      assert.equal((await f.request('PUT', '/api/projects/launcher/app-rendering', { antialias: 'fxaa', renderScale: 1.5 })).status, 200, 'saved during the run');
      await until(() => seen.length > 0);
      assert.deepEqual(seen.at(-1), { antialias: 'fxaa', renderScale: 1.5 }, 'the running app gets the change');
      assert.deepEqual((await f.get('launcher')).manifest.rendering, { antialias: 'fxaa', renderScale: 1.5 }, 'and it is saved per app');
      assert.equal((await f.request('PUT', '/api/projects/launcher/app-rendering', { antialias: 'auto', renderScale: 1 })).status, 200);
      assert.equal((await f.get('launcher')).manifest.rendering, undefined, 'the defaults are not stored');
      await until(() => (seen.at(-1) as any)?.antialias === 'auto');
      assert.equal((await f.request('PUT', '/api/projects/launcher/app-rendering', { antialias: 'ssaa', renderScale: 1 })).status, 400);
      assert.equal((await f.request('PUT', '/api/projects/launcher/app-rendering', { antialias: 'off', renderScale: 3 })).status, 400);
    } finally { stop!(); }
  } finally { panel.liveHands = null; panel.nativeHandPolicy = null; active = false; }
  assert.equal((await f.request('GET', '/api/app-rendering?project=launcher&run=native-run')).status, 404, 'the run is over');
});

test('the Render dropdowns stay editable during a run, and the runtime re-applies scale and passes live', () => {
  const app = read('../ui/app.js'), runtime = read('../../runtime/src/index.ts');
  assert.match(app, /const LIVE_SETTINGS = \/\^\(\?:componentSettings\\\.\|cursor\$\|cursorDot\$\|cursorScale\$\|rendering\\\.antialias\$\|rendering\\\.renderScale\$\)\//);
  assert.match(app, /await api\('PUT', `\$\{projectUrl\(p\.id\)\}\/app-rendering`, \{ antialias, renderScale \}\);/);
  assert.match(runtime, /this\.stopLiveRendering = watchAppRendering\(/);
  assert.match(runtime, /if \(next\.renderScale !== this\.view\.resolutionScale\) \{ this\.view\.resolutionScale = next\.renderScale; this\.view\.applyCanvasSize\(\); \}/);
  assert.match(runtime, /if \(next\.samples !== previous\.samples \|\| next\.filter !== previous\.filter\) this\.rebuildPasses\(\);/);
  // Built-in multisampling is fixed with the context: Auto chosen live on a context without it multisamples each eye.
  assert.match(runtime, /resolved\.antialias === 'auto' && !this\._stereo && !builtIn \? \{ \.\.\.resolved, samples: 4 \} : resolved/);
  assert.match(runtime, /if \(this\.disposed \|\| generation !== this\.passesGeneration\) \{ passes\?\.dispose\(\); return; \}/);
});
