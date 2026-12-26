// Intent: the captain's brief - Add key saves only once the provider accepts it; Replace keeps the old key until the new one
// passes; keys never reach settings files, pages, logs or jobs; usage is counted, never prompts; the extension hosts the contract.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createAgents } from '../src/service.mjs';
import { fakeCredentials, GOOD_KEY, OTHER_KEY, json, openAiServer, rewrite, tempFolder } from './standin.mjs';

const BAD_KEY = 'sk-test-WRONG-0123456789abcdef';
const keyTarget = 'xr-build/agents/key/openai';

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
  return async (action, body, method = 'POST') => agents.request(action, method, body);
}

const provider = answer => answer.providers.find(entry => entry.id === 'openai');

test('Add key: a rejected key is not saved, an accepted one is, with its models and test time', async t => {
  const { call, credentials } = await setup(t);
  const rejected = await call('key/save', { id: 'openai', key: BAD_KEY });
  assert.equal(rejected.result.ok, false);
  assert.match(rejected.result.problem, /401 Unauthorized/);
  assert.equal(provider(rejected).key.state, 'none');
  assert.equal(credentials.map.size, 0);

  const accepted = await call('key/save', { id: 'openai', key: GOOD_KEY });
  assert.equal(accepted.result.ok, true);
  assert.deepEqual(provider(accepted).models, ['gpt-4o', 'gpt-4o-mini', 'gpt-image-1']);
  assert.equal(provider(accepted).key.state, 'saved');
  assert.equal(provider(accepted).key.testedAt, '2026-12-24T12:00:00.000Z');
  assert.equal(provider(accepted).key.hint, 'sk-…');
  assert.equal(provider(accepted).ready, true);
  assert.equal(credentials.map.get(keyTarget), GOOD_KEY);
});

test('Replace key keeps the old key when the new one fails and swaps it when it passes', async t => {
  const { call, credentials, server, agents } = await setup(t);
  await call('key/save', { id: 'openai', key: GOOD_KEY });
  const failed = await call('key/save', { id: 'openai', key: BAD_KEY });
  assert.equal(failed.result.ok, false);
  assert.equal(provider(failed).key.state, 'saved');
  assert.equal(credentials.map.get(keyTarget), GOOD_KEY);
  await call('key/save', { id: 'openai', key: OTHER_KEY });
  assert.equal(credentials.map.get(keyTarget), OTHER_KEY);
  await call('provider/update', { id: 'openai', defaultModel: 'gpt-4o-mini' });
  await agents.agents.chat({ provider: 'openai', maxTokens: 10, usageApp: 'a', messages: [{ role: 'user', content: 'Hi' }] }, { signal: new AbortController().signal });
  const chat = server.requests.findLast(request => request.path.endsWith('/chat/completions'));
  assert.equal(chat.bearer, OTHER_KEY, 'the next call uses the replacement key, not the old one');
});

test('Test re-checks the saved key and records the time; a typed key is tested without saving', async t => {
  const { call, credentials, revoked } = await setup(t);
  const typed = await call('key/test', { id: 'openai', key: GOOD_KEY });
  assert.equal(typed.result.ok, true);
  assert.equal(provider(typed).key.state, 'none');
  assert.equal(credentials.map.size, 0);
  await call('key/save', { id: 'openai', key: GOOD_KEY });
  revoked.on = true;
  const stale = await call('key/test', { id: 'openai' });
  assert.equal(stale.result.ok, false);
  assert.match(provider(stale).key.problem, /401/);
  assert.equal(provider(stale).key.state, 'saved');
});

