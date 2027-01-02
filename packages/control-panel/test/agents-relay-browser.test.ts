// Intent: the brief - "a browser test provisioning a stand-in device against a local relay". The real panel server loads the
// real Agents plugin, linked to a local relay that runs the Worker's own code; stand-in devices register with real signed
// calls, and Settings > Agents lists them with Allow, Deny and Revoke and shows every relay setting with its meaning.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { createServer } from '../src/server.ts';
import { sleep, withBrowser } from './browser-fixture.ts';
import { BROWSER_STARTUP_MS } from './browser-launch.ts';
import { spawn } from 'node:child_process';
import { createRelayChannel, type PassStore } from '@app/runtime';

const options = { skip: !process.env.XRB_TEST_BROWSER, timeout: BROWSER_STARTUP_MS + 90000 };

/** A device as an app on it would be: the runtime's own relay client with a key held in memory. */
async function standInDevice({ app, name, platform }: { app: string; name: string; platform: 'station' | 'headset' | 'page' }) {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']) as CryptoKeyPair;
  const pass: PassStore = {
    async publicKey() { const jwk = await crypto.subtle.exportKey('jwk', pair.publicKey); return { kty: 'EC', crv: 'P-256', x: jwk.x!, y: jwk.y! }; },
    async sign(bytes) { return new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey, bytes as BufferSource)); },
  };
  return (relay: string) => { const channel = createRelayChannel({ relay, app, platform, name }, { pass }); return { register: () => channel.register(), call: (payload: unknown) => channel.call(payload) }; };
}

/** The Agents plugin's relay, with a stand-in provider behind it, run as a process. */
async function startRelay(adminToken: string): Promise<{ address: string; close(): Promise<void> }> {
  const script = path.join(REPO, 'embedded/plugins/agents/relay/serve.mjs');
  const child = spawn(process.execPath, [script], { env: { ...process.env, RELAY_ADMIN_TOKEN: adminToken }, stdio: ['pipe', 'pipe', 'inherit'], windowsHide: true });
  const exited = new Promise<void>(resolve => child.once('close', () => resolve()));
  let output = '';
  const address = await new Promise<string>((resolve, reject) => {
    child.stdout.on('data', bytes => { output += bytes; const found = /@relay (http:\/\/127\.0\.0\.1:\d+)/.exec(output); if (found) resolve(found[1]); });
    child.once('error', reject); child.once('close', () => reject(new Error(`The relay stopped: ${output}`)));
  });
  return { address, close: async () => { child.stdin.end(); await exited; } };
}

/** The real panel with the real Agents plugin. The plugin reads `service` once at load; its credentials stay in memory. */
async function panel(t: TestContext, service: Record<string, unknown>) {
  const testing = Symbol.for('app.agents.testing'), kept = new Map<string, string>();
  (globalThis as any)[testing] = { credentials: { get: async (key: string) => kept.get(key) ?? null, set: async (key: string, value: string) => { kept.set(key, value); }, delete: async (key: string) => { kept.delete(key); } }, service };
  onTeardown(t, () => { delete (globalThis as any)[testing]; });
  const workspace = path.join(await temporaryDirectory(t, { prefix: 'agents-relay' }), 'workspace'), port = await freePort();
  const server = createServer({ repo: REPO, workspace, port });
  server.panel.nativeProviders = async () => ({ providers: [], error: null, rejected: [] });
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  onTeardown(t, () => server.close());
  return server;
}

