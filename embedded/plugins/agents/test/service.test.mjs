// Intent: the captain's brief - Add key saves only once the provider accepts it; Replace keeps the old key until the new one
// passes; keys never reach settings files, pages, logs or jobs; usage is counted, never prompts; the extension hosts the contract.
// Several named keys per provider: "i want user can add several keys so he can create and use a specific provider key for a specific app".
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createAgents } from '../src/service.mjs';
import { fakeCredentials, GOOD_KEY, OTHER_KEY, json, openAiServer, rewrite, tempFolder } from './standin.mjs';

const BAD_KEY = 'sk-test-WRONG-0123456789abcdef';
/** The keys Credential Manager holds for a provider, whatever each key's credential name. */
const onThisPc = (credentials, providerId = 'openai') => [...credentials.map].filter(([target]) => target.startsWith(`xr-build/agents/key/${providerId}`)).map(([, key]) => key);

async function setup(t) {
  const workspace = await tempFolder(t, 'agents-test');
  const revoked = { on: false };
  const server = await openAiServer((_request, res) => revoked.on && (json(res, 401, { error: { message: 'Incorrect API key provided' } }), true)), credentials = fakeCredentials();
  const now = () => Date.UTC(2026, 11, 24, 12, 0, 0);
  const agents = await createAgents({ workspace, credentials, fetch: rewrite(server), now });
  t.after(async () => { await agents.close(); await server.close(); await fs.rm(workspace, { recursive: true, force: true }); });
  const call = async (action, body, method = 'POST') => agents.request(action, method, body);
  await call('storage/select', { id: 'this-pc' });
  await call('provider/add', { id: 'openai' });
  return { agents, call, server, credentials, revoked, workspace, stateFile: path.join(workspace, 'config', 'plugins', 'agents', 'state.json') };
}

// A build with no OAuth client of its own, where Cloudflare sign-in cannot start.
async function withoutClient(t) {
  const workspace = await tempFolder(t, 'agents-no-client');
  const agents = await createAgents({ workspace, credentials: fakeCredentials(), fetch: () => { throw new Error('no request expected'); }, endpoints: { clientId: '' } });
  t.after(async () => { await agents.close(); await fs.rm(workspace, { recursive: true, force: true }); });
  return (action, body, method = 'POST') => method === 'GET' ? agents.request('state/cloudflare', method) : agents.request(action, method, { ...body, storage: 'cloudflare' });
}

const provider = answer => answer.providers.find(entry => entry.id === 'openai');

test('an old cleared default is filled from saved models without contacting a provider', async t => {
  const { agents, call, workspace, stateFile, credentials } = await setup(t);
  await call('key/save', { id: 'openai', key: GOOD_KEY });
  await agents.close();
  const state = JSON.parse(await fs.readFile(stateFile, 'utf8'));
  const entry = state.stores['this-pc'].providers[0];
  entry.models = entry.keys[0].models;
  delete entry.keys[0].models;
  delete entry.defaultModelAutomatic;
  entry.defaultModel = ''; entry.defaultModelCleared = true;
  await fs.writeFile(stateFile, JSON.stringify(state));
  let requests = 0;
  const open = () => createAgents({ workspace, credentials, fetch: () => { requests++; throw Error('Must stay offline'); } });
  const restarted = await open(); t.after(() => restarted.close());
  assert.equal(provider(await restarted.request('state', 'GET')).defaultModel, 'gpt-4o-mini');
  assert.equal((await restarted.agents.availability()).providers[0].defaultModel, 'gpt-4o-mini');
  const migrated = await fs.readFile(stateFile, 'utf8');
  assert.equal(JSON.parse(migrated).stores['this-pc'].providers[0].defaultModel, 'gpt-4o-mini');
  assert.doesNotMatch(migrated, /defaultModelCleared/);
  const again = await open(); t.after(() => again.close());
  assert.equal(provider(await again.request('state', 'GET')).defaultModel, 'gpt-4o-mini');
  assert.equal(await fs.readFile(stateFile, 'utf8'), migrated);
  assert.equal(requests, 0);
});

