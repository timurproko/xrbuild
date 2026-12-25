import assert from 'node:assert/strict';
import { test } from 'node:test';
import { aiDocument, appAiConfig, createRelayChannel, deviceIdOf, signingString, webCryptoPass, type PassStore } from '../src/relay-client.ts';
import { createAi } from '../src/ai-client.ts';
// @ts-expect-error the relay is plain JavaScript in the embedded Agents plugin
import { startLocalRelay } from '../../../embedded/plugins/agents/relay/local.mjs';
// @ts-expect-error see above
import { signingString as relaySigningString, deviceIdOf as relayDeviceIdOf } from '../../../embedded/plugins/agents/relay/protocol.mjs';

// Intent source: the task's brief - "Every call is signed over body, time and a nonce", "packages carry only the relay
// address and app id", and a device registers on first open. The relay here is the real one over memory storage.

async function memoryPass(): Promise<PassStore> {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']) as CryptoKeyPair;
  return {
    async publicKey() { const jwk = await crypto.subtle.exportKey('jwk', pair.publicKey); return { kty: 'EC', crv: 'P-256', x: jwk.x!, y: jwk.y! }; },
    async sign(bytes) { return new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey, bytes)); },
  };
}
const ADMIN = 'admin-DISTINCT-4d8e1b7a90c3f526';
const gateway = (async () => new Response(JSON.stringify({ model: 'gpt-4o-mini', choices: [{ message: { content: 'Hello' } }], usage: { prompt_tokens: 3, completion_tokens: 2 } }), { status: 200, headers: { 'content-type': 'application/json' } })) as unknown as typeof fetch;

async function relayFor(t: { after(run: () => unknown): void }, platform: 'station' | 'page' = 'station') {
  const relay = await startLocalRelay({ env: { ADMIN_TOKEN: ADMIN, GATEWAY_BASE: 'http://127.0.0.1:1/v1/a/g', GATEWAY_TOKEN: 'gateway-DISTINCT-77ab' }, fetch: gateway });
  t.after(() => relay.close());
  const admin = (path: string, method: string, body?: unknown) => fetch(`${relay.address}/admin${path}`, { method, headers: { authorization: `Bearer ${ADMIN}` }, ...(body ? { body: JSON.stringify(body) } : {}) }).then(response => response.json());
  await admin('/apps/planet', 'PUT', { enabled: true, provider: 'openai', model: 'gpt-4o-mini', imageModel: '', maxTokens: 256, callsPerMinute: 5 });
  return { relay, admin, config: { relay: relay.address, app: 'planet', platform } };
}

test('the client signs the exact string the relay verifies, and the device id is the relay\'s', async () => {
  const pass = await memoryPass(), key = await pass.publicKey();
  assert.equal(await deviceIdOf(key), await relayDeviceIdOf(key));
  const input = { method: 'post', path: '/v1/ai', app: 'planet', device: 'd'.repeat(32), time: 1_700_000_000_000, nonce: 'n'.repeat(22), body: '{"op":"available"}' };
  assert.equal(await signingString(input), await relaySigningString(input));
});

test('a packaged app registers on first use, is approved, and gets answers through ai.chat', async t => {
  const { config, admin } = await relayFor(t), ai = createAi({ relay: config as never, pass: await memoryPass() });
  assert.deepEqual(await ai.available(), { available: true, provider: 'openai', model: 'gpt-4o-mini', images: true });
  const answer = await ai.chat({ prompt: 'Hi' });
  assert.equal(answer.text, 'Hello');
  const { devices } = await admin('/state', 'GET');
  assert.equal(devices.length, 1);
  assert.equal(devices[0].state, 'approved');
  assert.equal(devices[0].tokensMonth, 5);
});

