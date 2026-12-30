import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { watchAppRendering } from '@app/runtime';
import { appSourceSync } from './app-source.ts';

const read = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');

// A running app reads its Render settings live from GET /api/app-rendering, in the same run scope as its cursor.
test('live Render settings: run-scoped, temporary during the run, and the running app gets each change', async t => {
  const f = await componentSettingsFixture(t), panel = f.server.panel as any;
  const idle = panel.runner.state();
  const report = (route: string, origin: string, body: unknown) => fetch(new URL(route, f.server.url), { method: 'POST', headers: { origin }, body: JSON.stringify(body) });
  panel.runner.s = { ...idle, projectId: 'launcher', phase: 'running', startedMs: Date.now() };
  panel.previewProjection = null; panel.nativeHandPolicy = 'off'; panel.liveHands = { envelope: { runId: 'native-run' }, close() {} };
  try {
    const native = '/api/app-rendering?project=launcher&run=native-run';
    assert.equal((await f.request('GET', '/api/app-rendering?project=launcher')).status, 404, 'a bare project id gets nothing');
    assert.equal((await f.request('GET', native.replace('native-run', 'retired'))).status, 404, 'another run gets nothing');
    assert.deepEqual((await f.request('GET', native)).json, {}, 'unset fields stay absent: the app\'s own defaults apply');
    const cross = await fetch(new URL(native, f.server.url), { headers: { origin: 'https://app.local' } });
    assert.equal(cross.headers.get('access-control-allow-origin'), 'https://app.local', 'a built Desktop run may read it');
    const baseline = { authored: {}, legacyScale: .75 };
    assert.equal((await report(native, 'https://outside.invalid', baseline)).status, 403);
    assert.equal((await report(native.replace('launcher', 'plain'), 'https://app.local', baseline)).status, 404);
    assert.equal((await report(native.replace('native-run', 'retired'), 'https://app.local', baseline)).status, 404);
    assert.equal((await report(native, 'https://app.local', { authored: { antialias: 'unknown' } })).status, 400);
    assert.equal((await report(native, 'https://app.local', baseline)).status, 204);
    assert.deepEqual((await f.request('GET', '/api/projects/launcher/runtime-settings')).json.renderingBaseline, baseline);
    assert.equal((await f.request('GET', '/api/projects/plain/runtime-settings')).json.renderingBaseline, undefined);
    const seen: unknown[] = [];
    const stop = watchAppRendering({ href: `https://app.local/index.html?app-panel=${encodeURIComponent(f.server.url)}&app-project=launcher&app-hand-profile-run=native-run`,
      initial: { antialias: 'auto', renderScale: 1 }, intervalMs: 50, apply: choice => seen.push(choice) });
    assert.ok(stop);
    try {
      const until = async (check: () => boolean) => { for (let i = 0; i < 60 && !check(); i++) await new Promise(r => setTimeout(r, 50)); };
      await new Promise(r => setTimeout(r, 150));
      assert.deepEqual(seen, [], 'what the run started with is not applied again');
      assert.equal((await f.request('PUT', '/api/projects/launcher/runtime-settings', { run: panel.runner.state().startedMs, rendering: { antialias: 'fxaa', renderScale: 1.5 } })).status, 200, 'applied during the run');
      await until(() => seen.length > 0);
      assert.deepEqual(seen.at(-1), { antialias: 'fxaa', renderScale: 1.5 }, 'the running app gets the change');
      assert.equal((await f.get('launcher')).manifest.rendering, undefined, 'item 31: temporary, nothing is saved while the app runs');
      assert.equal((await f.request('PUT', '/api/projects/launcher/runtime-settings', { run: panel.runner.state().startedMs, rendering: { antialias: null, renderScale: null } })).status, 200);
      assert.equal((await f.get('launcher')).manifest.rendering, undefined, 'still nothing saved');
      await until(() => (seen.at(-1) as any)?.antialias === 'auto');
      assert.deepEqual(seen.at(-1), { antialias: 'auto', renderScale: 1 }, 'reset returns to the app\'s own settings');
      assert.equal((await f.request('PUT', '/api/projects/launcher/runtime-settings', { run: panel.runner.state().startedMs, rendering: { antialias: 'ssaa', renderScale: 1 } })).status, 400);
      assert.equal((await f.request('PUT', '/api/projects/launcher/runtime-settings', { run: panel.runner.state().startedMs, rendering: { antialias: 'off', renderScale: 3 } })).status, 400);
    } finally { stop!(); }
    // An app with its own resolutionScale 0.75 and nothing saved in the panel: the first answer changes nothing; a
    // saved choice applies, and resetting it returns to 0.75, not 100%.
    const own: unknown[] = [];
    const stopOwn = watchAppRendering({ href: `https://app.local/index.html?app-panel=${encodeURIComponent(f.server.url)}&app-project=launcher&app-hand-profile-run=native-run`,
      initial: { antialias: 'auto', renderScale: 0.75 }, defaults: { antialias: 'auto', renderScale: 0.75 }, intervalMs: 50, apply: choice => own.push(choice) });
    try {
      const until = async (check: () => boolean) => { for (let i = 0; i < 60 && !check(); i++) await new Promise(r => setTimeout(r, 50)); };
      await new Promise(r => setTimeout(r, 200));
      assert.deepEqual(own, [], 'an untouched app keeps its own render scale');
      assert.equal((await f.request('PUT', '/api/projects/launcher/runtime-settings', { run: panel.runner.state().startedMs, rendering: { antialias: 'off', renderScale: 1.5 } })).status, 200);
      await until(() => own.length > 0);
      assert.deepEqual(own.at(-1), { antialias: 'off', renderScale: 1.5 });
      assert.equal((await f.request('PUT', '/api/projects/launcher/runtime-settings', { run: panel.runner.state().startedMs, rendering: { antialias: null, renderScale: null } })).status, 200);
      await until(() => own.length > 1);
      assert.deepEqual(own.at(-1), { antialias: 'auto', renderScale: 0.75 });
    } finally { stopOwn!(); }
    const startedMs = panel.runner.state().startedMs;
    const edit = (rendering: unknown) => f.request('PUT', '/api/projects/launcher/runtime-settings', { run: startedMs, rendering });
    assert.deepEqual((await edit({ preset: 'medium' })).json.rendering, { preset: 'medium' });
    assert.deepEqual((await edit({ renderScale: 1.5 })).json.rendering, { preset: 'medium', renderScale: 1.5 });
    assert.deepEqual((await edit({ renderScale: 1 })).json.rendering, { preset: 'medium' });
    assert.deepEqual((await edit({ preset: 'high' })).json.rendering, { preset: 'high' });
    assert.deepEqual((await f.request('GET', native)).json, { quality: 'high', ambientOcclusion: 'full', antialias: 'msaa-2', renderScale: 1, eyeWidth: 'full' });
    assert.deepEqual((await edit({ preset: null })).json.rendering, {});
    assert.equal((await f.get('launcher')).manifest.renderingPreset, undefined);
  } finally { panel.liveHands = null; panel.nativeHandPolicy = null; panel.runner.s = idle; }
  assert.equal((await f.request('GET', '/api/app-rendering?project=launcher&run=native-run')).status, 404, 'the run is over');
  assert.equal((await f.request('GET', '/api/projects/launcher/runtime-settings')).json.renderingBaseline, undefined);
});

