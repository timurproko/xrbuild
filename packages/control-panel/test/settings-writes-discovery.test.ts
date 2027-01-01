import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs/promises';
import path from 'node:path';
import { once } from 'node:events';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

// Intent: XR2-1088, after XR2-1072 did it for Hands: settings writes, run and preview controls, activity lines and photos change
// no plugin file and need no fresh plugin data, so they answer while a plugin scan is still running. A forced scan before them
// took 1 to 5 s on a real panel and refused them once it ran past its 10 s deadline. Writes that use plugin services or remove
// files keep waiting for the scan.
test('settings and run-control writes answer while a plugin scan is still running, and service-backed writes still wait for it', async t => {
  const root = await temporaryDirectory(t, { prefix: 'settings-writes-scan' }), core = path.join(root, 'core'), workspace = path.join(root, 'user');
  await fs.mkdir(core); await fs.mkdir(workspace, { recursive: true });
  const port = await freePort(), app = createServer({ repo: core, workspace, port }), panel = app.panel as any;
  app.server.listen(port, '127.0.0.1'); await once(app.server, 'listening');
  const scan = Promise.withResolvers<void>();
  panel.synchronizePluginServices = () => scan.promise;
  onTeardown(t, async () => { scan.resolve(); panel.runner.s.phase = 'idle'; await app.close(); });
  const origin = `http://127.0.0.1:${port}`, headers = { origin, 'content-type': 'application/json' };
  // Every request is sent at once against one deadline, so a route that waits for the scan costs the test one deadline, not one each.
  const waiting = async (routes: [string, string][], ms: number) => {
    const aborts = new AbortController(), deadline = new Promise<'waited'>(resolve => setTimeout(resolve, ms, 'waited'));
    const answers = await Promise.all(routes.map(([method, route]) => Promise.race([
      fetch(`${origin}/api/${route}`, { method, headers, body: JSON.stringify({}), signal: aborts.signal }).then(res => res.status, () => 'failed'),
      deadline,
    ])));
    aborts.abort();
    return routes.filter((_, i) => answers[i] === 'waited').map(([method, route]) => `${method} ${route}`);
  };
  const project = 'projects/none';
  const writes: [string, string][] = [['PATCH', 'layout/platform-slots'], ['PUT', 'layout'], ['PUT', 'portable-presets'], ['PUT', 'app-data-folder'],
    ['POST', 'background-rebuild'], ['POST', 'preview/projection'], ['POST', 'preview/close'], ['POST', 'run/pause'], ['POST', 'run/clear-log'],
    ['POST', 'run/stop-owned'], ['POST', 'run/frame-governor'], ['POST', 'run/cameras'], ['POST', 'run/view'], ['POST', 'run/stop-foreign'],
    ['POST', 'activity'], ['POST', 'activity/clear'], ['POST', 'screenshots/capture'], ['POST', 'screenshots/media-sync-note-ack'],
    ['PUT', `${project}/run-settings`], ['DELETE', `${project}/run-settings`], ['PUT', `${project}/runtime-settings`], ['PUT', `${project}/app-cursor`],
    ['PUT', `${project}/app-rendering`], ['PUT', `${project}/icon`], ['DELETE', `${project}/icon`], ['PUT', `${project}/portable-run`],
    ['PUT', `${project}/portable-run/overlay`], ['POST', `${project}/portable-run/reset`], ['PUT', `${project}/active-run-slot`]];
  assert.deepEqual(await waiting(writes, 5000), [], 'each of these writes answers with the scan still pending');
  const kept: [string, string][] = [['PUT', `${project}/manifest`], ['PUT', `${project}/ai`], ['DELETE', 'packages/desktop/none.zip']];
  assert.deepEqual(await waiting(kept, 1000), kept.map(([method, route]) => `${method} ${route}`), 'writes that use plugin services or remove files wait for the scan');
});