test('Add key: a rejected key is not saved, an accepted one is, with its models and test time', async t => {
  const { call, credentials } = await setup(t);
  const rejected = await call('key/save', { id: 'openai', key: BAD_KEY });
  assert.equal(rejected.result.ok, false);
  assert.match(rejected.result.problem, /401 Unauthorized/);
  assert.deepEqual(provider(rejected).keys, []);
  assert.equal(credentials.map.size, 0);

  const accepted = await call('key/save', { id: 'openai', key: GOOD_KEY });
  assert.equal(accepted.result.ok, true);
  assert.deepEqual(provider(accepted).models, ['gpt-4o', 'gpt-4o-mini']);
  assert.deepEqual(provider(accepted).imageModels, ['gpt-image-1']);
  assert.equal(provider(accepted).keys.length, 1);
  assert.equal(provider(accepted).keys[0].testedAt, '2026-12-24T12:00:00.000Z');
  assert.equal(provider(accepted).keys[0].hint, 'sk-…');
  assert.equal(provider(accepted).ready, true);
  assert.deepEqual(onThisPc(credentials), [GOOD_KEY]);
});

test('Replace key keeps the old key when the new one fails and swaps it when it passes', async t => {
  const { call, credentials, server, agents } = await setup(t);
  const keyId = provider(await call('key/save', { id: 'openai', key: GOOD_KEY, name: 'SHOWROOM_AI' })).keys[0].id;
  const failed = await call('key/save', { id: 'openai', key: BAD_KEY, keyId });
  assert.equal(failed.result.ok, false);
  assert.deepEqual(provider(failed).keys.map(key => key.id), [keyId]);
  assert.deepEqual(onThisPc(credentials), [GOOD_KEY]);
  const replaced = await call('key/save', { id: 'openai', key: OTHER_KEY, keyId });
  assert.deepEqual(provider(replaced).keys.map(({ id, name }) => [id, name]), [[keyId, 'SHOWROOM_AI']], 'Replace keeps the key, its id and its name');
  assert.deepEqual(onThisPc(credentials), [OTHER_KEY]);
  await call('provider/update', { id: 'openai', defaultModel: 'gpt-4o-mini' });
  await agents.agents.chat({ provider: 'openai', maxTokens: 10, usageApp: 'a', messages: [{ role: 'user', content: 'Hi' }] }, { signal: new AbortController().signal });
  const chat = server.requests.findLast(request => request.path.endsWith('/chat/completions'));
  assert.equal(chat.bearer, OTHER_KEY, 'the next call uses the replacement key, not the old one');
});

test('Test re-checks the saved key and records the time; a typed key is tested without saving', async t => {
  const { call, credentials, revoked } = await setup(t);
  const typed = await call('key/test', { id: 'openai', key: GOOD_KEY });
  assert.equal(typed.result.ok, true);
  assert.deepEqual(provider(typed).keys, []);
  assert.equal(credentials.map.size, 0);
  const keyId = provider(await call('key/save', { id: 'openai', key: GOOD_KEY })).keys[0].id;
  revoked.on = true;
  const stale = await call('key/test', { id: 'openai', keyId });
  assert.equal(stale.result.ok, false);
  assert.match(provider(stale).keys[0].problem, /401/);
  assert.equal(provider(stale).keys.length, 1);
});

test('no key appears in any answer, the settings file, the credential-free folder or the console', async t => {
  const { call, stateFile, workspace, agents } = await setup(t);
  const logged = [];
  for (const name of ['log', 'error', 'warn', 'info']) t.mock.method(console, name, (...args) => logged.push(args.join(' ')));
  const answers = [await call('key/save', { id: 'openai', key: BAD_KEY }), await call('key/save', { id: 'openai', key: GOOD_KEY }), await call('key/test', { id: 'openai' }), await call('state', undefined, 'GET')];
  await agents.agents.chat({ provider: 'openai', model: 'gpt-4o-mini', maxTokens: 50, usageApp: 'planet', messages: [{ role: 'user', content: 'private prompt about GOOD' }] }, { signal: new AbortController().signal });
  await call('key/remove', { id: 'openai', keyId: provider(answers[1]).keys[0].id });
  const files = [];
  for (const entry of await fs.readdir(workspace, { recursive: true, withFileTypes: true })) if (entry.isFile()) files.push(await fs.readFile(path.join(entry.parentPath, entry.name), 'utf8'));
  const everything = JSON.stringify(answers) + files.join('\n') + logged.join('\n');
  for (const secret of [GOOD_KEY, BAD_KEY]) assert.ok(!everything.includes(secret), 'a key leaked');
  assert.ok(!everything.includes('private prompt'), 'a prompt was kept');
  assert.ok((await fs.readFile(stateFile, 'utf8')).includes('"openai"'));
});