async function fixture(t: TestContext, { refuseSettings = false } = {}) {
  const adminToken = crypto.randomBytes(16).toString('hex');
  const relay = await startRelay(adminToken);
  onTeardown(t, () => relay.close());
  const authorized = (method: string, route: string, body?: unknown) => fetch(`${relay.address}/admin${route}`, { method, headers: { authorization: `Bearer ${adminToken}`, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
  await authorized('PUT', '/apps/shop', { enabled: true, provider: 'openai', model: 'gpt-4o-mini', imageModel: '', maxTokens: 512, callsPerMinute: 5 });
  // The plugin manages the local relay instead of a Cloudflare one.
  let omitDevices = false;
  const server = await panel(t, { relayLink: { address: relay.address, adminToken },
    fetch: async (url: string, init?: RequestInit) => {
      if (refuseSettings && url === `${relay.address}/admin/settings` && init?.method === 'PUT') {
        const headers = new Headers(init.headers);
        headers.delete('authorization');
        return fetch(url, { ...init, headers });
      }
      const answer = await fetch(url, init);
      if (omitDevices && url === `${relay.address}/admin/state` && answer.ok) return Response.json({ ...await answer.json(), devices: [] });
      return answer;
    },
  });
  return { server, relay, omitDevices: () => { omitDevices = true; } };
}

const header = `(() => {
  const relay = document.querySelector('[data-agents-relay]'), toggle = relay.querySelector('[role="switch"]');
  return [relay.querySelector('.state:not([aria-hidden=true])')?.textContent ?? null, toggle.checked, toggle.disabled];
})()`;

async function selectCloudflare(evaluate: (expression: string) => Promise<any>, wait: (expression: string) => Promise<void>) {
  await wait(`!!document.querySelector('[aria-label="Key storage"]:not(:disabled)')`);
  await evaluate(`document.querySelector('[aria-label="Key storage"]').click()`);
  await evaluate(`[...document.querySelectorAll('[role="option"]')].find(o => o.textContent.trim() === 'Cloudflare').click()`);
}

test('AI Devices lists stand-in registrations, puts waiting first and lets the person Allow, Deny and Revoke them', options, async t => {
  const { server, relay, omitDevices } = await fixture(t);
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const wait = async (expression: string) => { for (let i = 0; i < 200; i++) { if (await evaluate(expression)) return; await sleep(30); } assert.fail(expression); };
    const click = async (label: string, state: string) => {
      await evaluate(`document.querySelector('[data-device-state="${state}"] button[aria-haspopup="menu"]').click()`);
      await evaluate(`[...document.querySelectorAll('[role="menuitem"]')].find(b => b.textContent.trim() === ${JSON.stringify(label)}).click()`);
    };
    const devicesTab = `document.querySelector('[data-tab="devices"][role="tab"]')`;
    const proof = async (label: string) => {
      if (!process.env.XRB_DEVICES_PROOF || !process.env.XRB_TEST_ROOT) return;
      const image = await send('Page.captureScreenshot', { format: 'png' });
      await fs.writeFile(path.join(process.env.XRB_TEST_ROOT, `${process.env.XRB_DEVICES_PROOF}-${label}.png`), Buffer.from(image.data, 'base64'));
    };
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 1000, deviceScaleFactor: 1, mobile: false });
    await navigate(`${server.url}plugins/?plugin=bundled%3Aagents`, `!!document.querySelector('[data-agents-section]')`);
    await selectCloudflare(evaluate, wait);
    await wait(`!!document.querySelector('[data-agents-relay="ready"]') && !!document.querySelector('[aria-label="Key storage"]:not(:disabled)')`);
    const text = await evaluate(`document.querySelector('[data-agents-relay]').textContent`) as string;
    // Intent: the ruling that text under a control is help, never an empty state - with no device yet, no row and no line stands in for the list.
    assert.equal(await evaluate(`document.querySelectorAll('[data-agents-device]').length`), 0, 'no device yet');
    assert.doesNotMatch(text, /No device/, 'and no line stands in for the empty list');
    assert.equal(await evaluate(`!!document.querySelector('[data-agents-relay] [role=list]') || [...document.querySelectorAll('[data-agents-relay] .label')].some(h => /^Devices/.test(h.textContent))`), false, 'nor a heading or an empty list');
    assert.deepEqual(await evaluate(header), ['Ready', true, false]);
    assert.ok(!text.includes(relay.address), 'the relay address is not shown');
    await evaluate(`document.querySelector('[aria-label="Packaged apps relay"]').click()`);
    await wait(`!!document.querySelector('dialog[open]')`);
    await evaluate(`[...document.querySelectorAll('dialog[open] button')].find(b => b.textContent === 'Cancel').click()`);
    assert.deepEqual(await evaluate(header), ['Ready', true, false]);
    assert.match(text, /New devices/, 'the setting is labelled');
    for (const label of ['Accepting for 24 h more', 'Devices per app', 'Tokens per device a month', 'Tokens per app a month']) assert.match(text, new RegExp(label), `${label} is shown`);
    assert.match(text, /Published pages always wait\./);
    assert.equal(await evaluate(`!!${devicesTab}`), false);
    await proof('zero');

    // An installed app opens for the first time: approved at once, listed with its name, platform and no tokens yet.
    const quest = (await standInDevice({ app: 'shop', name: 'Quest 3', platform: 'headset' }))(relay.address);
    assert.equal((await quest.register()).state, 'approved');
    await wait(`!!${devicesTab}`);
    assert.equal(await evaluate(`${devicesTab}.querySelector('.ds-tab-count').textContent`), '1');
    assert.equal(await evaluate(`!!document.querySelector('[data-agents-relay] [data-agents-device]')`), false);
    await evaluate(`${devicesTab}.click()`);
    await wait(`!!document.querySelector('[data-agents-devices]:not([hidden]) [data-agents-device]')`);
    const row = `document.querySelector('[data-agents-device]')`;
    assert.equal(await evaluate(`${row}.dataset.deviceState`), 'approved');
    assert.match(await evaluate(`${row}.textContent`), /Quest 3Never used/);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('table[aria-label="Devices"] thead th')].map(th => th.textContent.trim())`), ['Device', 'App', 'Platform', 'Tokens', 'Status', 'Actions']);
    assert.deepEqual(await evaluate(`Array.from(${row}.cells).slice(1, 5).map(cell => cell.textContent.trim())`), ['shop', 'Headset', '0', 'Allowed']);
    await proof('one-allowed');
    await click('Revoke', 'approved');
    await wait(`${row}.dataset.deviceState === 'revoked'`);
    assert.equal((await quest.call({ op: 'available' })).status, 403, 'a revoked device is refused by the relay');
    await click('Allow', 'revoked');
    await wait(`${row}.dataset.deviceState === 'approved'`);
    assert.equal((await quest.call({ op: 'available' })).status, 200, 'allowed again, the same device is answered');

    // A published page always waits, with a code the person can match, and answers only after Allow.
    const page = (await standInDevice({ app: 'shop', name: 'Published page', platform: 'page' }))(relay.address);
    const station = (await standInDevice({ app: 'shop', name: 'Kiosk', platform: 'station' }))(relay.address);
    assert.equal((await station.register()).state, 'approved');
    const registered = await page.register();
    assert.equal(registered.state, 'waiting');
    await wait(`document.querySelectorAll('[data-agents-device]').length === 3`);
    assert.deepEqual(await evaluate(`[${devicesTab}.dataset.dot, ${devicesTab}.querySelector('.ds-tab-count').textContent, ${row}.dataset.deviceState]`), ['warning', '3', 'waiting']);
    const layout = `(() => {
      const waiting = document.querySelector('[data-device-state="waiting"]'), allowed = document.querySelector('[data-device-state="approved"]');
      const allow = waiting.querySelector('button[aria-label^="Allow "]'), menu = waiting.querySelector('[aria-haspopup="menu"]');
      const range = document.createRange(); range.selectNodeContents(allow);
      const [a, m, cell] = [allow, menu, allow.closest('td')].map(e => e.getBoundingClientRect());
      const tab = ${devicesTab}, count = tab.querySelector('.ds-tab-count'), label = tab.querySelector('.ds-tab-label');
      const dot = getComputedStyle(count, '::after');
      return { buttonLines: range.getClientRects().length, gap: m.left - a.right, align: (a.top + a.bottom - m.top - m.bottom) / 2,
        endInset: cell.right - m.right, heights: [waiting.offsetHeight, allowed.offsetHeight], appLines: (()=>{const r=document.createRange();r.selectNodeContents(waiting.cells[1]);return r.getClientRects().length;})(), labelDot: getComputedStyle(label, '::after').content,
        dotOnCount: dot.content !== 'none', dotGap: -parseFloat(dot.right) - parseFloat(dot.width) };
    })()`;
    for (const width of [1280, 960, 800, 640]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: false });
      await wait(`window.innerWidth===${width}`);
      const boxes = await evaluate(layout);
      assert.deepEqual([boxes.buttonLines, boxes.align, boxes.endInset, boxes.heights[0]], [1, 0, 6, boxes.heights[1]], `${width}px: one right-aligned action row; waiting uses the same height as allowed`);
      assert.equal(boxes.gap, 8, `${width}px: shared action gap`);
      assert.equal(boxes.appLines, 1, `${width}px: the App column scrolls instead of breaking a word`);
      assert.deepEqual([boxes.labelDot, boxes.dotOnCount, boxes.dotGap], ['none', true, 2], `${width}px: warning dot follows the count`);
      if (width < 1280) {
        const actions = `document.querySelector('[data-device-state="waiting"] td:last-child')`;
        await evaluate(`${actions}.querySelector('[aria-haspopup="menu"]').scrollIntoView({block:'nearest',inline:'end',behavior:'instant'})`);
        assert.ok(await evaluate(`(()=>{const cell=${actions}, allow=cell.querySelector('button[aria-label^="Allow "]'), menu=cell.querySelector('[aria-haspopup="menu"]'), scroll=cell.closest('.ds-data-table-scroll');
          const left=Math.max(0,scroll.getBoundingClientRect().left), right=Math.min(innerWidth,scroll.getBoundingClientRect().right);
          return allow.getBoundingClientRect().left>=left && menu.getBoundingClientRect().right<=right+1;})()`), `${width}px: scroll reaches both actions together`);
      }
      if (width !== 800) await proof(`one-waiting-two-allowed${width === 1280 ? '' : `-${width}`}`);
    }
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 1000, deviceScaleFactor: 1, mobile: false });
    assert.equal(await evaluate(`document.querySelector('[data-device-state="waiting"] [data-agents-code]').textContent`), registered.code, 'the page shows the matching registration code');
    await evaluate(`document.querySelector('[aria-label="Devices actions"]').click(); document.querySelector('[role=menu][aria-label="Devices actions"] [role=menuitem]').click()`);
    await wait(`!!document.querySelector('.settings-owner-heading [aria-label="Refreshing"]')`);
    await wait(`!document.querySelector('.settings-owner-heading [aria-label="Refreshing"]')`);
    assert.equal(await evaluate(`document.querySelectorAll('[data-agents-device]').length`), 3, 'a real routed Refresh kept the complete device list');
    assert.equal(await evaluate(`!!document.querySelector('[data-agents-refresh-problem]')`), false);
    assert.equal((await page.call({ op: 'chat', messages: [{ role: 'user', content: 'hi' }] })).status, 403, 'a waiting device is refused');
    await evaluate(`document.querySelector('[aria-label="Allow Published page"]').click()`);
    await wait(`document.querySelectorAll('[data-device-state="approved"]').length === 3 && !${devicesTab}.dataset.dot`);
    assert.equal((await page.call({ op: 'available' })).status, 200);
    const denied = (await standInDevice({ app: 'shop', name: 'Other page', platform: 'page' }))(relay.address);
    assert.equal((await denied.register()).state, 'waiting');
    await wait(`!!document.querySelector('[data-device-state="waiting"]')`);
    await click('Deny', 'waiting');
    await wait(`!!document.querySelector('[data-device-state="denied"]')`);
    assert.equal((await denied.call({ op: 'chat', messages: [{ role: 'user', content: 'hi' }] })).status, 403, 'a denied device is refused');
    omitDevices();
    await wait(`!${devicesTab} && !document.querySelector('[data-agents-devices]') && !!document.querySelector('[data-agents-relay]:not([hidden])')?.getClientRects().length`);
  });
});

const newDevices = `document.querySelector('[data-agents-relay] .dropdown-btn')`;

async function redrawDuringPolicyWrite(browser: Parameters<Parameters<typeof withBrowser>[0]>[0], url: string) {
  const { navigate, evaluate, send } = browser;
  const wait = async (expression: string) => { for (let i = 0; i < 200; i++) { if (await evaluate(expression)) return; await sleep(30); } assert.fail(expression); };
  await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 1100, deviceScaleFactor: 1, mobile: false });
  // CI saw Settings remount after the person chose a policy, but before the panel received the write.
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
    const real = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      if (String(input).endsWith('/relay/settings') && init?.method === 'POST') {
        await new Promise(resolve => { window.releaseRelaySettings = resolve; });
      }
      return real(input, init);
    };
  })()` });
  await navigate(`${url}settings/?module=bundled%3Aagents`, `!!document.querySelector('[data-agents-section]')`);
  await selectCloudflare(evaluate, wait);
  await wait(`!!document.querySelector('[data-agents-relay="ready"]') && !!document.querySelector('[aria-label="Key storage"]:not(:disabled)')`);
  await evaluate(`${newDevices}.click()`);
  await wait(`[...document.querySelectorAll('[role=option]')].some(o => o.textContent.includes('Stop now'))`);
  await evaluate(`[...document.querySelectorAll('[role=option]')].find(o => o.textContent.includes('Stop now')).click()`);
  await wait(`typeof window.releaseRelaySettings === 'function'`);
  // The AI section stays through a redraw of the page, so the redraw is read from the page's own count of them.
  const redraws = `import('/state/panel-store.ts').then(store => store.panelStore.settingsContent.getSnapshot().epoch)`;
  await evaluate(`${redraws}.then(epoch => {
    window.previousRedraw = epoch;
    document.querySelector('#settings-nav [aria-current="true"]').click();
  })`);
  await wait(`${redraws}.then(epoch => epoch > window.previousRedraw && !!document.querySelector('[data-agents-relay="ready"]'))`);
  return { wait, release: () => evaluate(`window.releaseRelaySettings()`) };
}