test('a published page waits for Allow and ai.available says why, with the code the person sees in Settings', async t => {
  const { config, admin } = await relayFor(t, 'page'), ai = createAi({ relay: config as never, pass: await memoryPass() });
  const before = await ai.available();
  assert.equal(before.available, false);
  const { devices } = await admin('/state', 'GET');
  assert.equal(devices[0].state, 'waiting');
  assert.match(before.reason!, new RegExp(devices[0].code));
  await assert.rejects(ai.chat({ prompt: 'Hi' }), /waiting for approval/);
  await admin(`/devices/${devices[0].id}/allow`, 'POST');
  assert.equal((await ai.chat({ prompt: 'Hi' })).text, 'Hello');
});

test('the same pass is the same device across channels, and a copied call is refused', async t => {
  const { relay, config, admin } = await relayFor(t), pass = await memoryPass();
  const first = createRelayChannel(config as never, { pass }), second = createRelayChannel(config as never, { pass });
  await first.register(); await second.register();
  assert.equal((await admin('/state', 'GET')).devices.length, 1);
  const captured: Request[] = [];
  const spy = (async (url: string, init: RequestInit) => { captured.push(new Request(url, init)); return fetch(url, init); }) as unknown as typeof fetch;
  await createRelayChannel(config as never, { pass, fetch: spy }).call({ op: 'available' });
  const last = captured.at(-1)!;
  const replay = await fetch(`${relay.address}/v1/ai`, { method: 'POST', headers: last.headers, body: '{"op":"available"}' });
  assert.equal(replay.status, 401);
});

test('the pass lives in IndexedDB as a key that cannot be exported', async () => {
  const stored = new Map<string, unknown>();
  const store = { put: (value: unknown, key: string) => { stored.set(key, value); return done(undefined); }, get: (key: string) => done(stored.get(key)) };
  function done<T>(result: T) { const request = { result, onsuccess: null as null | (() => void), onerror: null as null | (() => void) }; queueMicrotask(() => request.onsuccess?.()); return request; }
  const database = { transaction: () => ({ objectStore: () => store }), close() {}, createObjectStore() {} };
  const factory = { open: () => { const request = { result: database, onupgradeneeded: null as null | (() => void), onsuccess: null as null | (() => void), onerror: null }; queueMicrotask(() => { request.onupgradeneeded?.(); request.onsuccess?.(); }); return request; } } as unknown as IDBFactory;
  const pass = webCryptoPass({ indexedDB: factory });
  const key = await pass.publicKey();
  assert.equal(key.crv, 'P-256');
  const saved = stored.get('pass') as CryptoKeyPair;
  assert.equal(saved.privateKey.extractable, false);
  await assert.rejects(crypto.subtle.exportKey('jwk', saved.privateKey));
  assert.equal((await pass.sign(new Uint8Array([1, 2, 3]))).length, 64);
});

test('the build stamp carries the relay address, app id and platform and nothing else; a stamp from elsewhere is ignored', () => {
  const html = aiDocument('<html><head><title>x</title></head></html>', { relay: 'https://relay.example.workers.dev', app: 'planet', platform: 'headset', name: 'ignored' } as never);
  assert.match(html, /__APP_AI__=\{"relay":"https:\/\/relay\.example\.workers\.dev","app":"planet","platform":"headset"\}/);
  assert.equal(aiDocument(html, undefined), '<html><head><title>x</title></head></html>');
  assert.equal(aiDocument(aiDocument(html, { relay: 'https://other.example', app: 'p', platform: 'page' }), { relay: 'https://other.example', app: 'p', platform: 'page' }).split('__APP_AI__').length, 2);
  assert.equal(appAiConfig({ relay: 'http://evil.example', app: 'planet', platform: 'page' }), null);
  assert.equal(appAiConfig({ relay: 'https://relay.example', app: 'planet', platform: 'robot' }), null);
  assert.deepEqual(appAiConfig({ relay: 'https://relay.example/', app: 'planet', platform: 'page' }), { relay: 'https://relay.example', app: 'planet', platform: 'page' });
});