test('calls count tokens per provider, per key and per app each month, and keep no prompt or answer', async t => {
  const { call, stateFile, agents } = await setup(t);
  const keyId = provider(await call('key/save', { id: 'openai', key: GOOD_KEY })).keys[0].id;
  await call('provider/update', { id: 'openai', defaultModel: 'gpt-4o-mini' });
  const result = await agents.agents.chat({ provider: 'openai', maxTokens: 50, usageApp: 'planet', messages: [{ role: 'user', content: 'Hi' }] }, { signal: new AbortController().signal });
  assert.equal(result.text, 'Hello');
  await agents.agents.image({ provider: 'openai', prompt: 'A sphere', usageApp: 'planet' }, { signal: new AbortController().signal });
  const shown = await call('state', undefined, 'GET');
  assert.equal(provider(shown).tokensMonth, 13 + 1005);
  assert.equal(provider(shown).keys[0].tokensMonth, 13 + 1005);
  const saved = JSON.parse(await fs.readFile(stateFile, 'utf8'));
  assert.deepEqual(saved.stores['this-pc'].usage['2026-12'], { providers: { openai: 1018 }, apps: { planet: 1018 }, keys: { [`openai:${keyId}`]: 1018 } });
  assert.ok(!(await fs.readFile(stateFile, 'utf8')).includes('Hello'));
});

test('availability lists only providers that are on and have a key; a call without a ready provider is refused', async t => {
  const { call, agents } = await setup(t);
  assert.equal((await agents.agents.availability()).available, false);
  await assert.rejects(agents.agents.chat({ provider: 'openai', maxTokens: 10, usageApp: 'a', messages: [{ role: 'user', content: 'x' }] }, { signal: new AbortController().signal }), /no usable key/);
  // The control panel recognises the plugin's refusals by this name and an integer status (see its app AI route).
  await assert.rejects(agents.agents.chat({ provider: 'openai', maxTokens: 10, usageApp: 'a', messages: [{ role: 'user', content: 'x' }] }, { signal: new AbortController().signal }), error => error.name === 'CallError' && Number.isInteger(error.status));
  const saved = await call('key/save', { id: 'openai', key: GOOD_KEY });
  const open = await agents.agents.availability();
  assert.deepEqual(open.providers.map(entry => [entry.id, entry.canImage]), [['openai', true]]);
  await call('key/update', { id: 'openai', keyId: provider(saved).keys[0].id, enabled: false });
  assert.equal((await agents.agents.availability()).available, false);
});

test('switches persist per key, change the default and refuse a specifically chosen off key', async t => {
  const { call, agents, server, stateFile, credentials, workspace } = await setup(t);
  await call('key/save', { id: 'openai', name: 'First', key: GOOD_KEY });
  const saved = await call('key/save', { id: 'openai', name: 'Second', key: OTHER_KEY });
  const [first, second] = provider(saved).keys.map(key => key.id);
  const flip = (keyId, enabled) => call('key/update', { id: 'openai', keyId, enabled });
  const chat = key => agents.agents.chat({ provider: 'openai', key, model: 'gpt-4o-mini', maxTokens: 10, usageApp: 'a', messages: [{ role: 'user', content: 'Hi' }] }, { signal: new AbortController().signal });
  const changed = await flip(first, false);
  assert.deepEqual(provider(changed).keys.map(({ enabled }) => enabled), [false, true]);
  assert.equal(onThisPc(credentials).length, 2, 'switching off does not delete a credential');
  const shown = await agents.agents.availability();
  assert.deepEqual(shown.providers[0].keys.map(({ id }) => id), [second]);
  assert.deepEqual(shown.disabledKeys, [{ provider: 'openai', id: first, name: 'First' }]);
  await assert.rejects(chat(first), /^CallError: The key chosen for this app is switched off\.$/);
  assert.equal((await call('key/test', { id: 'openai', keyId: first })).result.status, 409);
  await chat();
  assert.ok(server.requests.findLast(request => request.path.endsWith('/chat/completions')).bearer === OTHER_KEY, 'the default uses only the first enabled key');
  await flip(second, false);
  assert.equal((await agents.agents.availability()).available, false);
  await assert.rejects(chat(), /no usable key/);
  assert.deepEqual(JSON.parse(await fs.readFile(stateFile, 'utf8')).stores['this-pc'].providers[0].keys.map(key => key.enabled), [false, false]);
  const reopened = await createAgents({ workspace, credentials });
  try { assert.equal((await reopened.agents.availability()).available, false); } finally { await reopened.close(); }
  await flip(first, true);
  assert.deepEqual((await agents.agents.availability()).providers[0].keys.map(({ id }) => id), [first]);
});

