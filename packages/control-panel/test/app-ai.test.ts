import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { AgentsCallError, type AgentsServiceV1, type AiChatCall } from '../src/agents-contract.ts';

// Intent source: the task's brief for the Agents plugin - "Apps: ai.available(), ai.chat(), ai.image() ... over the run
// link. Each app's Runtime card gets an AI tab, off by default: Allow AI, provider, model, tokens per call, calls per
// minute. Cancel calls when the run stops; count usage, never prompts."

const SECRET_PROMPT = 'prompt-text-that-must-never-be-stored-7731';
const SECRET_ANSWER = 'answer-text-that-must-never-be-stored-5519';
// The plugin cannot import core's class: it throws its own, shaped like embedded/plugins/agents/src/http.mjs.
class PluginCallError extends Error {
  status: number;
  constructor(message: string, status: number) { super(message); this.name = 'CallError'; this.status = status; }
}

const ON = { enabled: true, storage: 'this-pc' as const, provider: 'alpha', key: '', model: '', maxTokens: 64, callsPerMinute: 2 };
const SHOWROOM_KEY = 'k1a2b3c4d';

function service(log: { chats: AiChatCall[]; aborted: number; images: number; hang: boolean; keys?: Array<{ id: string; name: string }>; imageKeys?: Array<string | undefined> }): AgentsServiceV1 {
  return {
    version: 1,
    async availability() { return { available: true, providers: [{ id: 'alpha', label: 'Alpha', models: ['a-1', 'a-2'], defaultModel: 'a-1', imageModel: 'img-1', canImage: true, keys: log.keys ?? [{ id: 'default', name: 'ALPHA_STUDIO' }, { id: SHOWROOM_KEY, name: 'SHOWROOM_AI' }] }] }; },
    async chat(call, { signal, onText }) {
      log.chats.push(call);
      if (log.hang) await new Promise<void>(resolve => signal.addEventListener('abort', () => { log.aborted++; resolve(); }, { once: true }));
      if (signal.aborted) throw new AgentsCallError('stopped', 499);
      if (call.messages.some(message => message.content === 'refuse')) throw new AgentsCallError('The provider refused the key', 401);
      if (call.messages.some(message => message.content === 'plugin-refuse')) throw new PluginCallError('No model is chosen for this provider', 400);
      onText?.('answer-'); onText?.('text');
      return { text: SECRET_ANSWER, usage: { inputTokens: 3, outputTokens: 4 }, model: call.model ?? '' };
    },
    async image(call, { signal }) { log.images++; log.imageKeys?.push(call.key); if (signal.aborted) throw new Error('aborted'); return { mime: 'image/png', dataBase64: 'AAAA', usage: { inputTokens: 0, outputTokens: 0 }, model: 'img-1' }; },
  };
}

async function fixture(t: import('node:test').TestContext) {
  const f = await componentSettingsFixture(t), panel = f.server.panel as any, log = { chats: [] as AiChatCall[], aborted: 0, images: 0, hang: false };
  let agents: AgentsServiceV1 | null = service(log);
  panel.extensions.agents = () => agents;
  panel.runner.s = { ...panel.runner.state(), projectId: 'launcher', phase: 'running', startedMs: Date.now() };
  panel.previewProjection = null; panel.nativeHandPolicy = 'off'; panel.liveHands = { envelope: { runId: 'run-1' }, close() {} };
  const route = '/api/app-ai?project=launcher&run=run-1';
  const post = (body: unknown, { origin = 'https://app.local', target = route }: { origin?: string; target?: string } = {}) =>
    fetch(new URL(target, f.server.url), { method: 'POST', headers: { origin }, body: JSON.stringify(body) });
  const save = async (settings: object) => {
    const view = (await f.request('GET', '/api/projects/launcher/ai')).json;
    return f.request('PUT', '/api/projects/launcher/ai', { settings, revision: view.revision });
  };
  const saveCloud = async (settings: object) => {
    if ((await f.request('GET', '/api/projects/launcher/ai')).json.settings.storage !== 'cloudflare') await save({ ...ON, storage: 'cloudflare' });
    return save({ ...ON, ...settings, storage: 'cloudflare' });
  };
  return { f, panel, log, route, post, save, saveCloud, setAgents: (next: AgentsServiceV1 | null) => { agents = next; } };
}

