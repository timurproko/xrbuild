// The Agents service: provider list, key flows and the in-process AI calls behind the agents contract (version 1).
// Nothing here keeps a prompt, an answer or a key: the state file holds counts, names, model ids and test times only.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { CallError } from './http.mjs';
import { providerAdapters, providerCatalog } from './providers/index.mjs';
import { cloudflareStore, CLOUDFLARE_DEFAULTS } from './stores/cloudflare.mjs';
import { thisPcStore } from './stores/this-pc.mjs';

export class Refusal extends Error { constructor(message, status = 400) { super(message); this.name = 'Refusal'; this.status = status; } }

const EMPTY = () => ({ version: 1, storage: { selected: 'cloudflare', values: {}, cloudflare: {} }, providers: [], usage: {} });
const STORE_SETTINGS = new Set(['clientId', ...Object.keys(CLOUDFLARE_DEFAULTS)]);
const MAX_TOKENS = 32768;
const cloudflareNote = 'Keys go into your Cloudflare account\'s Secrets Store, where nobody can read them back. Apps call through your AI Gateway.';

export async function createAgents({ workspace, pluginId = 'agents', credentials = null, credentialsProblem = '', fetch: fetchImpl = globalThis.fetch, listen, now = Date.now, timeoutMs }) {
  const file = path.join(workspace, 'config', 'plugins', pluginId, 'state.json');
  let data = await load();
  let saving = Promise.resolve(), lock = Promise.resolve(), closed = false;
  const inflight = new Set();

  async function load() {
    try {
      const json = JSON.parse(await fs.readFile(file, 'utf8'));
      return json?.version === 1 ? { ...EMPTY(), ...json, storage: { ...EMPTY().storage, ...json.storage } } : EMPTY();
    } catch (error) {
      if (error.code === 'ENOENT') return EMPTY();
      throw new Refusal('The Agents settings file is unreadable. Fix or delete it, then reload.', 409);
    }
  }
  /** Atomic: a crash leaves the old file or the new one, never half of it. */
  function save() {
    const run = saving.catch(() => {}).then(async () => {
      await fs.mkdir(path.dirname(file), { recursive: true });
      const temporary = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
      await fs.writeFile(temporary, JSON.stringify(data, null, 2));
      await fs.rename(temporary, file);
    });
    saving = run;
    return run;
  }
  /** One state-changing operation at a time, so a slow key test cannot interleave with a remove. */
  function exclusive(work) {
    const run = lock.then(work, work);
    lock = run.catch(() => {});
    return run;
  }

  const persist = { read: () => data.storage.cloudflare ?? {}, write: facts => { data.storage.cloudflare = facts; return save(); } };
  const thisPc = thisPcStore({ credentials, problem: credentials ? '' : credentialsProblem });
  const cloudflare = credentials ? cloudflareStore({ credentials, fetch: fetchImpl, persist, values: () => data.storage.values, listen, now, timeoutMs }) : null;
  const stores = [cloudflare ?? unavailableCloudflare(credentialsProblem), thisPc];
  await cloudflare?.init();
  const selectedStore = () => stores.find(store => store.id === data.storage.selected) ?? stores[0];
  /** Providers a gateway cannot front (a custom server) keep their key in Credential Manager whatever store is chosen. */
  const storeFor = adapter => adapter.gatewaySlug || selectedStore() === thisPc ? selectedStore() : thisPc;

  function unavailableCloudflare(problem) {
    return { id: 'cloudflare', label: 'Cloudflare', note: cloudflareNote, fields: [], describe: () => ({ state: 'unavailable', problem: problem || 'Cloudflare sign-in needs Windows Credential Manager.' }) };
  }

  const month = () => new Date(now()).toISOString().slice(0, 7);
  const entryOf = id => data.providers.find(entry => entry.id === id);
  const adapterOf = id => providerAdapters.get(id) ?? (() => { throw new Refusal('Unknown provider', 404); })();
  const tokens = id => data.usage[month()]?.providers?.[id] ?? 0;

  function storageState() {
    const store = selectedStore(), view = store.describe(), keys = (store.fields ?? []).map(field => field.key);
    return { selected: store.id, options: stores.map(({ id, label, note }) => ({ id, label, note })), ...view,
      ...(store.fields?.length ? { fields: store.fields, values: Object.fromEntries(keys.map(key => [key, data.storage.values[key] ?? ''])) } : {}) };
  }
  function providerState(entry) {
    const adapter = adapterOf(entry.id), view = storeFor(adapter).describe();
    const saved = entry.key.state === 'saved';
    return { id: entry.id, label: adapter.label, enabled: entry.enabled,
      key: { state: entry.key.state, ...(saved && adapter.keyPrefix ? { hint: `${adapter.keyPrefix}…` } : {}), ...(entry.key.testedAt ? { testedAt: entry.key.testedAt } : {}), ...(entry.key.problem ? { problem: entry.key.problem } : {}) },
      tokensMonth: tokens(entry.id), models: entry.models, defaultModel: entry.defaultModel, imageModel: entry.imageModel || adapter.defaultImageModel, canImage: adapter.canImage,
      ready: entry.enabled && saved && view.state === 'ready', ...(adapter.fields ? { fields: adapter.fields, values: entry.values } : {}) };
  }
  const state = () => ({ version: 1, storage: storageState(), catalog: providerCatalog(), providers: data.providers.map(providerState) });

  function checkValues(adapter, values) {
    const out = {};
    for (const field of adapter.fields ?? []) {
      const value = String(values?.[field.key] ?? '').trim();
      if (field.required && !value) throw new Refusal(`${field.label} is required.`);
      if (field.key === 'baseUrl' && value && !/^https?:\/\/[^\s/]+/i.test(value)) throw new Refusal('Enter an address that starts with http:// or https://.');
      out[field.key] = value.slice(0, 300);
    }
    return out;
  }
  const requireStoreReady = adapter => {
    const view = storeFor(adapter).describe();
    if (view.state !== 'ready') throw new Refusal(view.state === 'signed-out' || view.state === 'signing-in' ? 'Sign in to Cloudflare first.' : view.problem || 'The key store is not ready.', 409);
  };
  const callOptions = signal => ({ fetch: fetchImpl, signal });
  const failureOf = error => ({ ok: false, problem: error instanceof CallError ? error.problem : 'The key could not be tested.', ...(error?.status ? { status: error.status } : {}) });

  async function testDirect(entry, key) {
    const adapter = adapterOf(entry.id);
    const signal = AbortSignal.timeout(20_000);
    try { return { ok: true, models: await adapter.listModels({ key, headers: {} }, entry.values, callOptions(signal)) }; }
    catch (error) { if (error instanceof CallError) return failureOf(error); throw error; }
  }
  async function testSaved(entry) {
    const adapter = adapterOf(entry.id), store = storeFor(adapter);
    let route;
    try { route = await store.route(adapter, entry.id, entry); } catch (error) { if (error instanceof CallError) return failureOf(error); throw error; }
    if (!route) return { ok: false, problem: 'No key is saved.' };
    try { return { ok: true, models: await adapter.listModels(route, entry.values, callOptions(AbortSignal.timeout(20_000))) }; }
    catch (error) { if (error instanceof CallError) return failureOf(error); throw error; }
  }
  function acceptModels(entry, models) {
    entry.models = models;
    if (entry.defaultModel && !models.includes(entry.defaultModel)) entry.defaultModel = '';
    if (!entry.defaultModel && models.length === 1) entry.defaultModel = models[0];
    if (entry.imageModel && models.length && !models.includes(entry.imageModel)) entry.imageModel = '';
  }

  async function clearKeys() {
    for (const entry of data.providers) {
      if (entry.key.state === 'saved') await storeFor(adapterOf(entry.id)).removeKey?.(entry.id, entry, adapterOf(entry.id)).catch(() => {});
      entry.key = { state: 'none' }; entry.models = [];
    }
  }

  const operations = {
    state: async () => state(),
    'storage/select': async ({ id }) => {
      if (!stores.some(store => store.id === id)) throw new Refusal('Unknown key storage', 404);
      if (id !== data.storage.selected) {
        // Cloudflare never returns a saved key, so keys cannot move between stores; they are entered again.
        await clearKeys();
        data.storage.selected = id; await save();
      }
    },
    'storage/sign-in': async () => {
      if (!cloudflare || selectedStore() !== cloudflare) throw new Refusal('This key storage has no sign-in.', 409);
      try { await cloudflare.signIn(); } catch (error) { if (error instanceof CallError) throw new Refusal(error.message, error.status === 502 ? 502 : 409); throw error; }
    },
    'storage/sign-out': async () => { if (cloudflare && selectedStore() === cloudflare) { await clearKeys(); await cloudflare.signOut(); await save(); } },
    'storage/update': async ({ values }) => {
      if (!values || typeof values !== 'object') throw new Refusal('Values are required.');
      for (const [key, value] of Object.entries(values)) {
        if (!STORE_SETTINGS.has(key) || typeof value !== 'string' || value.length > 300) throw new Refusal(`Setting ${key} is not accepted.`);
        data.storage.values[key] = value.trim();
      }
      await save();
    },
    'provider/add': async ({ id, values }) => {
      const adapter = adapterOf(id);
      if (entryOf(id)) throw new Refusal(`${adapter.label} is already added.`, 409);
      data.providers.push({ id, enabled: true, defaultModel: '', imageModel: '', models: [], values: checkValues(adapter, values), key: { state: 'none' } });
      await save();
    },
    'provider/remove': async ({ id }) => {
      const entry = entryOf(id); if (!entry) throw new Refusal('That provider is not added.', 404);
      if (entry.key.state === 'saved') await storeFor(adapterOf(id)).removeKey?.(id, entry, adapterOf(id)).catch(() => {});
      data.providers = data.providers.filter(item => item !== entry); await save();
    },
    'provider/update': async ({ id, enabled, defaultModel, imageModel, values }) => {
      const entry = entryOf(id); if (!entry) throw new Refusal('That provider is not added.', 404);
      const adapter = adapterOf(id);
      if (enabled !== undefined) { if (typeof enabled !== 'boolean') throw new Refusal('enabled must be true or false.'); entry.enabled = enabled; }
      for (const [name, value] of [['defaultModel', defaultModel], ['imageModel', imageModel]]) {
        if (value === undefined) continue;
        if (typeof value !== 'string' || value.length > 200) throw new Refusal(`${name} must be a model id.`);
        entry[name] = value;
      }
      if (values !== undefined) entry.values = checkValues(adapter, values);
      await save();
    },
    'key/test': async ({ id, key }) => {
      const entry = entryOf(id); if (!entry) throw new Refusal('That provider is not added.', 404);
      if (key !== undefined && (typeof key !== 'string' || !key.trim())) throw new Refusal('Enter a key.');
      if (key !== undefined) return { result: await testDirect(entry, key.trim()) };
      const result = await testSaved(entry);
      entry.key = result.ok ? { state: 'saved', testedAt: new Date(now()).toISOString() } : { state: 'saved', ...(entry.key.testedAt ? { testedAt: entry.key.testedAt } : {}), problem: result.problem };
      if (result.ok) acceptModels(entry, result.models);
      await save();
      return { result };
    },
    'key/save': async ({ id, key }) => {
      const entry = entryOf(id); if (!entry) throw new Refusal('That provider is not added.', 404);
      if (typeof key !== 'string' || !key.trim() || key.length > 4096) throw new Refusal('Enter a key.');
      const adapter = adapterOf(id), secret = key.trim();
      requireStoreReady(adapter);
      // The provider must accept the key before anything is written, so a failed Replace leaves the old key in place.
      const result = await testDirect(entry, secret);
      if (!result.ok) return { result };
      await storeFor(adapter).saveKey(id, secret, entry, adapter);
      entry.key = { state: 'saved', testedAt: new Date(now()).toISOString() };
      acceptModels(entry, result.models);
      await save();
      return { result };
    },
    'key/remove': async ({ id }) => {
      const entry = entryOf(id); if (!entry) throw new Refusal('That provider is not added.', 404);
      await storeFor(adapterOf(id)).removeKey?.(id, entry, adapterOf(id));
      entry.key = { state: 'none' }; entry.models = []; await save();
    },
  };

  async function request(action, method, body) {
    if (closed) throw new Refusal('Agents is closed', 409);
    const get = action === 'state';
    if (!Object.hasOwn(operations, action)) throw new Refusal('Agents operation is unavailable', 404);
    if (get !== (method === 'GET')) throw new Refusal('Method not allowed', 405);
    const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
    if (get) return operations.state();
    const out = await exclusive(() => operations[action](input));
    return { ...state(), ...(out?.result ? { result: out.result } : {}) };
  }

  // ---- in-process calls ----
  /** A failed bookkeeping write must not discard an answer the provider already charged for. */
  async function recordUsage(call, provider, usage) {
    const bucket = data.usage[month()] ??= { providers: {}, apps: {} };
    const total = (usage?.inputTokens ?? 0) + (usage?.outputTokens ?? 0);
    bucket.providers[provider] = (bucket.providers[provider] ?? 0) + total;
    bucket.apps[call.usageApp] = (bucket.apps[call.usageApp] ?? 0) + total;
    await save().catch(() => {});
  }
  async function begin(call, signal) {
    if (closed) throw new CallError('Agents is closed', 409);
    const entry = entryOf(call.provider);
    if (!entry || !providerAdapters.has(call.provider)) throw new CallError('That provider is not added.', 404);
    if (typeof call.usageApp !== 'string' || !call.usageApp) throw new CallError('A call needs a usage name.', 400);
    const adapter = adapterOf(call.provider), store = storeFor(adapter);
    if (!entry.enabled) throw new CallError(`${adapter.label} is switched off.`, 409);
    if (entry.key.state !== 'saved' || store.describe().state !== 'ready') throw new CallError(`${adapter.label} has no usable key.`, 409);
    const route = await store.route(adapter, entry.id, entry);
    if (!route) throw new CallError(`${adapter.label} has no usable key.`, 409);
    const controller = new AbortController(), stop = () => controller.abort(), done = () => { inflight.delete(controller); signal.removeEventListener('abort', stop); };
    inflight.add(controller); signal.addEventListener('abort', stop, { once: true });
    if (signal.aborted) controller.abort();
    return { entry, adapter, route, controller, done };
  }
  const checkTokens = maxTokens => { if (!Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > MAX_TOKENS) throw new CallError('maxTokens is out of range.', 400); };

  const agents = {
    version: 1,
    async availability() {
      const providers = data.providers.map(providerState).filter(entry => entry.ready)
        .map(({ id, label, models, defaultModel, imageModel, canImage }) => ({ id, label, models, defaultModel, imageModel, canImage }));
      return providers.length ? { available: true, providers } : { available: false, reason: 'No AI provider is ready. Add a key in Settings > Agents.', providers };
    },
    async chat(call, { signal, onText }) {
      checkTokens(call.maxTokens);
      if (!Array.isArray(call.messages) || !call.messages.length) throw new CallError('A chat needs at least one message.', 400);
      const run = await begin(call, signal);
      try {
        const model = call.model || run.entry.defaultModel;
        if (!model) throw new CallError('Choose a model for this provider in Settings > Agents.', 409);
        const result = await run.adapter.chat(run.route, run.entry.values, { ...call, model }, { fetch: fetchImpl, signal: run.controller.signal, onText });
        await recordUsage(call, run.entry.id, result.usage);
        return result;
      } finally { run.done(); }
    },
    async image(call, { signal }) {
      const run = await begin(call, signal);
      try {
        if (!run.adapter.canImage) throw new CallError(`${run.adapter.label} cannot make pictures.`, 400);
        if (typeof call.prompt !== 'string' || !call.prompt.trim()) throw new CallError('A picture needs a prompt.', 400);
        const model = call.model || run.entry.imageModel || run.adapter.defaultImageModel;
        const result = await run.adapter.image(run.route, run.entry.values, { ...call, model }, { fetch: fetchImpl, signal: run.controller.signal });
        await recordUsage(call, run.entry.id, result.usage);
        return result;
      } finally { run.done(); }
    },
  };

  return {
    request, agents,
    busy: () => inflight.size > 0,
    async close() { closed = true; for (const controller of inflight) controller.abort(); await saving.catch(() => {}); },
  };
}