test('an old off provider migrates all saved keys off, with credential names, display names and ids intact', async t => {
  const { call, server, stateFile, workspace, credentials } = await setup(t);
  await call('key/save', { id: 'openai', name: 'First', key: GOOD_KEY });
  await call('key/save', { id: 'openai', name: 'Second', key: OTHER_KEY });
  const state = JSON.parse(await fs.readFile(stateFile, 'utf8')), entry = state.stores['this-pc'].providers[0];
  const names = entry.keys.map(key => [key.id, key.name]);
  entry.enabled = false; for (const key of entry.keys) delete key.enabled;
  await fs.writeFile(stateFile, JSON.stringify({ version: 1, storage: { selected: 'this-pc' }, providers: [entry] }));
  const reopened = await createAgents({ workspace, credentials, fetch: rewrite(server) });
  try {
    const shown = provider(await reopened.request('state', 'GET'));
    assert.deepEqual(shown.keys.map(key => [key.id, key.name]), names);
    assert.deepEqual(shown.keys.map(key => key.enabled), [false, false]);
    assert.equal((await reopened.agents.availability()).available, false);
    await reopened.request('key/update', 'POST', { id: 'openai', keyId: shown.keys[0].id, enabled: true });
    const migrated = JSON.parse(await fs.readFile(stateFile, 'utf8')).stores['this-pc'].providers[0];
    assert.equal(Object.hasOwn(migrated, 'enabled'), false);
    assert.deepEqual(migrated.keys.map(key => key.enabled), [true, false]);
    assert.equal(onThisPc(credentials).length, 2);
  } finally { await reopened.close(); }
});

test('disabling a local key aborts its in-flight call without sending keys to the relay', async t => {
  const workspace = await tempFolder(t, 'agents-key-disable');
  const upstream = await openAiServer((request, res) => request.path.endsWith('/chat/completions') ? (res.writeHead(200, { 'content-type': 'text/event-stream' }), res.write('data: {"choices":[{"delta":{"content":"a"}}]}\n\n'), true) : false);
  let relayWrites = 0;
  const relayLink = { address: 'http://relay.test', adminToken: 'fixture' }, providerFetch = rewrite(upstream);
  const agents = await createAgents({ workspace, credentials: fakeCredentials(), relayLink, fetch: (url, init) => {
    if (!String(url).startsWith(relayLink.address)) return providerFetch(url, init);
    if (init.method === 'PUT') relayWrites++;
    return Response.json({ version: 2, keys: {}, settings: { deviceCap: 10, deviceTokenBudget: 200000, appTokenBudget: 2000000, windowMs: 0 }, devices: [] });
  } });
  t.after(async () => { await agents.close(); await upstream.close(); });
  const call = (action, body) => agents.request(action, 'POST', body);
  await agents.request('state', 'GET');
  await call('storage/select', { id: 'this-pc' }); await call('provider/add', { id: 'openai' });
  const first = provider(await call('key/save', { id: 'openai', name: 'First', key: GOOD_KEY })).keys[0].id;
  const started = Promise.withResolvers();
  const pending = agents.agents.chat({ provider: 'openai', key: first, model: 'gpt-4o-mini', maxTokens: 10, usageApp: 'local', messages: [{ role: 'user', content: 'x' }] }, { signal: new AbortController().signal, onText: started.resolve });
  const refused = assert.rejects(pending, /The key chosen for this app is switched off\./);
  await started.promise;
  await call('key/update', { id: 'openai', keyId: first, enabled: false });
  await refused;
  assert.equal(agents.busy(), false);
  assert.equal(relayWrites, 0);
});

test('a call without a chosen model uses the basic tier and cannot clear it', async t => {
  const { call, agents, server } = await setup(t);
  const reply = await call('key/save', { id: 'openai', key: GOOD_KEY });
  assert.equal(provider(reply).defaultModel, 'gpt-4o-mini');
  for (const defaultModel of ['', 'gpt-image-1', 'gpt-6-luna']) await assert.rejects(call('provider/update', { id: 'openai', defaultModel }), /offered by the default key/);
  await agents.agents.chat({ provider: 'openai', maxTokens: 10, usageApp: 'a', messages: [{ role: 'user', content: 'x' }] }, { signal: new AbortController().signal });
  assert.equal(server.requests.at(-1).body.model, 'gpt-4o-mini');
});