test('an explicitly selected off key is refused before a request or package stamp, even if other keys are ready', async t => {
  const { f, panel, log, post, saveCloud, setAgents } = await fixture(t);
  const stub = service(log), availability = await stub.availability();
  setAgents({ ...stub, availability: async () => ({ ...availability, providers: availability.providers.map(provider => ({ ...provider, keys: provider.keys.filter(key => key.id !== SHOWROOM_KEY) })),
    disabledKeys: [{ provider: 'alpha', id: SHOWROOM_KEY, name: 'SHOWROOM_AI' }] }) });
  assert.equal((await saveCloud({ key: SHOWROOM_KEY })).status, 200);
  const view = (await f.request('GET', '/api/projects/launcher/ai')).json;
  assert.equal(view.disabledKeys[0].id, SHOWROOM_KEY);
  const refused = await post({ op: 'chat', messages: [{ role: 'user', content: 'hello' }] });
  assert.equal(refused.status, 409);
  assert.equal((await refused.json()).error, 'The key chosen for this app is switched off.');
  assert.equal(log.chats.length, 0);
  const stamp = await panel.appAi.relayStamp('launcher', 'page');
  assert.equal(stamp.config, null);
  assert.match(stamp.note, /The key chosen for this app is switched off\.?/);
  assert.equal((await f.request('GET', '/api/projects/launcher/ai')).json.settings.key, SHOWROOM_KEY);
});

test('an unchosen route resolves the same way for Run and Build without writing app settings', async t => {
  const { f, panel, log, post, save, setAgents } = await fixture(t);
  const stub = service(log), { providers } = await stub.availability();
  const stamps: unknown[] = [];
  setAgents({ ...stub, availability: async (storage = 'this-pc') => ({ available:storage === 'cloudflare', providers:storage === 'cloudflare' ? providers : [],
    storeOffers:{ 'this-pc':[], cloudflare:providers }, storeProviders:{ 'this-pc':false, cloudflare:true } }),
  relay:{ address:()=> 'https://relay.example.test', syncApp:async (_app, route)=>{ stamps.push(route); } } });
  const saved = await save({ ...ON, provider:'' });
  assert.equal(saved.status,200);
  const before = (await f.request('GET', '/api/projects/launcher/ai')).json;
  assert.equal(before.storageChosen,false);
  assert.equal((await post({op:'chat',messages:[{role:'user',content:'hi'}]})).status,200);
  assert.deepEqual([log.chats[0]?.storage,log.chats[0]?.provider,log.chats[0]?.key,log.chats[0]?.model],['cloudflare','alpha','default','a-1']);
  assert.ok((await panel.appAi.relayStamp('launcher','page')).config);
  assert.deepEqual(stamps,[{enabled:true,provider:'alpha',key:'default',model:'a-1',imageModel:'img-1',maxTokens:64,callsPerMinute:2}]);
  assert.equal((await f.request('GET', '/api/projects/launcher/ai')).json.revision,before.revision,'read, Run and Build leave the stored revision alone');
});

