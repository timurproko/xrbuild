// Intent: the brief - the relay is set up from Settings > Agents with the Cloudflare sign-in, only after consent naming the
// price, waits while Key storage is This PC, keeps no token in the settings file, and every relay setting and device is
// reachable from the page. Cloudflare is a local stand-in; no account is touched.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createAgents } from '../src/service.mjs';
import { startLocalRelay } from '../relay/local.mjs';
import { standInDevice } from './relay-device.mjs';
import { fakeCredentials, json, serve, tempFolder } from './standin.mjs';

const GATEWAY_TOKEN = 'gateway-token-DISTINCT-77c1';

async function fakeCloudflare() {
  const seen = { order: [], upload: null, deleted: [], challenge: null };
  const server = await serve((request, _req, res) => {
    const url = new URL(request.path, 'http://x'), form = request.headers['content-type']?.includes('x-www-form') ? new URLSearchParams(request.raw) : null;
    if (url.pathname === '/.well-known/openid-configuration') return json(res, 200, { authorization_endpoint: `${server.origin}/oauth2/auth`, token_endpoint: `${server.origin}/oauth2/token` });
    if (url.pathname === '/oauth2/auth') { seen.scope = url.searchParams.get('scope'); return json(res, 204, {}); }
    if (url.pathname === '/oauth2/token') return json(res, 200, form.get('grant_type') === 'authorization_code' ? { access_token: 'access-token-1', refresh_token: 'refresh-1', expires_in: 3600 } : { access_token: 'access-token-2', expires_in: 3600 });
    const api = url.pathname.replace('/client/v4', '');
    seen.order.push(`${request.method} ${api}`);
    const ok = result => json(res, 200, { success: true, result });
    if (api === '/accounts') return ok([{ id: 'acc1', name: 'Studio account' }]);
    if (api.endsWith('/secrets_store/stores')) return ok(request.method === 'GET' ? [] : { id: 'store1' });
    if (api.endsWith('/ai-gateway/gateways')) return ok({ id: request.body.id });
    if (api === '/accounts/acc1/workers/subdomain') return ok({ subdomain: 'studio' });
    if (api === '/accounts/acc1/tokens/permission_groups') return ok([{ id: 'pg1', name: 'AI Gateway Run' }]);
    if (api === '/accounts/acc1/tokens' && request.method === 'POST') return ok({ id: 'tok1', value: GATEWAY_TOKEN });
    if (api.startsWith('/accounts/acc1/workers/scripts/') && request.method === 'PUT') { seen.upload = request.raw; return ok({}); }
    if (request.method === 'DELETE') { seen.deleted.push(api); return ok({}); }
    return ok({});
  });
  server.seen = seen;
  return server;
}

async function setup(t, { signedIn = true, link } = {}) {
  const workspace = await tempFolder(t, 'agents-relay');
  const cloudflare = await fakeCloudflare(), credentials = fakeCredentials();
  const endpoints = { issuer: cloudflare.origin, apiBase: `${cloudflare.origin}/client/v4`, gatewayBase: `${cloudflare.origin}/v1`, callbackPort: '0', clientId: 'client-xrb' };
  const service = await createAgents({ workspace, credentials, fetch, timeoutMs: 5000, endpoints, relayLink: link });
  t.after(async () => { await service.close(); await cloudflare.close(); await fs.rm(workspace, { recursive: true, force: true }); });
  const call = (action, body, method = 'POST') => service.request(action, method, body);
  await call('storage/select', { id: 'cloudflare' });
  if (signedIn) {
    const started = await call('storage/sign-in', {}), url = new URL(started.storage.signInUrl);
    await fetch(url);
    const redirect = new URL(url.searchParams.get('redirect_uri'));
    redirect.searchParams.set('code', 'code-1'); redirect.searchParams.set('state', url.searchParams.get('state'));
    await fetch(redirect);
    for (let i = 0; i < 100; i++) { if ((await call('state', undefined, 'GET')).storage.state === 'ready') break; await new Promise(r => setTimeout(r, 20)); }
  }
  return { service, call, cloudflare, credentials, workspace };
}