// Intent: the follow-up to the CI remount failure asks to disable only the pending setting, and keep its last saved value visible.
test('a New devices change (Stop now) survives a Settings redraw and the relay follows it', options, async t => {
  const { server, relay } = await fixture(t);
  await withBrowser(async browser => {
    const { evaluate } = browser, { wait, release } = await redrawDuringPolicyWrite(browser, server.url);
    const controls = await evaluate(`({ policyDisabled: ${newDevices}.disabled, policy: ${newDevices}.innerText.trim(), relayDisabled: document.querySelector('[aria-label="Packaged apps relay"]').disabled, storageDisabled: document.querySelector('[aria-label="Key storage"]').disabled })`);
    assert.deepEqual(controls, { policyDisabled: true, policy: 'Accepting for 24 h more', relayDisabled: false, storageDisabled: false });
    t.diagnostic(JSON.stringify(controls));
    await release();
    await wait(`!${newDevices}.disabled && /Not accepting/.test(${newDevices}.textContent)`);
    const station = (await standInDevice({ app: 'shop', name: 'Station', platform: 'station' }))(relay.address);
    assert.equal((await station.register()).state, 'waiting', 'an installed app waits once new devices are stopped');
  });
});

// Intent: the follow-up asks that a write refused after the original Settings view is gone still shows its failure.
test('a refused New devices change reports the failure after a Settings redraw', options, async t => {
  const { server, relay } = await fixture(t, { refuseSettings: true });
  await withBrowser(async browser => {
    const { evaluate } = browser, { wait, release } = await redrawDuringPolicyWrite(browser, server.url);
    await release();
    const alert = `document.querySelector('[data-agents-relay] [role="alert"]')`;
    await wait(`${alert}?.textContent.includes('Cloudflare refused access to the relay.')`);
    const controls = await evaluate(`({ policyDisabled: ${newDevices}.disabled, policy: ${newDevices}.innerText.trim(), alert: ${alert}.textContent })`);
    assert.deepEqual(controls, { policyDisabled: false, policy: 'Accepting for 24 h more', alert: 'Could not save relay settings: Cloudflare refused access to the relay. Check its permissions.' });
    t.diagnostic(JSON.stringify(controls));
    const station = (await standInDevice({ app: 'shop', name: 'Station', platform: 'station' }))(relay.address);
    assert.equal((await station.register()).state, 'approved', 'the failed change did not change relay policy');
  });
});

test('Selecting Cloudflare before sign-in does not show Packaged apps', options, async t => {
  const server = await panel(t, { fetch: async () => { throw new Error('this test reaches no service'); } });
  await withBrowser(async ({ navigate, evaluate, send }) => {
    const wait = async (expression: string) => { for (let i = 0; i < 200; i++) { if (await evaluate(expression)) return; await sleep(30); } assert.fail(expression); };
    await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 1100, deviceScaleFactor: 1, mobile: false });
    await navigate(`${server.url}settings/?module=bundled%3Aagents`, `!!document.querySelector('[data-agents-section]')`);
    assert.equal(await evaluate(`!!document.querySelector('[data-agents-relay]')`), false);
    await selectCloudflare(evaluate, wait);
    await wait(`!!document.querySelector('[data-agents-storage="cloudflare"]')`);
    assert.equal(await evaluate(`!!document.querySelector('[data-agents-relay]')`), false);
    assert.deepEqual(await evaluate(`[...document.querySelectorAll('[data-agents-section] .ds-section-divider h2')].map(h => h.textContent)`), []);
  });
});