test('the Render dropdowns stay editable during a run, and the runtime re-applies scale and passes live', () => {
  const app = appSourceSync(), runtime = read('../../runtime/src/index.ts');
  assert.match(app, /const LIVE_SETTINGS = .*antialias\|renderScale\|quality\|ambientOcclusion/);
  // During a run the edit goes to that run only; idle, it is saved in the app's Run settings (Render).
  assert.match(app, /if \(projectRunning\(p\)\) return applyRunOverride\(p, 'rendering', patch\);/);
  assert.match(app, /saveRunChoice\(p\.id, \(\) => shownSettings\(p\.id\)\.edit\(p\.id, \(\{ values \}\) => \{\s*if \(Object\.hasOwn\(patch, 'preset'\)\) return \{ \.\.\.values, render: \{ preset: patch\.preset \} \};(?:\s*\/\/.*)*\s*const render = patchSavedRender\(p\.served\?\.manifest \?\? p\.manifest, values\.render \?\? \{\}, patch\);/);
  assert.match(runtime, /this\.stopLiveRendering = watchAppRendering\(/);
  assert.match(runtime, /next\.renderScale !== this\.view\.resolutionScale \|\| share !== eyeWidthShare\(previous\.eyeWidth, this\.shownEye\)\) \{\s*this\.view\.resolutionScale = next\.renderScale; this\.view\.setWidthShare\(share\);(?:\s*\/\/.*)*\s*if \(!this\.presenting\) this\.view\.applyCanvasSize\(\);/);
  assert.match(runtime, /if \(next\.antialias !== previous\.antialias.*next\.ambientOcclusion !== previous\.ambientOcclusion\) this\.rebuildPasses\(\);/);
  // Off on a context made with the browser's multisampling draws each eye through an unsampled target.
  assert.match(runtime, /needsPasses\(this\._rendering, contextMultisamples\)/);
  assert.match(runtime, /createEyePasses\(this\.renderer, this\._rendering, this\.postProcess, contextMultisamples\)/);
  // The app's own settings are the defaults for fields the panel leaves unset.
  assert.match(runtime, /resolved\.renderScale = this\.legacyResolutionScale/);
  // Built-in multisampling is fixed with the context: Auto chosen live on a context without it multisamples each eye.
  assert.match(runtime, /resolved\.antialias === 'auto' && !this\._stereo && !builtIn \? \{ \.\.\.resolved, samples: 4 \} : resolved/);
  assert.match(runtime, /if \(this\.disposed \|\| generation !== this\.passesGeneration\) \{ passes\?\.dispose\(\); return; \}/);
});

// Intent: Upscale and Upscaler are live Render fields, and a run's baseline says who applies Upscale.
test('live Render settings carry Upscale and Upscaler, and the run baseline reports who applies Upscale', async t => {
  const f = await componentSettingsFixture(t), panel = f.server.panel as any;
  const idle = panel.runner.state();
  const report = (route: string, body: unknown) => fetch(new URL(route, f.server.url), { method: 'POST', headers: { origin: 'https://app.local' }, body: JSON.stringify(body) });
  panel.runner.s = { ...idle, projectId: 'launcher', phase: 'running', startedMs: Date.now() };
  panel.previewProjection = null; panel.nativeHandPolicy = 'off'; panel.liveHands = { envelope: { runId: 'native-run' }, close() {} };
  try {
    const native = '/api/app-rendering?project=launcher&run=native-run';
    const startedMs = panel.runner.state().startedMs;
    const edit = (rendering: unknown) => f.request('PUT', '/api/projects/launcher/runtime-settings', { run: startedMs, rendering });
    const upscale = { applied: 'app', types: ['linear'] };
    assert.equal((await report(native, { authored: {}, upscale: { applied: 'gpu', types: [] } })).status, 400, 'an unknown route is refused');
    assert.equal((await report(native, { authored: {}, upscale: { applied: 'app', types: ['temporal'] } })).status, 400, 'an unknown type is refused');
    assert.equal((await report(native, { authored: {}, upscale })).status, 204);
    assert.deepEqual((await f.request('GET', '/api/projects/launcher/runtime-settings')).json.renderingBaseline, { authored: {}, upscale });
    assert.equal((await edit({ upscale: '50', upscaler: 'fsr1' })).status, 200);
    // FSR1 is the inherited default, so choosing it stores nothing, like Auto or 100%; Linear is a choice and is kept.
    assert.deepEqual((await f.request('GET', native)).json, { upscale: '50' });
    assert.equal((await edit({ upscaler: 'linear' })).status, 200);
    assert.deepEqual((await f.request('GET', native)).json, { upscale: '50', upscaler: 'linear' });
    assert.equal((await f.get('launcher')).manifest.rendering, undefined, 'temporary: nothing is saved while the app runs');
    assert.equal((await edit({ upscale: '60' })).status, 400);
    assert.equal((await edit({ upscaler: 'temporal' })).status, 400);
    assert.equal((await edit({ upscale: null, upscaler: null })).status, 200);
    assert.deepEqual((await f.request('GET', native)).json, {}, 'Default returns to the app\'s own setting');
  } finally { panel.liveHands = null; panel.nativeHandPolicy = null; panel.runner.s = idle; }
});

// Intent: Eye width is a live Render field, and a run's baseline reports the page's eye width and the width its window shows.
test('live Render settings carry Eye width, and the run baseline reports page and shown eye width', async t => {
  const f = await componentSettingsFixture(t), panel = f.server.panel as any;
  const idle = panel.runner.state();
  const report = (route: string, body: unknown) => fetch(new URL(route, f.server.url), { method: 'POST', headers: { origin: 'https://app.local' }, body: JSON.stringify(body) });
  panel.runner.s = { ...idle, projectId: 'launcher', phase: 'running', startedMs: Date.now() };
  panel.previewProjection = null; panel.nativeHandPolicy = 'off'; panel.liveHands = { envelope: { runId: 'native-run' }, close() {} };
  try {
    const native = '/api/app-rendering?project=launcher&run=native-run';
    const startedMs = panel.runner.state().startedMs;
    const edit = (rendering: unknown) => f.request('PUT', '/api/projects/launcher/runtime-settings', { run: startedMs, rendering });
    const eyeWidth = { page: 3840, shown: 1920 };
    for (const bad of [{ page: 3840 }, { page: 3840, shown: 0 }, { page: 3840, shown: 1920, extra: 1 }, 'wide']) assert.equal((await report(native, { authored: {}, eyeWidth: bad })).status, 400, JSON.stringify(bad));
    assert.equal((await report(native, { authored: {}, eyeWidth })).status, 204);
    assert.deepEqual((await f.request('GET', '/api/projects/launcher/runtime-settings')).json.renderingBaseline, { authored: {}, eyeWidth });
    assert.equal((await edit({ eyeWidth: 'panel' })).status, 200);
    assert.deepEqual((await f.request('GET', native)).json, { eyeWidth: 'panel' });
    assert.equal((await f.get('launcher')).manifest.rendering, undefined, 'temporary: nothing is saved while the app runs');
    assert.equal((await edit({ eyeWidth: 'half' })).status, 400);
    assert.equal((await edit({ eyeWidth: null })).status, 200);
    assert.deepEqual((await f.request('GET', native)).json, {}, 'Default returns to the app\'s own setting');
  } finally { panel.liveHands = null; panel.nativeHandPolicy = null; panel.runner.s = idle; }
});