test('no key appears in any answer, the settings file, the credential-free folder or the console', async t => {
  const { call, stateFile, workspace, agents } = await setup(t);
  const logged = [];
  for (const name of ['log', 'error', 'warn', 'info']) t.mock.method(console, name, (...args) => logged.push(args.join(' ')));
  const answers = [await call('key/save', { id: 'openai', key: BAD_KEY }), await call('key/save', { id: 'openai', key: GOOD_KEY }), await call('key/test', { id: 'openai' }), await call('state', undefined, 'GET')];
  await agents.agents.chat({ provider: 'openai', model: 'gpt-4o-mini', maxTokens: 50, usageApp: 'planet', messages: [{ role: 'user', content: 'private prompt about GOOD' }] }, { signal: new AbortController().signal });
  await call('key/remove', { id: 'openai' });
  const files = [];
  for (const entry of await fs.readdir(workspace, { recursive: true, withFileTypes: true })) if (entry.isFile()) files.push(await fs.readFile(path.join(entry.parentPath, entry.name), 'utf8'));
  const everything = JSON.stringify(answers) + files.join('\n') + logged.join('\n');
  for (const secret of [GOOD_KEY, BAD_KEY]) assert.ok(!everything.includes(secret), 'a key leaked');
  assert.ok(!everything.includes('private prompt'), 'a prompt was kept');
  assert.ok((await fs.readFile(stateFile, 'utf8')).includes('"openai"'));
});

test('calls count tokens per provider and per app each month, and keep no prompt or answer', async t => {
  const { call, stateFile, agents } = await setup(t);
  await call('key/save', { id: 'openai', key: GOOD_KEY });
  await call('provider/update', { id: 'openai', defaultModel: 'gpt-4o-mini' });
  const result = await agents.agents.chat({ provider: 'openai', maxTokens: 50, usageApp: 'planet', messages: [{ role: 'user', content: 'Hi' }] }, { signal: new AbortController().signal });
  assert.equal(result.text, 'Hello');
  await agents.agents.image({ provider: 'openai', prompt: 'A sphere', usageApp: 'planet' }, { signal: new AbortController().signal });
  const shown = await call('state', undefined, 'GET');
  assert.equal(provider(shown).tokensMonth, 13 + 1005);
  const saved = JSON.parse(await fs.readFile(stateFile, 'utf8'));
  assert.deepEqual(saved.usage['2026-12'], { providers: { openai: 1018 }, apps: { planet: 1018 } });
  assert.ok(!(await fs.readFile(stateFile, 'utf8')).includes('Hello'));
});

test('availability lists only providers that are on and have a key; a call without a ready provider is refused', async t => {
  const { call, agents } = await setup(t);
  assert.equal((await agents.agents.availability()).available, false);
  await assert.rejects(agents.agents.chat({ provider: 'openai', maxTokens: 10, usageApp: 'a', messages: [{ role: 'user', content: 'x' }] }, { signal: new AbortController().signal }), /no usable key/);
  // The control panel recognises the plugin's refusals by this name and an integer status (see its app AI route).
  await assert.rejects(agents.agents.chat({ provider: 'openai', maxTokens: 10, usageApp: 'a', messages: [{ role: 'user', content: 'x' }] }, { signal: new AbortController().signal }), error => error.name === 'CallError' && Number.isInteger(error.status));
  await call('key/save', { id: 'openai', key: GOOD_KEY });
  const open = await agents.agents.availability();
  assert.deepEqual(open.providers.map(entry => [entry.id, entry.canImage]), [['openai', true]]);
  await call('provider/update', { id: 'openai', enabled: false });
  assert.equal((await agents.agents.availability()).available, false);
});

test('a call without a chosen model asks for one instead of guessing', async t => {
  const { call, agents } = await setup(t);
  await call('key/save', { id: 'openai', key: GOOD_KEY });
  await assert.rejects(agents.agents.chat({ provider: 'openai', maxTokens: 10, usageApp: 'a', messages: [{ role: 'user', content: 'x' }] }, { signal: new AbortController().signal }), /Choose a model/);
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
  assert.equal(shown.storage.leaving.removesKeys, false, 'the leave answer also works while signed out of Cloudflare');
  await assert.rejects(call('key/save', { id: 'openai', key: GOOD_KEY }), /Sign in to Cloudflare first/);
});