test('stopping the caller aborts the provider request and frees the service', async t => {
  const workspace = await tempFolder(t, 'agents-abort');
  const stalled = await openAiServer((request, res) => request.path.endsWith('/chat/completions') ? (res.writeHead(200, { 'content-type': 'text/event-stream' }), res.write('data: {"choices":[{"delta":{"content":"a"}}]}\n\n'), true) : false);
  const service = await createAgents({ workspace, credentials: fakeCredentials(), fetch: rewrite(stalled) });
  t.after(async () => { await service.close(); await stalled.close(); await fs.rm(workspace, { recursive: true, force: true }); });
  for (const [action, body] of [['storage/select', { id: 'this-pc' }], ['provider/add', { id: 'openai' }], ['key/save', { id: 'openai', key: GOOD_KEY }]]) await service.request(action, 'POST', body);
  const controller = new AbortController();
  const pending = service.agents.chat({ provider: 'openai', model: 'gpt-4o-mini', maxTokens: 10, usageApp: 'a', messages: [{ role: 'user', content: 'x' }] }, { signal: controller.signal, onText: () => controller.abort() });
  await assert.rejects(pending, error => error.name === 'AbortError' || /terminated|abort/i.test(error.message));
  assert.equal(service.busy(), false);
});

// Intent: nobody types an OAuth client id; XR Build brings its own, so Cloudflare starts signed out with no field to fill in.
test('Cloudflare is signed out until the person signs in, with no client id field, and Add key waits for the store', async t => {
  const { call } = await setup(t);
  const shown = await call('storage/select', { id: 'cloudflare' });
  assert.equal(shown.storage.state, 'signed-out');
  assert.equal(shown.storage.fields, undefined, 'there is no client id field to fill in');
  assert.deepEqual(shown.providers, [], 'adding a provider locally does not add it in Cloudflare');
  await call('provider/add', { id: 'openai', storage: 'cloudflare' });
  assert.deepEqual((await call('key/save', { id: 'openai', key: GOOD_KEY, storage: 'cloudflare' })).result, { ok: false, status: 409, problem: 'Sign in to Cloudflare first.' });
});

// Intent: a build without an OAuth client says so in one line instead of offering a sign-in that cannot work.
test('a build without an OAuth client shows Cloudflare as unavailable and refuses sign-in', async t => {
  const call = await withoutClient(t);
  const shown = await call('storage/select', { id: 'cloudflare' });
  assert.equal(shown.storage.state, 'unavailable');
  assert.equal(shown.storage.problem, 'Cloudflare sign-in is not set up in this version of XR Build.');
  await assert.rejects(call('storage/sign-in', {}), /not set up/);
});

test('selecting a compatibility view does not change settings, keys or provider availability', async t => {
  const { call, agents, stateFile } = await setup(t);
  const saved = await call('key/save', { id: 'openai', key: GOOD_KEY });
  const before = await fs.readFile(stateFile, 'utf8');
  const cloud = await call('storage/select', { id: 'cloudflare' });
  assert.equal(cloud.storage.selected, 'cloudflare');
  assert.deepEqual(cloud.providers, []);
  assert.equal((await call('state', undefined, 'GET')).storage.selected, 'this-pc');
  assert.equal((await agents.agents.availability()).providers[0].keys[0].id, provider(saved).keys[0].id);
  assert.equal(await fs.readFile(stateFile, 'utf8') === before, true, 'view switch does not rewrite state');
});

test('the catalog offers OpenAI, Anthropic and Gemini and lists each one\'s picture models', async t => {
  const { call } = await setup(t);
  const added = await call('provider/add', { id: 'gemini' });
  assert.deepEqual(added.catalog.map(entry => entry.id), ['openai', 'anthropic', 'gemini']);
  await call('provider/add', { id: 'anthropic' });
  await call('key/save', { id: 'openai', key: GOOD_KEY });
  const shown = await call('state', undefined, 'GET');
  assert.deepEqual(provider(shown).imageModels, ['gpt-image-1']);
  assert.deepEqual(shown.providers.find(entry => entry.id === 'anthropic').imageModels, []);
  assert.deepEqual(shown.providers.find(entry => entry.id === 'gemini').imageModels, []);
});

// Intent: a request cannot steer the sign-in to another issuer, port or OAuth client; those come with XR Build.
test('no request can change where Cloudflare sign-in goes or which OAuth client it uses', async t => {
  const call = await withoutClient(t);
  await call('storage/select', { id: 'cloudflare' });
  await assert.rejects(call('storage/update', { values: { issuer: 'https://evil.example' } }), /not accepted/);
  await assert.rejects(call('storage/update', { values: { callbackPort: '80' } }), /not accepted/);
  await assert.rejects(call('storage/update', { values: { clientId: 'client-1' } }), /not accepted/);
  const shown = await call('state', undefined, 'GET');
  assert.equal(shown.storage.values, undefined);
  assert.equal(shown.storage.state, 'unavailable', 'the refused client id did not enable sign-in');
});

