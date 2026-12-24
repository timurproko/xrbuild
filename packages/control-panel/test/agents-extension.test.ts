// Intent: the Agents plugin ships embedded and on by default, and the extension host exposes its agents service to core
// (brief: "embedded/plugins/agents, on by default"; "a versioned agents contract for panel features and the app route").
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { PanelExtensions } from '../src/panel-extensions.ts';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { AGENTS_CONTRACT_VERSION } from '../src/agents-contract.ts';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';

const core = path.resolve(import.meta.dirname, '../../..');

test('the embedded Agents plugin loads in an empty workspace and offers the contract service with no provider', async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'agents-extension' });
  const service = new PanelExtensions(core, workspace);
  onTeardown(t, () => service.close());
  const status = await service.status();
  assert.deepEqual(status.problems, []);
  assert.ok(status.extensions.some(extension => extension.key === 'bundled:agents'), 'bundled:agents is an extension');
  const agents = service.agents();
  assert.equal(agents?.version, AGENTS_CONTRACT_VERSION);
  const availability = await agents!.availability();
  assert.equal(availability.available, false);
  assert.deepEqual(availability.providers, []);
});

test('without a loaded Agents plugin the service is absent', async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'agents-extension' });
  const service = new PanelExtensions(core, workspace);
  onTeardown(t, () => service.close());
  assert.equal(service.agents(), null);
});

test('through the panel server, a key the provider rejects is refused, not saved and not echoed', async t => {
  // Intent: "Add key: saved only once the provider accepts it" and "Keys never reach ... pages, logs".
  const seen: string[] = [];
  const provider = http.createServer((req, res) => { seen.push(`${req.method} ${req.url} ${req.headers.authorization}`); res.writeHead(401, { 'content-type': 'application/json' }); res.end('{"error":{"message":"Incorrect API key provided"}}'); });
  await new Promise<void>(r => provider.listen(0, '127.0.0.1', r));
  onTeardown(t, () => new Promise<void>(r => provider.close(() => r())));
  const baseUrl = `http://127.0.0.1:${(provider.address() as AddressInfo).port}/v1`;
  const workspace = await temporaryDirectory(t, { prefix: 'agents-server' }), port = await freePort();
  const server = createServer({ repo: core, workspace, port });
  server.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  await new Promise<void>(r => server.server.listen(port, '127.0.0.1', r));
  onTeardown(t, () => server.close());
  const origin = `http://127.0.0.1:${port}`;
  const descriptor = (await fetch(origin + '/api/panel-extensions').then(r => r.json())).extensions.find((e: any) => e.key === 'bundled:agents');
  const post = (action: string, body: object) => fetch(origin + descriptor.api + action, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const start = await fetch(origin + descriptor.api + 'state').then(r => r.json());
  assert.deepEqual(start.providers, []);
  assert.equal(start.storage.options[0].id, 'cloudflare');
  assert.equal((await post('provider/add', { id: 'custom', values: { baseUrl } })).status, 200);
  const secret = 'sk-test-DISTINCTIVE-7f3a91c2';
  const answer = await post('key/save', { id: 'custom', key: secret }).then(r => r.text());
  assert.ok(seen.length >= 1 && seen[0]!.endsWith(`Bearer ${secret}`), 'the provider was asked with the key');
  assert.equal(answer.includes(secret), false, 'the answer never echoes the key');
  const after = await fetch(origin + descriptor.api + 'state').then(r => r.text());
  assert.equal(after.includes(secret), false);
  assert.equal(JSON.parse(after).providers[0].key.state, 'none');
});
