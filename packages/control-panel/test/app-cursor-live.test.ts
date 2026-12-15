import assert from 'node:assert/strict';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { watchAppCursor } from '@app/runtime';

// A running app reads its cursor live from GET /api/app-cursor, in the same run scope as its component settings. A built
// Desktop run's page is https://app.local and a dev-server run's page is on the dev server's port, so the panel must answer
// those origins' reads (CORS) exactly as it does for component settings; a page served by the panel itself is same-origin.
test('the live cursor route: run-scoped, readable from built (app.local) and dev-server pages, and a change during the run reaches the app without being saved', async t => {
  const f = await componentSettingsFixture(t), panel = f.server.panel as any;
  const idle = panel.runner.state();
  panel.runner.s = { ...idle, projectId: 'launcher', phase: 'running', startedMs: Date.now() };
  const route = '/preview/launcher/';
  panel.previewProjection = { route, token: 'token', session: 'session', projectId: 'launcher' };
  const preview = '/api/app-cursor?project=launcher&route=/preview/launcher/&token=token&session=session';
  assert.equal((await f.request('GET', '/api/app-cursor?project=launcher')).status, 404, 'a bare project id gets nothing');
  assert.deepEqual((await f.request('GET', preview)).json, { cursor: 'auto', cursorScale: 1 }, 'unset: the runtime defaults');
  for (const origin of ['http://127.0.0.1:5173']) {
    const cross = await fetch(new URL(preview, f.server.url), { headers: { origin } });
    assert.equal(cross.status, 200);
    assert.equal(cross.headers.get('access-control-allow-origin'), origin, 'a cross-port dev preview may read it');
  }
  // A native run (built: https://app.local; dev server: its own loopback port), scoped by its run id.
  panel.previewProjection = null; panel.nativeHandPolicy = 'off'; panel.liveHands = { envelope: { runId: 'native-run' }, close() {} };
  try {
    const native = '/api/app-cursor?project=launcher&run=native-run';
    assert.equal((await f.request('GET', native.replace('native-run', 'retired'))).status, 404, 'another run gets nothing');
    for (const origin of ['https://app.local', 'http://127.0.0.1:5173']) {
      const cross = await fetch(new URL(native, f.server.url), { headers: { origin } });
      assert.equal(cross.status, 200);
      assert.equal(cross.headers.get('access-control-allow-origin'), origin, `${origin} may read the live cursor`);
    }
    assert.equal((await fetch(new URL(native, f.server.url), { headers: { origin: 'https://example.com' } })).headers.get('access-control-allow-origin'), null, 'no other origin');
    // The app's poller sees each change made during the run (item 31: temporary, never saved).
    const seen: unknown[] = [];
    const stop = watchAppCursor({ href: `https://app.local/index.html?app-panel=${encodeURIComponent(f.server.url)}&app-project=launcher&app-hand-profile-run=native-run`, intervalMs: 50, apply: choice => seen.push(choice) })!;
    try {
      const until = async (check: () => boolean) => { for (let i = 0; i < 60 && !check(); i++) await new Promise(r => setTimeout(r, 50)); };
      await until(() => seen.length > 0);
      assert.deepEqual(seen.at(-1), { cursor: 'auto', cursorScale: 1 });
      assert.equal((await f.request('PUT', '/api/projects/launcher/runtime-settings', { run: panel.runner.state().startedMs, cursor: { cursor: 'arrow', cursorScale: 3 } })).status, 200, 'applied during the run');
      await until(() => (seen.at(-1) as any)?.cursor === 'arrow');
      assert.deepEqual(seen.at(-1), { cursor: 'arrow', cursorScale: 3 }, 'the running app gets the change');
      assert.equal((await f.get('launcher')).manifest.cursorScale, undefined, 'and nothing is saved');
      assert.equal((await f.request('PUT', '/api/projects/launcher/runtime-settings', { run: panel.runner.state().startedMs, cursor: { cursor: 'laser' } })).status, 400);
      assert.equal((await f.request('PUT', '/api/projects/launcher/runtime-settings', { run: panel.runner.state().startedMs, cursor: { cursor: 'ring', cursorScale: 9 } })).status, 400);
    } finally { stop(); }
  } finally { panel.liveHands = null; panel.nativeHandPolicy = null; panel.runner.s = idle; }
  assert.equal((await f.request('GET', '/api/app-cursor?project=launcher&run=native-run')).status, 404, 'the run is over');
});