test('manual This PC refresh rereads Credential Manager and keeps all keys on a partial failure', async t => {
  const { call, credentials, server } = await setup(t);
  await call('key/save', { id: 'openai', name: 'FIRST', key: GOOD_KEY });
  await call('key/save', { id: 'openai', name: 'SECOND', key: OTHER_KEY });
  const get = credentials.get, [a, b] = [...credentials.map.keys()], wire = server.requests.length;
  credentials.map.delete(a);
  credentials.get = async target => { if (target === b) throw Error('Fixture Credential Manager unavailable'); return get(target); };
  const failed = await call('key/refresh', {});
  assert.equal(failed.refreshProblem, 'Windows Credential Manager could not be read. Your keys are unchanged.');
  assert.deepEqual(failed.providers[0].keys.map(key => key.name), ['FIRST', 'SECOND']);
  credentials.get = get;
  const done = await call('key/refresh', {});
  assert.equal(done.refreshProblem, undefined);
  assert.deepEqual(done.providers[0].keys.map(key => key.name), ['SECOND']);
  assert.equal(server.requests.length, wire, 'a reread does not test a key or call a provider');
});

test('a saved key is read from Credential Manager once, not for every call', async t => {
  const { call, credentials, agents } = await setup(t);
  const keyId = provider(await call('key/save', { id: 'openai', key: GOOD_KEY })).keys[0].id;
  await call('provider/update', { id: 'openai', defaultModel: 'gpt-4o-mini' });
  let reads = 0; const read = credentials.get; credentials.get = async target => { reads++; return read(target); };
  const chat = () => agents.agents.chat({ provider: 'openai', maxTokens: 20, usageApp: 'a', messages: [{ role: 'user', content: 'Hi' }] }, { signal: new AbortController().signal });
  await chat(); await chat();
  assert.equal(reads, 0, 'the key saved in this run is already in memory');
  await call('key/save', { id: 'openai', key: OTHER_KEY, keyId });
  await chat();
  assert.equal(reads, 0);
  await call('key/remove', { id: 'openai', keyId });
  await assert.rejects(chat(), /no usable key/);
});

test('the extension hosts the contract: browser entry, request, agents service and a refusal as a panel error', async t => {
  const workspace = await tempFolder(t, 'agents-ext');
  t.after(() => fs.rm(workspace, { recursive: true, force: true }));
  const pluginApi = process.env.XRB_PLUGIN_API;
  const { createPanelExtension } = await import(pathToFileURL(path.resolve(import.meta.dirname, '../server.mjs')).href);
  const context = { version: 1, pluginApi, workspace, plugin: { id: 'agents' }, signal: new AbortController().signal };
  await assert.rejects(createPanelExtension(context), /Restart the panel to load the updated AI storage service/);
  const extension = await createPanelExtension({ ...context, agentsTesting: { credentials: fakeCredentials() } });
  t.after(() => extension.close());
  assert.deepEqual(extension.browser, { entry: 'browser.mjs', files: ['browser.mjs'] });
  assert.equal(extension.agents.version, 1);
  const shown = await extension.request('state', 'GET', null);
  assert.equal(shown.storage.selected, 'this-pc');
  assert.deepEqual(shown.storage.options.map(({ id, label }) => [id, label]), [['this-pc', 'This PC'], ['cloudflare', 'Cloudflare']]);
  assert.equal(provider(await extension.request('provider/add', 'POST', { id: 'openai' })).id, 'openai');
  await extension.request('provider/remove', 'POST', { id: 'openai' });
  await assert.rejects(extension.request('provider/remove', 'POST', { id: 'openai' }), error => error.status === 404 && /not added/.test(error.message));
});