test('the chosen key gives Run and the relay the same default when no app model is set or its choice vanishes', async t => {
  const { f, panel, log, post, saveCloud, setAgents } = await fixture(t);
  const stub = service(log), { providers } = await stub.availability();
  const [provider] = providers, key = provider.keys.find(item => item.id === SHOWROOM_KEY)!;
  const stamped: string[] = [];
  let models = ['key-basic', 'key-chosen'];
  setAgents({ ...stub, availability: async () => ({ available: true, providers: [{ ...provider, keys: [provider.keys[0], { ...key, models, defaultModel: 'key-basic' }] }] }),
    relay: { address: () => 'https://relay.example.test', syncApp: async (_app, route) => { stamped.push(route.model); assert.equal(route.key, SHOWROOM_KEY); } } });
  const verify = async (model: string) => {
    assert.equal((await (await post({ op: 'available' })).json()).model, model);
    assert.equal((await post({ op: 'chat', messages: [{ role: 'user', content: 'hi' }] })).status, 200);
    assert.equal(log.chats.at(-1)?.model, model);
    assert.ok((await panel.appAi.relayStamp('launcher', 'page')).config);
    assert.equal(stamped.at(-1), model);
  };
  assert.equal((await saveCloud({ key: SHOWROOM_KEY, model: '', modelCleared: true, callsPerMinute: 4 })).status, 200);
  assert.equal((await f.request('GET', '/api/projects/launcher/ai')).json.settings.modelCleared, undefined);
  await verify('key-basic');
  assert.equal((await saveCloud({ key: SHOWROOM_KEY, model: 'key-chosen', callsPerMinute: 4 })).status, 200);
  await verify('key-chosen');
  models = ['key-basic'];
  await verify('key-basic');
  assert.equal((await f.request('GET', '/api/projects/launcher/ai')).json.settings.model, 'key-chosen', 'resolving a fallback never rewrites app settings');
});

test('AI is off by default and the project route offers what the plugin lists', async t => {
  const { f, post } = await fixture(t);
  const view = (await f.request('GET', '/api/projects/launcher/ai')).json;
  assert.deepEqual(view.settings, { enabled: false, storage: 'this-pc', provider: '', key: '', model: '', maxTokens: 2048, callsPerMinute: 10 });
  assert.equal(view.available, true);
  assert.deepEqual(view.providers.map((p: any) => p.id), ['alpha']);
  const response = await post({ op: 'available' });
  assert.deepEqual(await response.json(), { available: false, reason: 'AI is off for this app', images: false });
  assert.equal((await post({ op: 'chat', messages: [{ role: 'user', content: 'hi' }] })).status, 409, 'a call with AI off is refused');
});

test('settings validate their limits and refuse a stale revision', async t => {
  const { f, save } = await fixture(t);
  assert.equal((await save({ ...ON, maxTokens: 5 })).status, 400);
  assert.equal((await save({ ...ON, callsPerMinute: 0 })).status, 400);
  assert.equal((await save({ ...ON, extra: 1 })).status, 400);
  const first = await save(ON);
  assert.equal(first.status, 200);
  assert.deepEqual(first.json.settings, ON);
  const stale = await f.request('PUT', '/api/projects/launcher/ai', { settings: { ...ON, enabled: false }, revision: 'stale' });
  assert.equal(stale.status, 409, stale.json.error);
  assert.deepEqual((await f.request('GET', '/api/projects/launcher/ai')).json.settings, ON);
});

test('access needs the run scope and a managed app origin', async t => {
  const { post, route } = await fixture(t);
  assert.equal((await post({ op: 'available' }, { origin: 'https://outside.invalid' })).status, 403);
  assert.equal((await post({ op: 'available' }, { target: route.replace('run-1', 'other') })).status, 404, 'another run gets nothing');
  assert.equal((await post({ op: 'available' }, { target: '/api/app-ai?project=launcher' })).status, 404, 'a bare project id gets nothing');
  assert.equal((await post({ op: 'available' }, { target: route.replace('launcher', 'plain') })).status, 404, 'another project is outside the run');
  assert.equal((await post({ op: 'nope' })).status, 400);
  const ok = await post({ op: 'available' });
  assert.equal(ok.headers.get('access-control-allow-origin'), 'https://app.local');
});

