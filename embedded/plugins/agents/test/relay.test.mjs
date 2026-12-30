// Intent: the captain's brief for the relay - every call is signed over body, time and a nonce; the relay refuses stale and
// replayed calls, checks device, app, provider, model and limits, then adds the key; new devices are provisioned
// automatically and listed with Allow, Deny and Revoke, while a published page always waits; only answers and token counts return.
// And the captain's ask for a provider key per app: the relay sends the app's chosen key, and refuses one that was deleted.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startLocalRelay } from '../relay/local.mjs';
import { SKEW_MS } from '../relay/protocol.mjs';
import { KEY_DELETED, RELAY_VERSION } from '../relay/core.mjs';
import { GOOD_KEY, json, openAiServer } from './standin.mjs';
import { standInDevice } from './relay-device.mjs';

const ADMIN = 'admin-token-DISTINCT-91c3d7a0e5b2f648';
const GATEWAY_TOKEN = 'gateway-token-DISTINCT-3be81f40c9a7d256';
const config = { enabled: true, provider: 'openai', model: 'gpt-4o-mini', imageModel: 'gpt-image-1', maxTokens: 512, callsPerMinute: 2 };
const chat = extra => ({ op: 'chat', messages: [{ role: 'user', content: 'Hi' }], ...extra });