test('setup needs consent, then deploys the worker with the gateway token only as a secret binding', async t => {
  const { call, cloudflare, credentials, workspace } = await setup(t);
  const before = await call('state', undefined, 'GET');
  assert.equal(before.relay.state, 'not-set-up');
  assert.match(before.relay.price, /\$5 a month/);
  await assert.rejects(() => call('relay/setup', {}), /Confirm the price/);
  assert.equal(cloudflare.seen.upload, null);

  const done = await call('relay/setup', { consent: true });
  assert.equal(done.relay.address, 'https://app-relay.studio.workers.dev');
  const upload = cloudflare.seen.upload;
  assert.match(upload, /"type":"secret_text","name":"GATEWAY_TOKEN","text":"gateway-token-DISTINCT-77c1"/);
  assert.match(upload, /"new_sqlite_classes":\["RelayState"\]/);
  for (const name of ['relay/worker.mjs', 'relay/core.mjs', 'src/providers/index.mjs']) assert.ok(upload.includes(`filename="${name}"`), name);
  assert.ok(cloudflare.seen.order.includes('POST /accounts/acc1/workers/scripts/app-relay/subdomain'));

  const admin = credentials.map.get('xr-build/agents/relay-admin-token');
  assert.match(admin, /^[0-9a-f]{64}$/);
  const saved = await fs.readFile(path.join(workspace, 'config', 'plugins', 'agents', 'state.json'), 'utf8');
  for (const secret of [admin, GATEWAY_TOKEN]) assert.ok(!saved.includes(secret), 'no token in the settings file');
  assert.ok(!JSON.stringify(done).includes(GATEWAY_TOKEN));
  await assert.rejects(() => call('relay/setup', { consent: true }), /already set up/);
});

test('removing the relay deletes the worker and the gateway token and forgets the admin token', async t => {
  const { call, cloudflare, credentials } = await setup(t);
  await call('relay/setup', { consent: true });
  const gone = await call('relay/remove', {});
  assert.deepEqual(cloudflare.seen.deleted, ['/accounts/acc1/workers/scripts/app-relay', '/accounts/acc1/tokens/tok1']);
  assert.equal(credentials.map.has('xr-build/agents/relay-admin-token'), false);
  assert.equal(gone.relay.state, 'not-set-up');
});

test('the relay waits while Key storage is This PC, and for the Cloudflare sign-in', async t => {
  const signedOut = await setup(t, { signedIn: false });
  assert.equal((await signedOut.call('state', undefined, 'GET')).relay.state, 'needs-cloudflare');
  await assert.rejects(() => signedOut.call('relay/setup', { consent: true }), /Sign in to Cloudflare/);
  const { call } = await setup(t);
  await call('storage/select', { id: 'this-pc' });
  const waiting = await call('state', undefined, 'GET');
  assert.equal(waiting.relay.state, 'waiting-storage');
  await assert.rejects(() => call('relay/setup', { consent: true }), /Key storage to Cloudflare/);
});

test('settings and devices are read from the relay and changed from the page', async t => {
  const adminToken = crypto.randomBytes(16).toString('hex');
  const relay = await startLocalRelay({ env: { ADMIN_TOKEN: adminToken, GATEWAY_TOKEN, GATEWAY_BASE: 'http://127.0.0.1:9' } });
  t.after(() => relay.close());
  const { call, service } = await setup(t, { link: { address: relay.address, adminToken } });
  await service.agents.relay.syncApp('shop', { enabled: true, provider: 'openai', model: 'gpt-4o-mini', imageModel: '', maxTokens: 512, callsPerMinute: 5 });

  const phone = await standInDevice({ app: 'shop', name: 'Quest 3', platform: 'headset' });
  assert.equal((await phone.register(relay.address)).status, 200);
  let state = await call('state', undefined, 'GET');
  assert.equal(state.relay.state, 'ready');
  assert.equal(state.relay.values.newDevices, 'automatic');
  assert.deepEqual(state.relay.fields.map(field => field.key), ['newDevices']);
  assert.match(state.relay.fields[0].hint, /copy of a package/);
  const [device] = state.relay.devices;
  assert.equal(device.name, 'Quest 3'); assert.equal(device.state, 'approved'); assert.equal(device.tokensMonth, 0);

  state = await call('relay/device', { id: device.id, action: 'revoke' });
  assert.equal(state.relay.devices[0].state, 'revoked');
  state = await call('relay/settings', { values: { newDevices: 'wait' } });
  assert.equal(state.relay.values.newDevices, 'wait');
  await assert.rejects(() => call('relay/settings', { values: { windowHours: 24 } }), /not accepted/);
  await assert.rejects(() => call('relay/device', { id: 'zz', action: 'allow' }), /Choose a device/);
});