test('the view defaults to This PC while legacy app settings retain the old selected store', async t => {
  const cases = [
    { storage: null, want: 'this-pc' },
    { storage: { selected: '' }, want: 'this-pc' },
    { storage: { selected: '' , cloudflare: { secrets: { 'openai:default': { name: 'Existing key', id: 'existing', config: 'cfg' } } } }, want: 'cloudflare' },
    { storage: { selected: '', cloudflare: { accountId: 'existing-account' } }, want: 'cloudflare' },
    { storage: { selected: '' }, relay: { address: 'http://fixture.test' }, want: 'cloudflare' },
    { storage: { selected: 'this-pc', cloudflare: { accountId: 'existing-account' } }, want: 'this-pc' },
    { storage: { selected: 'cloudflare' }, want: 'cloudflare' },
  ];
  for (const [index, sample] of cases.entries()) {
    const workspace = await tempFolder(t, `agents-storage-default-${index}`);
    const file = path.join(workspace, 'config', 'plugins', 'agents', 'state.json');
    const seed = sample.storage ? JSON.stringify({ version: 1, storage: sample.storage, ...(sample.relay ? { relay: sample.relay } : {}), providers: [{ id: 'openai', keys: [{ id: 'default' }], models: [] }], usage: {} }) : null;
    if (seed) { await fs.mkdir(path.dirname(file), { recursive: true }); await fs.writeFile(file, seed); }
    let externalCalls = 0;
    const agents = await createAgents({ workspace, credentials: fakeCredentials(), fetch: () => { externalCalls += 1; throw new Error('not expected'); } });
    try {
      const answer = await agents.request('state', 'GET');
      assert.equal(answer.storage.selected, 'this-pc');
      assert.deepEqual(await agents.agents.legacyChoice('', ''), { storage: sample.want, key: '' });
      if (seed) assert.equal(JSON.parse(await fs.readFile(file, 'utf8')).version, 2);
      assert.equal(externalCalls, 0);
    } finally { await agents.close(); }
  }
});

test('a provider holds several named keys: each gets its own credential and row, and the first one is the default', async t => {
  const { call, credentials, agents } = await setup(t);
  await call('key/save', { id: 'openai', key: GOOD_KEY, name: 'SHOWROOM_AI' });
  const both = await call('key/save', { id: 'openai', key: OTHER_KEY, name: 'LOBBY_AI' });
  assert.equal(both.result.ok, true);
  const keys = provider(both).keys;
  assert.deepEqual(keys.map(key => key.name), ['SHOWROOM_AI', 'LOBBY_AI']);
  assert.ok(keys.every(key => /^k[0-9a-f]{12}$/.test(key.id)), 'a new key gets an id of its own');
  assert.notEqual(keys[0].id, keys[1].id);
  assert.deepEqual(onThisPc(credentials).sort(), [GOOD_KEY, OTHER_KEY].sort(), 'one credential per key');

  await call('provider/update', { id: 'openai', defaultModel: 'gpt-4o-mini' });
  await agents.agents.chat({ provider: 'openai', maxTokens: 10, usageApp: 'a', messages: [{ role: 'user', content: 'Hi' }] }, { signal: new AbortController().signal });
  const shown = await call('state', undefined, 'GET');
  assert.deepEqual(provider(shown).keys.map(key => key.tokensMonth), [13, 0], 'a call that names no key uses the first key and counts there');
});

// Intent: the cloud store's secret names are unique across providers, so a name is refused before the key is tested or stored.
test('a key name another saved key already has is refused before anything is tested or saved', async t => {
  const { call, credentials, server } = await setup(t);
  await call('provider/add', { id: 'anthropic' });
  await call('key/save', { id: 'openai', key: GOOD_KEY, name: 'SHOWROOM_AI' });
  const tests = server.requests.length;
  for (const [id, name] of [['openai', 'showroom_ai'], ['anthropic', 'SHOWROOM_AI']]) {
    assert.deepEqual((await call('key/save', { id, key: OTHER_KEY, name })).result, { ok: false, status: 409, field: 'name', problem: 'Another saved key has this name.' });
  }
  assert.equal(server.requests.length, tests, 'the provider was not asked to test the refused key');
  assert.deepEqual(onThisPc(credentials), [GOOD_KEY]);
});

test('new names use the published policy for local keys and bypass callers cannot skip validation', async t => {
  const { call, server } = await setup(t);
  const { keyNameRule } = await call('state', null, 'GET');
  const before = server.requests.length;
  for (const [name, problem] of [['a b', keyNameRule.characters], ['a\n', keyNameRule.characters], ['用', keyNameRule.characters], ['A!B', keyNameRule.characters], ['a'.repeat(101), keyNameRule.length]]) {
    assert.deepEqual((await call('key/save', { id: 'openai', key: GOOD_KEY, name })).result, { ok: false, status: 400, field: 'name', problem });
  }
  assert.equal(server.requests.length, before);
  const name = 'Ab_1-2'.padEnd(100, 'x');
  const saved = await call('key/save', { id: 'openai', key: GOOD_KEY, name });
  assert.equal(saved.result.ok, true);
  assert.equal(provider(saved).keys[0].name, name);
});