// Intent: a build without an OAuth client says so in one line instead of offering a sign-in that cannot work.
test('a build without an OAuth client shows Cloudflare as unavailable and refuses sign-in', async t => {
  const call = await withoutClient(t);
  const shown = await call('storage/select', { id: 'cloudflare' });
  assert.equal(shown.storage.state, 'unavailable');
  assert.equal(shown.storage.problem, 'Cloudflare sign-in is not set up in this version of XR Build.');
  await assert.rejects(call('storage/sign-in', {}), /not set up/);
});

test('moving from This PC to Cloudflare keeps the keys on this PC until the sign-in, and removing one then clears it from this PC', async t => {
  const { call, credentials } = await setup(t);
  await call('key/save', { id: 'openai', key: GOOD_KEY });
  const switched = await call('storage/select', { id: 'cloudflare' });
  assert.equal(switched.storage.selected, 'cloudflare');
  assert.equal(provider(switched).key.state, 'saved');
  assert.equal(provider(switched).ready, false);
  assert.match(switched.storage.notice, /move to Cloudflare once you sign in/);
  assert.equal(credentials.map.get(keyTarget), GOOD_KEY);
  await call('key/remove', { id: 'openai' });
  assert.equal(credentials.map.has(keyTarget), false);
});

test('leaving Cloudflare with nothing saved there removes nothing, and keys waiting on This PC stay', async t => {
  const { call, credentials } = await setup(t);
  await call('storage/select', { id: 'cloudflare' });
  const idle = await call('storage/select', { id: 'this-pc' });
  assert.equal(idle.storage.notice, undefined, 'nothing was saved, so nothing was removed');
  await call('key/save', { id: 'openai', key: GOOD_KEY });
  await call('storage/select', { id: 'cloudflare' });
  const back = await call('storage/select', { id: 'this-pc' });
  assert.equal(provider(back).key.state, 'saved', 'keys still waiting on this PC were never in Cloudflare');
  assert.equal(credentials.map.get(keyTarget), GOOD_KEY);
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

test('a saved key is read from Credential Manager once, not for every call', async t => {
  const { call, credentials, agents } = await setup(t);
  await call('key/save', { id: 'openai', key: GOOD_KEY });
  await call('provider/update', { id: 'openai', defaultModel: 'gpt-4o-mini' });
  let reads = 0; const read = credentials.get; credentials.get = async target => { reads++; return read(target); };
  const chat = () => agents.agents.chat({ provider: 'openai', maxTokens: 20, usageApp: 'a', messages: [{ role: 'user', content: 'Hi' }] }, { signal: new AbortController().signal });
  await chat(); await chat();
  assert.equal(reads, 0, 'the key saved in this run is already in memory');
  await call('key/save', { id: 'openai', key: OTHER_KEY });
  await chat();
  assert.equal(reads, 0);
  await call('key/remove', { id: 'openai' });
  await assert.rejects(chat(), /no usable key/);
});

test('the extension hosts the contract: browser entry, request, agents service and a refusal as a panel error', async t => {
  const workspace = await tempFolder(t, 'agents-ext');
  t.after(() => fs.rm(workspace, { recursive: true, force: true }));
  const pluginApi = process.env.XRB_PLUGIN_API;
  const { createPanelExtension } = await import(pathToFileURL(path.resolve(import.meta.dirname, '../server.mjs')).href);
  const extension = await createPanelExtension({ version: 1, pluginApi, workspace, plugin: { id: 'agents' }, signal: new AbortController().signal, agentsTesting: { credentials: fakeCredentials() } });
  t.after(() => extension.close());
  assert.deepEqual(extension.browser, { entry: 'browser.mjs', files: ['browser.mjs'] });
  assert.equal(extension.agents.version, 1);
  const shown = await extension.request('state', 'GET', null);
  assert.deepEqual(shown.storage.options.map(entry => entry.id), ['cloudflare', 'this-pc']);
  await assert.rejects(extension.request('provider/remove', 'POST', { id: 'openai' }), error => error.status === 404 && /not added/.test(error.message));
});