test('with AI on a call is capped by the app\'s tokens, limited per minute and keeps no prompt or answer', async t => {
  const { f, post, save, log } = await fixture(t);
  await save(ON);
  assert.deepEqual(await (await post({ op: 'available' })).json(), { available: true, provider: 'alpha', model: 'a-1', images: true });
  const body = { op: 'chat', messages: [{ role: 'user', content: SECRET_PROMPT }], maxTokens: 9999 };
  const first = await post(body);
  assert.equal(first.status, 200);
  assert.equal((await first.json()).text, SECRET_ANSWER);
  assert.equal(log.chats[0]!.maxTokens, 64, 'the app\'s own cap wins over the larger ask');
  assert.equal(log.chats[0]!.model, 'a-1', 'an empty model means the provider default');
  assert.equal(log.chats[0]!.usageApp, 'launcher', 'usage is counted for the project id, never a prompt');
  assert.equal((await post({ ...body, maxTokens: 10 })).status, 200);
  assert.equal(log.chats[1]!.maxTokens, 10, 'a smaller ask is kept');
  const limited = await post(body);
  assert.equal(limited.status, 429);
  assert.match((await limited.json()).error, /2 AI calls per minute/);
  assert.equal(log.chats.length, 2, 'the refused call never reached the provider');
  const image = await post({ op: 'image', prompt: 'a cat' });
  assert.equal(image.status, 429, 'images share the same minute');
  const files: string[] = [];
  const walk = async (dir: string) => { for (const entry of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) { const full = path.join(dir, entry.name); if (entry.isDirectory()) await walk(full); else files.push(full); } };
  await walk(f.workspace);
  for (const file of files) { const text = await fs.readFile(file, 'utf8').catch(() => ''); assert.ok(!text.includes(SECRET_PROMPT) && !text.includes(SECRET_ANSWER), `${file} holds no prompt or answer`); }
});

test('an unusable provider answer maps to a safe status and message', async t => {
  const { post, save } = await fixture(t);
  await save({ ...ON, callsPerMinute: 50 });
  const refused = await post({ op: 'chat', messages: [{ role: 'user', content: 'refuse' }] });
  assert.equal(refused.status, 401);
  assert.equal((await refused.json()).error, 'The provider refused the key');
  assert.equal((await post({ op: 'chat', messages: [] })).status, 400);
  assert.equal((await post({ op: 'chat', messages: [{ role: 'system', content: 'x' }] })).status, 400);
  assert.equal((await post({ op: 'image', prompt: 'x', size: '5x5' })).status, 400);
});

test('a streamed chat arrives as lines of text and a final result', async t => {
  const { post, save } = await fixture(t);
  await save({ ...ON, callsPerMinute: 50 });
  const response = await post({ op: 'chat', stream: true, messages: [{ role: 'user', content: 'hi' }] });
  assert.equal(response.headers.get('content-type'), 'application/x-ndjson; charset=utf-8');
  const lines = (await response.text()).trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(lines.slice(0, 2), [{ text: 'answer-' }, { text: 'text' }]);
  assert.equal(lines[2].done, true);
  assert.equal(lines[2].result.text, SECRET_ANSWER);
});

test('an image needs a provider that makes them and returns the picture', async t => {
  const { post, save, log } = await fixture(t);
  await save({ ...ON, callsPerMinute: 50 });
  const response = await post({ op: 'image', prompt: 'a cat', size: '1024x1024' });
  assert.deepEqual(await response.json(), { mime: 'image/png', dataBase64: 'AAAA', usage: { inputTokens: 0, outputTokens: 0 }, model: 'img-1' });
  assert.equal(log.images, 1);
});

test('stopping the run cancels the provider call in flight', async t => {
  const { post, save, log, panel } = await fixture(t);
  await save({ ...ON, callsPerMinute: 50 });
  log.hang = true;
  const pending = post({ op: 'chat', messages: [{ role: 'user', content: 'wait' }] });
  for (let i = 0; i < 100 && !log.chats.length; i++) await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(log.chats.length, 1, 'the call reached the provider');
  panel.runner.s = { ...panel.runner.state(), phase: 'idle' };
  panel.runner.emit('state', panel.runner.state());
  const response = await pending;
  assert.equal(response.status, 409);
  assert.equal(log.aborted, 1, 'the provider call was cancelled');
});