async function setup(t, { app = 'planet', appConfig = config } = {}) {
  // The stand-in gateway accepts only the Worker's gateway token, so a call that reaches it proves the relay added it.
  const gateway = await openAiServer((request, res) => {
    if (request.headers['cf-aig-authorization'] === `Bearer ${GATEWAY_TOKEN}`) { request.headers.authorization = `Bearer ${GOOD_KEY}`; return false; }
    json(res, 401, { error: { message: 'no gateway token' } }); return true;
  });
  const clock = { now: Date.now() };
  const relay = await startLocalRelay({ env: { ADMIN_TOKEN: ADMIN, GATEWAY_BASE: `${gateway.origin}/v1/acct/gw`, GATEWAY_TOKEN }, now: () => clock.now });
  t.after(async () => { await relay.close(); await gateway.close(); });
  const admin = async (method, path, body) => {
    const response = await fetch(`${relay.address}/admin${path}`, { method, headers: { authorization: `Bearer ${ADMIN}`, ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: response.status, body: await response.json() };
  };
  if (appConfig) assert.equal((await admin('PUT', `/apps/${app}`, appConfig)).status, 200);
  return { relay, gateway, admin, clock };
}

test('admin routes need the admin token', async t => {
  const { relay } = await setup(t);
  assert.equal((await fetch(`${relay.address}/admin/state`)).status, 401);
  assert.equal((await fetch(`${relay.address}/admin/state`, { headers: { authorization: 'Bearer wrong' } })).status, 401);
});

test('signature: a registered device is answered, and the gateway sees the Worker\'s token, not anything from the device', async t => {
  const { relay, gateway } = await setup(t), device = await standInDevice();
  assert.equal((await device.register(relay.address)).status, 200);
  const answer = await device.call(relay.address, chat());
  assert.equal(answer.status, 200);
  const body = await answer.json();
  assert.equal(body.text, 'Hello');
  assert.deepEqual(Object.keys(body).sort(), ['model', 'text', 'usage']);
  const upstream = gateway.requests.at(-1);
  assert.equal(upstream.headers['cf-aig-authorization'], `Bearer ${GATEWAY_TOKEN}`);
  assert.equal(upstream.body.model, 'gpt-4o-mini');
});

test('signature: a body changed after signing, a wrong app and a stranger\'s key are refused', async t => {
  const { relay } = await setup(t), device = await standInDevice(), other = await standInDevice();
  await device.register(relay.address);
  const tampered = await device.call(relay.address, chat(), { signedBody: JSON.stringify(chat({ system: 'other' })) });
  assert.equal(tampered.status, 401);
  assert.equal((await tampered.json()).code, 'signature');
  assert.equal((await device.call(relay.address, chat(), { app: 'other-app' })).status, 403);
  assert.equal((await other.call(relay.address, chat())).status, 401);
});

test('replay: the same signed call twice is refused the second time; a stale or future call is refused', async t => {
  const { relay, clock } = await setup(t), device = await standInDevice();
  await device.register(relay.address, { time: clock.now });
  const nonce = 'A'.repeat(22);
  assert.equal((await device.call(relay.address, { op: 'available' }, { time: clock.now, nonce })).status, 200);
  const replayed = await device.call(relay.address, { op: 'available' }, { time: clock.now, nonce });
  assert.equal(replayed.status, 401);
  assert.equal((await replayed.json()).code, 'replay');
  const stale = await device.call(relay.address, { op: 'available' }, { time: clock.now - SKEW_MS - 5000 });
  assert.equal(stale.status, 401);
  assert.equal((await stale.json()).code, 'stale');
  assert.equal((await device.call(relay.address, { op: 'available' }, { time: clock.now + SKEW_MS + 5000 })).status, 401);
});

test('replay: remembered nonces are dropped once their time is outside the window', async t => {
  const { relay, clock } = await setup(t), device = await standInDevice();
  await device.register(relay.address, { time: clock.now });
  await device.call(relay.address, { op: 'available' }, { time: clock.now });
  clock.now += SKEW_MS * 3;
  await device.call(relay.address, { op: 'available' }, { time: clock.now });
  assert.equal((await relay.storage.list({ prefix: 'nn:' })).size, 1);
});

test('provisioning: an installed app is approved at once and listed; Revoke stops its calls and it stays revoked on registering again', async t => {
  const { relay, admin } = await setup(t), device = await standInDevice({ name: 'Station 4', platform: 'station' });
  const registered = await (await device.register(relay.address)).json();
  assert.equal(registered.state, 'approved');
  assert.equal(registered.code, undefined);
  const state = (await admin('GET', '/state')).body;
  assert.deepEqual(state.devices.map(({ name, platform, state: s }) => ({ name, platform, state: s })), [{ name: 'Station 4', platform: 'station', state: 'approved' }]);
  assert.equal((await device.call(relay.address, chat())).status, 200);
  await admin('POST', `/devices/${device.id}/revoke`);
  const refused = await device.call(relay.address, chat());
  assert.equal(refused.status, 403);
  assert.equal((await refused.json()).state, 'revoked');
  assert.equal((await (await device.register(relay.address)).json()).state, 'revoked');
  const fresh = await standInDevice({ name: 'Station 4', platform: 'station' });
  assert.equal((await (await fresh.register(relay.address)).json()).state, 'approved');
});

test('provisioning: a published page and, with the setting on wait, every device waits with a 4-character code until Allow', async t => {
  const { relay, admin } = await setup(t), page = await standInDevice({ name: 'Browser', platform: 'page' });
  const waiting = await (await page.register(relay.address)).json();
  assert.equal(waiting.state, 'waiting');
  assert.match(waiting.code, /^[A-HJKMNP-Z2-9]{4}$/);
  const available = await (await page.call(relay.address, { op: 'available' })).json();
  assert.equal(available.available, false);
  assert.equal(available.code, waiting.code);
  assert.equal((await page.call(relay.address, chat())).status, 403);
  await admin('POST', `/devices/${page.id}/allow`);
  assert.equal((await page.call(relay.address, chat())).status, 200);

  await admin('PUT', '/settings', { window: 'stop' });
  const station = await standInDevice({ platform: 'station' });
  assert.equal((await (await station.register(relay.address)).json()).state, 'waiting');
  await admin('POST', `/devices/${station.id}/deny`);
  const denied = await station.call(relay.address, chat());
  assert.equal(denied.status, 403);
  assert.equal((await denied.json()).state, 'denied');
});

test('provisioning: a device cannot register for an app with no AI, and a bad window value is refused', async t => {
  const { relay, admin } = await setup(t, { appConfig: null }), device = await standInDevice();
  assert.equal((await device.register(relay.address)).status, 403);
  assert.equal((await admin('PUT', '/settings', { window: 'sometimes' })).status, 400);
});

test('provisioning: waiting devices of one app are capped so a copied package cannot fill the list', async t => {
  const { relay, admin } = await setup(t);
  await admin('PUT', '/settings', { window: 'stop' });
  let last;
  for (let i = 0; i < 21; i++) last = await (await standInDevice()).register(relay.address);
  assert.equal(last.status, 429);
});

test('limits: tokens per call follow the app setting, provider and model must be the app\'s, and calls per minute count per device', async t => {
  const { relay, gateway, clock } = await setup(t), device = await standInDevice();
  await device.register(relay.address);
  assert.equal((await device.call(relay.address, chat({ maxTokens: 100000 }))).status, 200);
  assert.equal(gateway.requests.at(-1).body.max_completion_tokens, 512);
  assert.equal((await device.call(relay.address, chat({ provider: 'anthropic' }))).status, 403);
  assert.equal((await device.call(relay.address, chat({ model: 'gpt-4o' }))).status, 403);
  assert.equal((await device.call(relay.address, chat())).status, 200);
  assert.equal((await device.call(relay.address, chat())).status, 429);
  clock.now += 61_000;
  assert.equal((await device.call(relay.address, chat())).status, 200);
  const second = await standInDevice();
  await second.register(relay.address);
  assert.equal((await second.call(relay.address, chat())).status, 200);
});

test('limits: tokens used are counted per device and month, and no prompt, answer or gateway token is stored', async t => {
  const { relay, admin } = await setup(t), device = await standInDevice();
  await device.register(relay.address);
  await device.call(relay.address, chat({ messages: [{ role: 'user', content: 'a secret moon question' }] }));
  assert.equal((await admin('GET', '/state')).body.devices[0].tokensMonth, 13);
  const stored = JSON.stringify([...(await relay.storage.list({})).entries()]);
  assert.doesNotMatch(stored, /secret moon|Hello/);
  assert.doesNotMatch(stored, new RegExp(GATEWAY_TOKEN));
});

test('streaming and images come back through the relay', async t => {
  const { relay } = await setup(t), device = await standInDevice();
  await device.register(relay.address);
  const lines = (await (await device.call(relay.address, chat({ stream: true }))).text()).trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(lines.filter(line => line.text).map(line => line.text), ['Hel', 'lo']);
  assert.equal(lines.at(-1).done, true);
  const image = await (await device.call(relay.address, { op: 'image', prompt: 'a moon' })).json();
  assert.equal(image.dataBase64, 'iVBORw0KGgo=');
});

test('a gateway failure comes back as a refusal that never holds the gateway token', async t => {
  const { relay, gateway } = await setup(t), device = await standInDevice();
  await device.register(relay.address);
  await gateway.close();
  const failed = await device.call(relay.address, chat());
  assert.ok(failed.status >= 400);
  assert.doesNotMatch(await failed.text(), new RegExp(GATEWAY_TOKEN));
});

test('keys: the chosen key goes to the gateway as its alias, Provider default uses the first saved key, and a deleted key is refused', async t => {
  const showroom = { ...config, key: 'k1a2b3c4d', callsPerMinute: 20 };
  const { relay, gateway, admin } = await setup(t, { appConfig: showroom }), device = await standInDevice();
  const listed = await admin('PUT', '/keys', { providers: { openai: ['default', 'k1a2b3c4d'] } });
  assert.equal(listed.status, 200);
  assert.deepEqual(listed.body.keys, { openai: ['default', 'k1a2b3c4d'] });
  assert.equal(listed.body.version, RELAY_VERSION);
  await device.register(relay.address);
  assert.equal((await device.call(relay.address, chat())).status, 200);
  assert.equal(gateway.requests.at(-1).headers['cf-aig-byok-alias'], 'k1a2b3c4d');

  await admin('PUT', '/apps/planet', { ...showroom, key: '' });
  assert.equal((await device.call(relay.address, chat())).status, 200);
  assert.equal(gateway.requests.at(-1).headers['cf-aig-byok-alias'], 'default');

  await admin('PUT', '/apps/planet', showroom);
  await admin('PUT', '/keys', { providers: { openai: ['default'] } });
  const forwarded = gateway.requests.length;
  const refused = await device.call(relay.address, chat());
  assert.equal(refused.status, 409);
  assert.equal((await refused.json()).error, KEY_DELETED);
  assert.equal(gateway.requests.length, forwarded, 'nothing reached the gateway');
  const available = await (await device.call(relay.address, { op: 'available' })).json();
  assert.deepEqual([available.available, available.reason], [false, KEY_DELETED]);
});

test('keys: key ids that are not ids, an unknown provider and a bad app key are refused', async t => {
  const { admin } = await setup(t);
  assert.equal((await admin('PUT', '/keys', { providers: { openai: ['Has Space'] } })).status, 400);
  assert.equal((await admin('PUT', '/keys', { providers: { nobody: ['default'] } })).status, 400);
  assert.equal((await admin('PUT', '/keys', { providers: ['default'] })).status, 400);
  assert.equal((await admin('PUT', '/apps/planet', { ...config, key: 'Showroom AI' })).status, 400);
});

// Intent: the captain's ask for XR2-719 - new devices are approved for 24 hours after each AI-enabled build, an app is capped
// at 10 devices, and monthly device and app budgets are enforced.
const HOUR = 60 * 60_000;
const stateOf = async register => (await (await register).json()).state;

test('window: a build opens 24 hours of automatic approval, and the window then closes by itself', async t => {
  const { relay, admin, clock } = await setup(t);
  assert.equal((await admin('GET', '/state')).body.settings.windowMs, 24 * HOUR);
  assert.equal(await stateOf((await standInDevice()).register(relay.address)), 'approved');
  clock.now += 24 * HOUR + 1000;
  assert.equal((await admin('GET', '/state')).body.settings.windowMs, 0);
  assert.equal(await stateOf((await standInDevice()).register(relay.address, { time: clock.now })), 'waiting');
  await admin('PUT', '/apps/planet', config);
  assert.equal(await stateOf((await standInDevice()).register(relay.address, { time: clock.now })), 'approved');
});

test('window: Stop now closes it at once and Accept for 24 h opens it again', async t => {
  const { relay, admin } = await setup(t);
  assert.equal((await admin('PUT', '/settings', { window: 'stop' })).body.settings.windowMs, 0);
  assert.equal(await stateOf((await standInDevice()).register(relay.address)), 'waiting');
  assert.equal((await admin('PUT', '/settings', { window: 'accept' })).body.settings.windowMs, 24 * HOUR);
  assert.equal(await stateOf((await standInDevice()).register(relay.address)), 'approved');
});

test('cap: an app past its device cap waits, and Allow is refused until a device is revoked or the cap is raised', async t => {
  const { relay, admin } = await setup(t);
  assert.equal((await admin('GET', '/state')).body.settings.deviceCap, 10);
  await admin('PUT', '/settings', { deviceCap: 2 });
  const first = await standInDevice(), second = await standInDevice(), third = await standInDevice();
  for (const device of [first, second]) assert.equal(await stateOf(device.register(relay.address)), 'approved');
  assert.equal(await stateOf(third.register(relay.address)), 'waiting');
  const refused = await admin('POST', `/devices/${third.id}/allow`);
  assert.equal(refused.status, 409);
  assert.match(refused.body.error, /already has 2 allowed devices/);
  await admin('POST', `/devices/${first.id}/revoke`);
  assert.equal((await admin('POST', `/devices/${third.id}/allow`)).status, 200);
  assert.equal((await admin('PUT', '/settings', { deviceCap: 0 })).status, 400);
  assert.equal((await admin('PUT', '/settings', { deviceCap: 2.5 })).status, 400);
});

test('budgets: a device and an app stop at their monthly tokens, and a new month starts again', async t => {
  const { relay, admin, clock } = await setup(t, { appConfig: { ...config, callsPerMinute: 600 } });
  const first = await standInDevice(), second = await standInDevice();
  await first.register(relay.address); await second.register(relay.address);
  // The stand-in gateway answers with 13 tokens, so 26 is two calls for a device and 39 is three for the app.
  await admin('PUT', '/settings', { deviceTokenBudget: 26, appTokenBudget: 39 });
  assert.equal((await first.call(relay.address, chat())).status, 200);
  assert.equal((await first.call(relay.address, chat())).status, 200);
  const device = await first.call(relay.address, chat());
  assert.equal(device.status, 429);
  assert.equal((await device.json()).code, 'device-budget');
  assert.equal((await second.call(relay.address, chat())).status, 200);
  const app = await second.call(relay.address, chat());
  assert.equal(app.status, 429);
  assert.equal((await app.json()).code, 'app-budget');
  clock.now += 32 * 24 * HOUR;
  assert.equal((await first.call(relay.address, chat(), { time: clock.now })).status, 200);
  assert.equal((await admin('PUT', '/settings', { appTokenBudget: 0 })).status, 400);
});
