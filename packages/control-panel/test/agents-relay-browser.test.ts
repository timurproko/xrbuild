// Intent: the brief - "a browser test provisioning a stand-in device against a local relay". The real panel server loads the
// real Agents plugin, linked to a local relay that runs the Worker's own code; stand-in devices register with real signed
// calls, and Settings > Agents lists them with Allow, Deny and Revoke and shows every relay setting with its meaning.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { createServer } from '../src/server.ts';
import { sleep, withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
// @ts-expect-error The plugin's tests are plain modules with no declarations.
import { standInDevice } from '../../../embedded/plugins/agents/test/relay-device.mjs';
// @ts-expect-error The plugin's relay is a plain module with no declarations.
import { startLocalRelay } from '../../../embedded/plugins/agents/relay/local.mjs';

const options = { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 };

async function fixture(t: TestContext) {
  const adminToken = crypto.randomBytes(16).toString('hex');
  const relay = await startLocalRelay({ env: { ADMIN_TOKEN: adminToken, GATEWAY_TOKEN: 'unused-gateway-token-0001', GATEWAY_BASE: 'http://127.0.0.1:9' } });
  onTeardown(t, () => relay.close());
  const authorized = (method: string, route: string, body?: unknown) => fetch(`${relay.address}/admin${route}`, { method, headers: { authorization: `Bearer ${adminToken}`, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
  await authorized('PUT', '/apps/shop', { enabled: true, provider: 'openai', model: 'gpt-4o-mini', imageModel: '', maxTokens: 512, callsPerMinute: 5 });
  // The plugin reads this once at load: credentials stay in memory and it manages the local relay instead of a Cloudflare one.
  const testing = Symbol.for('app.agents.testing'), kept = new Map<string, string>();
  (globalThis as any)[testing] = { credentials: { get: async (key: string) => kept.get(key) ?? null, set: async (key: string, value: string) => { kept.set(key, value); }, delete: async (key: string) => { kept.delete(key); } },
    service: { relayLink: { address: relay.address, adminToken } } };
  onTeardown(t, () => { delete (globalThis as any)[testing]; });
  const workspace = path.join(await temporaryDirectory(t, { prefix: 'agents-relay' }), 'workspace'), port = await freePort();
  const server = createServer({ repo: REPO, workspace, port });
  server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  server.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  onTeardown(t, () => server.close());
  return { server, relay, authorized };
}

test('Settings > Agents lists devices a stand-in registers and lets the person Allow, Deny and Revoke them', options, async t => {
  const { server, relay } = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const wait = async (expression: string) => { for (let i = 0; i < 200; i++) { if (await evaluate(expression)) return; await sleep(30); } assert.fail(expression); };
    const click = (label: string, scope = '[data-agents-relay]') => evaluate(`[...document.querySelectorAll('${scope} button')].find(b => b.textContent.trim() === ${JSON.stringify(label)}).click()`);
    await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 1100, deviceScaleFactor: 1, mobile: false });
    await navigate(`${server.url}settings/`, `!!document.querySelector('[data-agents-relay="ready"]')`);
    assert.equal(await evaluate(`!!document.querySelector('[data-agents-no-devices]')`), true, 'no device yet');
    const text = await evaluate(`document.querySelector('[data-agents-relay]').textContent`) as string;
    assert.match(text, /New devices/, 'the setting is labelled');
    assert.match(text, /Anyone holding a copy of a package/, 'and says what it does, including the risk');
    assert.doesNotMatch(text, /24 hours|monthly budget/i, 'nothing is shown that the relay does not enforce');

    // An installed app opens for the first time: approved at once, listed with its name, platform and no tokens yet.
    const quest = await standInDevice({ app: 'shop', name: 'Quest 3', platform: 'headset' });
    assert.equal((await quest.register(relay.address)).status, 200);
    await navigate(`${server.url}settings/`, `!!document.querySelector('[data-agents-device]')`);
    const row = `document.querySelector('[data-agents-device]')`;
    assert.equal(await evaluate(`${row}.dataset.deviceState`), 'approved');
    assert.match(await evaluate(`${row}.textContent`) as string, /shop · headset · last call Never · 0 tokens this month/);
    await click('Revoke');
    await wait(`${row}.dataset.deviceState === 'revoked'`);
    assert.equal((await quest.call(relay.address, { op: 'available' })).status, 403, 'a revoked device is refused by the relay');
    await click('Allow');
    await wait(`${row}.dataset.deviceState === 'approved'`);
    assert.equal((await quest.call(relay.address, { op: 'available' })).status, 200, 'allowed again, the same device is answered');

    // A published page always waits, with a code the person can match, and answers only after Allow.
    const page = await standInDevice({ app: 'shop', name: 'Published page', platform: 'page' });
    const registered = await (await page.register(relay.address)).json() as { state: string; code: string };
    assert.equal(registered.state, 'waiting');
    await navigate(`${server.url}settings/`, `document.querySelectorAll('[data-agents-device]').length === 2`);
    assert.equal(await evaluate(`document.querySelector('[data-device-state="waiting"] [data-agents-code]').textContent`), registered.code, 'the page shows the code the page shows');
    assert.equal((await page.call(relay.address, { op: 'chat', messages: [{ role: 'user', content: 'hi' }] })).status, 403, 'a waiting device is refused');
    await evaluate(`[...document.querySelectorAll('[data-device-state="waiting"] button')].find(b => b.textContent.trim() === 'Deny').click()`);
    await wait(`!document.querySelector('[data-device-state="waiting"]')`);
    assert.equal((await page.call(relay.address, { op: 'chat', messages: [{ role: 'user', content: 'hi' }] })).status, 403, 'a denied device is refused');
    await evaluate(`[...document.querySelectorAll('[data-device-state="denied"] button')].find(b => b.textContent.trim() === 'Allow').click()`);
    await wait(`!!document.querySelector('[data-device-state="approved"][data-agents-device]') && document.querySelectorAll('[data-device-state="approved"]').length === 2`);
    assert.equal((await page.call(relay.address, { op: 'available' })).status, 200);
  });
});

test('the New devices setting is edited on the page and the relay follows it', options, async t => {
  const { server, relay, authorized } = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const wait = async (expression: string) => { for (let i = 0; i < 200; i++) { if (await evaluate(expression)) return; await sleep(30); } assert.fail(expression); };
    await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 1100, deviceScaleFactor: 1, mobile: false });
    await navigate(`${server.url}settings/`, `!!document.querySelector('[data-agents-relay="ready"]')`);
    await evaluate(`document.querySelector('[data-agents-relay] .dropdown-btn').click()`);
    await wait(`[...document.querySelectorAll('[role=option]')].some(o => o.textContent.includes('Wait for my approval'))`);
    await evaluate(`[...document.querySelectorAll('[role=option]')].find(o => o.textContent.includes('Wait for my approval')).click()`);
    await wait(`/Wait for my approval/.test(document.querySelector('[data-agents-relay] .dropdown-btn').textContent)`);
    assert.equal(((await (await authorized('GET', '/state')).json()) as { settings: { newDevices: string } }).settings.newDevices, 'wait');
    const station = await standInDevice({ app: 'shop', name: 'Station', platform: 'station' });
    assert.equal(((await (await station.register(relay.address)).json()) as { state: string }).state, 'waiting', 'an installed app now waits too');
  });
});