test('without the plugin the call says why', async t => {
  const { post, save, setAgents } = await fixture(t);
  await save(ON);
  setAgents(null);
  const view = await (await post({ op: 'available' })).json();
  assert.equal(view.available, false);
  assert.equal(view.reason, 'The AI plugin is off or unavailable.');
});

// Intent, the owner's ask that the panel keeps its UI whole while it reloads: the AI tab has to tell "no provider is ready"
// from "the plugin cannot be asked now", so the project route marks the second.
test('the project route marks an answer given while plugin services are away, and no other', async t => {
  const { f, panel, setAgents } = await fixture(t);
  setAgents(null);
  const off = (await f.request('GET', '/api/projects/launcher/ai')).json;
  assert.deepEqual([off.available, off.reason, 'servicesAbsent' in off], [false, 'The AI plugin is off or unavailable.', false], 'a plugin that is off is not a reload');
  panel.plugins.reloadingServices = true;
  const away = (await f.request('GET', '/api/projects/launcher/ai')).json;
  assert.deepEqual([away.available, away.servicesAbsent, away.servicesRecovery, away.settings.maxTokens], [false, true, null, 2048], 'the answer says the services are away and still carries the app\'s settings');
  panel.plugins.reloadingServices = false;
  panel.servicesProblem = 'Fixture refresh failure';
  panel.servicesNeedRestart = true;
  const failed = (await f.request('GET', '/api/projects/launcher/ai')).json;
  assert.deepEqual([failed.servicesAbsent, failed.servicesRecovery], [true, 'restart']);
  panel.servicesProblem = null;
  const back = (await f.request('GET', '/api/projects/launcher/ai')).json;
  assert.equal('servicesRecovery' in back, false);
});

test('a refusal thrown by the plugin\'s own error class keeps its status and message', async t => {
  // Intent: the real plugin's refusals (rejected key, no model, rate limit) must reach the app, not "The AI call failed".
  const { post, save } = await fixture(t);
  await save({ ...ON, callsPerMinute: 50 });
  const refused = await post({ op: 'chat', messages: [{ role: 'user', content: 'plugin-refuse' }] });
  assert.equal(refused.status, 400);
  assert.equal((await refused.json()).error, 'No model is chosen for this provider');
});

test('Allow AI on with no provider chosen is refused with a reason that says to choose one', async t => {
  // Intent: the AI tab's default provider is "Choose", which the route must not treat as an answerable choice.
  const { post, save } = await fixture(t);
  await save({ ...ON, provider: '', callsPerMinute: 50 });
  const available = await (await post({ op: 'available' })).json();
  assert.equal(available.available, false);
  assert.match(available.reason, /Choose a provider/);
  const chat = await post({ op: 'chat', messages: [{ role: 'user', content: 'hi' }] });
  assert.equal(chat.status, 409);
  assert.match((await chat.json()).error, /Choose a provider/);
});

