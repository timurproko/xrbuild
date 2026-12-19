import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { once } from 'node:events';
import { createServer } from '../src/server.ts';
import { createPanelFront } from '../src/panel-front.ts';
import { freePort } from '../src/host-runner.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

test('approved warm handoff holds requests across the serving-panel switch', async t => {
  const root = await temporaryDirectory(t, { prefix: 'panel-front' });
  const port = await freePort();
  const options = { repo: path.join(root, 'core'), workspace: path.join(root, 'workspace'), port };
  const old = createServer(options), next = createServer(options);
  const listen = async (server: typeof old) => {
    await new Promise<void>(resolve => server.server.listen(0, '127.0.0.1', resolve));
    const address = server.server.address();
    if (!address || typeof address === 'string') throw new Error('Missing loopback listener');
    return address.port;
  };
  const oldPort = await listen(old), nextPort = await listen(next);
  const front = createPanelFront(port);
  onTeardown(t, async () => { await front.close(); await Promise.all([old.close(), next.close()]); });
  await front.listen();
  front.select(oldPort);
  const url = `http://127.0.0.1:${port}/api/ping`;
  assert.equal((await fetch(url).then(r => r.json())).instanceId, old.panel.instanceId);
  front.select(null);
  const queued = once(front.events, 'queued');
  const pending = fetch(url).then(async r => ({ status: r.status, body: await r.json() }));
  await queued;
  front.select(nextPort);
  const result = await pending;
  assert.equal(result.status, 200);
  assert.equal(result.body.instanceId, next.panel.instanceId);
});