test('deleting the first of two keys keeps the other, which becomes the default', async t => {
  const { call, credentials } = await setup(t);
  const first = provider(await call('key/save', { id: 'openai', key: GOOD_KEY, name: 'SHOWROOM_AI' })).keys[0].id;
  await call('key/save', { id: 'openai', key: OTHER_KEY, name: 'LOBBY_AI' });
  const left = await call('key/remove', { id: 'openai', keyId: first });
  assert.deepEqual(provider(left).keys.map(key => key.name), ['LOBBY_AI']);
  assert.deepEqual(onThisPc(credentials), [OTHER_KEY]);
  assert.notDeepEqual(provider(left).models, [], 'the remaining key still serves the provider\'s models');
  await assert.rejects(call('key/remove', { id: 'openai', keyId: first }), error => error.status === 404);
});

// Intent: "the key saved today becomes each provider's default key" - the single-key version's settings keep working unchanged.
test('settings saved by the single-key version read as the provider\'s default key, with its credential and tokens', async t => {
  const workspace = await tempFolder(t, 'agents-single-key');
  const server = await openAiServer(), credentials = fakeCredentials();
  t.after(async () => { await server.close(); await fs.rm(workspace, { recursive: true, force: true }); });
  const stateFile = path.join(workspace, 'config', 'plugins', 'agents', 'state.json');
  await fs.mkdir(path.dirname(stateFile), { recursive: true });
  await fs.writeFile(stateFile, JSON.stringify({ version: 1, storage: { selected: 'this-pc', values: {}, cloudflare: {} },
    providers: [{ id: 'openai', enabled: true, defaultModel: 'gpt-4o-mini', imageModel: '', models: ['gpt-4o-mini'], values: {}, key: { state: 'saved', testedAt: '2026-12-01T09:00:00.000Z', name: 'SHOWROOM_AI', createdAt: '2026-12-01T09:00:00.000Z' } }],
    usage: { '2026-12': { providers: { openai: 40 }, apps: { planet: 40 } } } }));
  await credentials.set('xr-build/agents/key/openai', GOOD_KEY);
  const agents = await createAgents({ workspace, credentials, fetch: rewrite(server), now: () => Date.UTC(2026, 11, 24, 12, 0, 0) });
  t.after(() => agents.close());

  const shown = await agents.request('state', 'GET');
  assert.deepEqual(provider(shown).keys, [{ id: 'default', name: 'SHOWROOM_AI', enabled: true, createdAt: '2026-12-01T09:00:00.000Z', hint: 'sk-…', testedAt: '2026-12-01T09:00:00.000Z', tokensMonth: 40 }]);
  assert.equal(provider(shown).ready, true);
  await agents.agents.chat({ provider: 'openai', maxTokens: 10, usageApp: 'planet', messages: [{ role: 'user', content: 'Hi' }] }, { signal: new AbortController().signal });
  assert.equal(server.requests.findLast(request => request.path.endsWith('/chat/completions')).bearer, GOOD_KEY, 'the call reads the credential the single-key version saved');
  assert.deepEqual([...credentials.map.keys()], ['xr-build/agents/key/openai'], 'the credential keeps its name');
});

test('a call that names a key uses that key and counts its tokens there; a key that is not saved is refused, never replaced', async t => {
  const { call, agents, server } = await setup(t);
  await call('key/save', { id: 'openai', key: GOOD_KEY, name: 'SHOWROOM_AI' });
  const [showroom, lobby] = provider(await call('key/save', { id: 'openai', key: OTHER_KEY, name: 'LOBBY_AI' })).keys;
  const chat = key => agents.agents.chat({ provider: 'openai', key, model: 'gpt-4o-mini', maxTokens: 10, usageApp: 'lobby', messages: [{ role: 'user', content: 'Hi' }] }, { signal: new AbortController().signal });
  await chat(lobby.id);
  assert.equal(server.requests.findLast(request => request.path.endsWith('/chat/completions')).bearer, OTHER_KEY);
  assert.deepEqual(provider(await call('state', undefined, 'GET')).keys.map(key => key.tokensMonth), [0, 13]);
  assert.deepEqual((await agents.agents.availability()).providers[0].keys.map(({ id, name }) => ({ id, name })), [{ id: showroom.id, name: 'SHOWROOM_AI' }, { id: lobby.id, name: 'LOBBY_AI' }]);

  await call('key/remove', { id: 'openai', keyId: lobby.id });
  const sent = server.requests.length;
  await assert.rejects(chat(lobby.id), error => error.name === 'CallError' && error.status === 409 && /no longer saved/.test(error.message));
  await assert.rejects(chat('k00000000'), error => error.status === 409);
  assert.equal(server.requests.length, sent, 'the provider was never asked, so the remaining key was not spent');
});