test('a build stamps the relay address and app id only when AI is on and the relay is set up, after telling the relay what the app may do', async t => {
  // Intent: the brief - packages carry only the relay address and app id; the relay learns the app's provider, model and limits first.
  const { f, panel, save, saveCloud, setAgents } = await fixture(t);
  const warning = async () => (await f.request('GET', '/api/projects/launcher/ai')).json.packagingWarning;
  const synced: Array<{ app: string; config: unknown }> = [];
  const base = service({ chats: [], aborted: 0, images: 0, hang: false });
  const withRelay = (address: string | null): AgentsServiceV1 => ({ ...base, relay: { address: () => address, syncApp: async (app, config) => { synced.push({ app, config }); } } });
  const stamp = (platform: 'station' | 'page' = 'station') => panel.appAi.relayStamp('launcher', platform);

  setAgents(withRelay('https://relay.example.test'));
  assert.deepEqual(await stamp(), { config: null, note: '' }, 'AI off: no stamp and nothing to say');
  assert.equal(await warning(), null);
  assert.deepEqual(synced, []);

  await saveCloud({ callsPerMinute: 7 });
  const on = await stamp('page');
  assert.deepEqual(on.config, { relay: 'https://relay.example.test', app: 'launcher', platform: 'page' });
  assert.equal(await warning(), null, 'the view reads configuration without probing the relay');
  assert.deepEqual(synced, [{ app: 'launcher', config: { enabled: true, provider: 'alpha', key: '', model: 'a-1', imageModel: 'img-1', maxTokens: 64, callsPerMinute: 7 } }]);

  setAgents(withRelay(null));
  const missing = await stamp();
  assert.equal(missing.config, null);
  assert.match(missing.note, /relay is not set up/);
  assert.equal(await warning(), 'relay-not-configured');

  // A local switch is never a remote revocation, even when the relay is offline.
  const fail = () => { throw new Error('must not contact the relay'); };
  const changed = await save({ ...ON, key: SHOWROOM_KEY, model: 'a-2', callsPerMinute: 7 });
  assert.deepEqual(changed.json.settings, { ...ON, provider: '', callsPerMinute: 7 });
  assert.equal(changed.json.packagingWarning, 'local-storage');
  setAgents({ ...base, relay: { address: fail, syncApp: fail } });
  assert.equal(await warning(), 'local-storage');
  for (const platform of ['station', 'page'] as const) assert.deepEqual(await stamp(platform), { config: null, note: 'This app uses keys on this PC. Choose Cloudflare in its AI tab to use AI in built apps.' });
  assert.equal(synced.length, 1);
});

test('Run presets neither keep nor apply the app\'s AI settings', async t => {
  // Intent: the AI settings belong to the app, not to the shared Runtime settings that Run presets keep and apply.
  const f = await componentSettingsFixture(t), base = '/api/projects/launcher/';
  const call = async (method: string, route: string, body?: unknown) => { const r = await f.request(method, route, body); assert.equal(r.status, 200, JSON.stringify(r.json)); return r.json; };
  const saveAi = async (settings: object) => call('PUT', `${base}ai`, { settings, revision: (await call('GET', `${base}ai`)).revision });
  const whenSaved = { enabled: false, storage: 'this-pc', provider: '', key: '', model: '', maxTokens: 512, callsPerMinute: 3 };
  const later = { enabled: false, storage: 'this-pc', provider: '', key: '', model: '', maxTokens: 4096, callsPerMinute: 30 };
  await saveAi(whenSaved);
  const before = await call('GET', `${base}portable-run`);
  const edited = await call('PUT', `${base}portable-run`, { action: 'write', platform: before.platform, revision: before.workingRevision, values: { general: { fullscreen: true } } });
  await call('PUT', '/api/portable-presets', { platform: before.platform, revision: before.libraryRevision, edit: { action: 'add', name: 'Saved with AI', values: edited.values } });
  const listed = await call('GET', `${base}portable-run`), preset = listed.presets.find((entry: { name: string }) => entry.name === 'Saved with AI');
  assert.deepEqual(preset.values, { general: { fullscreen: true } }, 'the preset keeps the Run values alone');
  await saveAi(later);
  const applied = await call('PUT', `${base}portable-run`, { action: 'apply', platform: listed.platform, revision: listed.workingRevision, presetId: preset.id, libraryRevision: listed.libraryRevision });
  assert.deepEqual(applied.choice, { kind: 'preset', id: preset.id, name: 'Saved with AI' });
  assert.deepEqual((await call('GET', `${base}ai`)).settings, later, 'applying the preset leaves the AI settings as they are');
  await call('PUT', `${base}portable-run`, { action: 'clear', platform: listed.platform, revision: applied.workingRevision });
  assert.deepEqual((await call('GET', `${base}ai`)).settings, later, 'resetting the Run values leaves the AI settings as they are');
});

