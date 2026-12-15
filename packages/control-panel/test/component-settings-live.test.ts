import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { connectComponentSettings } from '@app/runtime/core';

test('managed built/dev preview and native scopes expose only the active project and current committed values', async t => {
  const f = await componentSettingsFixture(t), panel = f.server.panel as any;
  let active = true;
  t.mock.getter(panel.runner, 'busy', () => active);
  t.mock.getter(panel.runner, 'projectId', () => 'launcher');
  const route = '/preview/launcher/';
  panel.previewProjection = { route, token: 'token', session: 'session', projectId: 'launcher' };
  const endpoint = '/api/component-settings?project=launcher&route=/preview/launcher/&token=token&session=session';
  assert.equal((await f.request('GET', '/api/component-settings?project=launcher')).status, 404);
  assert.equal((await f.request('GET', endpoint.replace('session=session', 'session=old'))).status, 404);
  assert.equal((await f.request('GET', endpoint.replace('project=launcher', 'project=plain'))).status, 404);
  assert.equal((await f.request('GET', endpoint)).json['bundled:ui-kit'].theme, 'accent');
  const saved = await f.save(await f.get(), 'default'); assert.equal(saved.status, 200);
  assert.equal((await f.request('GET', endpoint)).json['bundled:ui-kit'].theme, 'default');
  // Built and cross-port dev previews share this exact token/session/route authority.
  for (const origin of [f.server.url, 'http://127.0.0.1:5173/']) {
    const href = new URL(origin); href.searchParams.set('app-panel', f.server.url); href.searchParams.set('app-project', 'launcher');
    href.searchParams.set('app-preview-route', route); href.searchParams.set('app-preview-token', 'token'); href.searchParams.set('app-preview-session', 'session');
    const connection = await connectComponentSettings(saved.json.manifest, { href: href.href });
    assert.deepEqual(connection.props, { theme: 'default', accentColor: '#4a7dff' }); /* every UI Kit setting reaches the app, per app */ connection.dispose();
    const crossOrigin = await fetch(new URL(endpoint, f.server.url), { headers: { origin: new URL(origin).origin } });
    assert.equal(crossOrigin.status, 200);
    if (new URL(origin).origin !== new URL(f.server.url).origin) assert.equal(crossOrigin.headers.get('access-control-allow-origin'), new URL(origin).origin);
  }
  active = false; assert.equal((await f.request('GET', endpoint)).status, 404);
  active = true; panel.previewProjection = null; panel.nativeHandPolicy = 'off'; panel.liveHands = { envelope: { runId: 'native-run' }, close() {} };
  try {
    const native = '/api/component-settings?project=launcher&run=native-run';
    assert.equal((await f.request('GET', native)).status, 200);
    assert.equal((await f.request('GET', native.replace('native-run', 'retired'))).status, 404);
    assert.equal((await f.request('GET', endpoint)).status, 404);
    for (const origin of ['https://app.local/index.html', 'http://127.0.0.1:5173/']) {
      const href = new URL(origin); href.searchParams.set('app-panel', f.server.url); href.searchParams.set('app-project', 'launcher'); href.searchParams.set('app-hand-profile-run', 'native-run');
      const connection = await connectComponentSettings(saved.json.manifest, { href: href.href });
      assert.deepEqual(connection.props, { theme: 'default', accentColor: '#4a7dff' }); /* every UI Kit setting reaches the app, per app */ connection.dispose();
    }
    const cors = await fetch(new URL(native, f.server.url), { headers: { origin: 'https://app.local' } });
    assert.equal(cors.headers.get('access-control-allow-origin'), 'https://app.local');
  } finally { panel.liveHands = null; panel.nativeHandPolicy = null; }
});

test('settings changed while the app runs apply to that run only, are never saved and drop when it ends', async t => {
  const f = await componentSettingsFixture(t), panel = f.server.panel as any;
  let active = false, startedMs = 1000;
  t.mock.getter(panel.runner, 'busy', () => active);
  t.mock.getter(panel.runner, 'projectId', () => active ? 'launcher' : null);
  t.mock.method(panel.runner, 'state', () => ({ projectId: active ? 'launcher' : null, startedMs: active ? startedMs : null, phase: active ? 'running' : 'idle' }));
  panel.previewProjection = { route: '/preview/launcher/', token: 'token', session: 'session', projectId: 'launcher' };
  const endpoint = '/api/component-settings?project=launcher&route=/preview/launcher/&token=token&session=session';
  const runtime = (theme: string, extra: object = {}) => f.request('PUT', '/api/projects/launcher/runtime-settings', { run: startedMs, componentSettings: { 'bundled:ui-kit': { theme } }, ...extra });
  assert.equal((await runtime('default')).status, 409, 'idle edits save normally instead');
  active = true;
  assert.equal((await runtime('purple')).status, 400, 'values are validated like saved ones');
  assert.equal((await runtime('default', { display: 'desktop' })).status, 400, 'only live-capable kinds change at runtime');
  const applied = await runtime('default');
  assert.equal(applied.status, 200); assert.equal(applied.json.componentSettings['bundled:ui-kit'].theme, 'default');
  assert.equal((await f.request('GET', endpoint)).json['bundled:ui-kit'].theme, 'default', 'the running app receives it');
  assert.equal((await f.get()).manifest.componentSettings?.['bundled:ui-kit']?.theme ?? 'accent', 'accent', 'nothing is saved');
  startedMs = 2000;
  assert.equal((await f.request('GET', endpoint)).json['bundled:ui-kit'].theme, 'accent', 'a new run starts from saved values');
  assert.equal((await runtime('default', { run: 1000 })).status, 409, 'an edit made in the ended run is refused');
  await runtime('default'); active = false;
  assert.deepEqual((await f.request('GET', '/api/projects/launcher/runtime-settings')).json, {}, 'stopping drops the temporary values');
});