// Intent: "create and use a specific provider key for a specific app" - the app's chosen key goes with its calls and its packages.
test('an app that chose a key sends it on its calls and to the relay; Provider default sends none', async t => {
  const { post, saveCloud, log, panel, setAgents } = await fixture(t);
  log.imageKeys = [];
  await saveCloud({ key: SHOWROOM_KEY, callsPerMinute: 50 });
  assert.equal((await post({ op: 'chat', messages: [{ role: 'user', content: 'hi' }] })).status, 200);
  assert.equal((await post({ op: 'image', prompt: 'a cat' })).status, 200);
  assert.equal(log.chats[0]!.key, SHOWROOM_KEY);
  assert.equal(log.chats[0]!.storage, 'cloudflare');
  assert.deepEqual(log.imageKeys, [SHOWROOM_KEY]);
  const synced: unknown[] = [];
  setAgents({ ...service(log), relay: { address: () => 'https://relay.example.test', syncApp: async (_app, config) => { synced.push(config); } } });
  await panel.appAi.relayStamp('launcher', 'station');
  assert.equal((synced[0] as { key: string }).key, SHOWROOM_KEY);

  await saveCloud({ callsPerMinute: 50 });
  await post({ op: 'chat', messages: [{ role: 'user', content: 'hi' }] });
  assert.equal('key' in log.chats[1]!, false, 'the plugin picks the provider\'s default key at the time of the call');
});

test('a chosen key that is no longer saved is refused before any call and leaves AI out of a package, saying why', async t => {
  const { post, saveCloud, log, panel, setAgents } = await fixture(t);
  await saveCloud({ key: SHOWROOM_KEY, callsPerMinute: 50 });
  log.keys = [{ id: 'default', name: 'ALPHA_STUDIO' }];
  const reason = 'The key chosen for this app is no longer saved. Choose another key in its AI settings';
  const chat = await post({ op: 'chat', messages: [{ role: 'user', content: 'hi' }] });
  assert.equal(chat.status, 409);
  assert.equal((await chat.json()).error, reason);
  assert.deepEqual(await (await post({ op: 'available' })).json(), { available: false, reason, images: false });
  assert.equal(log.chats.length, 0, 'the provider\'s default key was not spent instead');

  const synced: unknown[] = [];
  setAgents({ ...service(log), relay: { address: () => 'https://relay.example.test', syncApp: async (_app, config) => { synced.push(config); } } });
  assert.deepEqual(await panel.appAi.relayStamp('launcher', 'station'), { config: null, note: `No AI in this package: ${reason}.` });
  assert.deepEqual(synced, [], 'the relay was not told to serve the app');
});

// Intent: the plan's "settings saved before this change read as Provider default".
test('AI settings without storage use the migrated choice until the next save; an old missing key means Provider default', async t => {
  const { f, save, setAgents, log } = await fixture(t);
  let picks = 0;
  setAgents({ ...service(log), legacyChoice: async (_provider, key) => { picks++; return { storage: 'cloudflare', key }; } });
  await save({ ...ON, key: SHOWROOM_KEY });
  const files: string[] = [];
  const walk = async (dir: string) => { for (const entry of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) { const full = path.join(dir, entry.name); if (entry.isDirectory()) await walk(full); else if (entry.name === 'run-ai.json') files.push(full); } };
  await walk(f.workspace);
  assert.equal(files.length, 1);
  const document = JSON.parse(await fs.readFile(files[0]!, 'utf8'));
  delete document.key;
  delete document.storage;
  await fs.writeFile(files[0]!, JSON.stringify(document));
  assert.deepEqual((await f.request('GET', '/api/projects/launcher/ai')).json.settings, { ...ON, storage: 'cloudflare', key: '' });
  assert.equal(JSON.parse(await fs.readFile(files[0]!, 'utf8')).storage, undefined, 'old document is not rewritten just by reading');
  const chosen = await save({ ...ON, storage: 'cloudflare' });
  assert.equal(chosen.json.settings.provider, ON.provider, 'saving the inferred storage keeps the provider');
  const before = picks;
  await f.request('GET', '/api/projects/launcher/ai');
  assert.equal(picks, before, 'explicitly saved storage no longer consults migration');
});
