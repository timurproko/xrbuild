// The Agents service: provider list, key flows and the in-process AI calls behind the agents contract (version 1).
// Nothing here keeps a prompt, an answer or a key: the state file holds counts, names, model ids and test times only.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { CallError } from './http.mjs';
import { providerAdapters, providerCatalog } from './providers/index.mjs';
import { createRelay, RELAY_FIELDS } from './relay.mjs';
import { cloudflareStore } from './stores/cloudflare.mjs';
import { thisPcStore } from './stores/this-pc.mjs';

export class Refusal extends Error { constructor(message, status = 400) { super(message); this.name = 'Refusal'; this.status = status; } }

const EMPTY = () => ({ version: 1, storage: { selected: '', values: {}, cloudflare: {} }, providers: [], usage: {} });
const MAX_TOKENS = 32768;
const cloudflareNote = 'Keys go into your Cloudflare account\'s Secrets Store, where nobody can read them back. Apps call through your AI Gateway.';

/** `endpoints` (Cloudflare's addresses and callback port) is a test seam: no setting or request can change where sign-in and keys are sent. */
export async function createAgents({ workspace, pluginId = 'agents', credentials = null, credentialsProblem = '', fetch: fetchImpl = globalThis.fetch, listen, now = Date.now, timeoutMs, endpoints, relayLink = null }) {
  const file = path.join(workspace, 'config', 'plugins', pluginId, 'state.json');
  let data = await load();
  let saving = Promise.resolve(), lock = Promise.resolve(), closed = false, moves = 0;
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
  const cloudflare = credentials ? cloudflareStore({ credentials, fetch: fetchImpl, persist, endpoints, listen, now, timeoutMs, onSignedIn: () => scheduleMove() }) : null;
  const relay = createRelay({ credentials, fetch: fetchImpl, cloudflare, selectedIsCloudflare: () => data.storage.selected === 'cloudflare', data, save, now, link: relayLink });
  const stores = [cloudflare ?? unavailableCloudflare(credentialsProblem), thisPc];
  // Reading the saved sign-in starts PowerShell; the plugin must not wait for it to load, so each operation waits instead.
  const booted = (cloudflare?.init() ?? Promise.resolve()).then(() => { if (data.storage.moveFromThisPc) scheduleMove(); });
  const selectedStore = () => stores.find(store => store.id === data.storage.selected) ?? stores[0];
  const storeFor = () => selectedStore();

  function unavailableCloudflare(problem) {
    return { id: 'cloudflare', label: 'Cloudflare', note: cloudflareNote, fields: [], describe: () => ({ state: 'unavailable', problem: problem || 'Cloudflare sign-in needs Windows Credential Manager.' }) };
  }

  const month = () => new Date(now()).toISOString().slice(0, 7);
  const entryOf = id => data.providers.find(entry => entry.id === id);
  const adapterOf = id => providerAdapters.get(id) ?? (() => { throw new Refusal('Unknown provider', 404); })();
  const tokens = id => data.usage[month()]?.providers?.[id] ?? 0;

  function storageState() {
    const options = stores.map(({ id, label, note }) => ({ id, label, note }));
    if (!data.storage.selected) return { selected: '', options, state: 'signed-out' };
    const store = selectedStore(), view = store.describe(), keys = (store.fields ?? []).map(field => field.key);
    const leaving = leavingView();
    return { selected: store.id, options, ...view, ...(data.storage.notice ? { notice: data.storage.notice } : {}), ...(leaving ? { leaving } : {}), ...(data.storage.moveFromThisPc && view.state === 'ready' && moves > 0 ? { moving: true } : {}),
      ...(store.fields?.length ? { fields: store.fields, values: Object.fromEntries(keys.map(key => [key, data.storage.values[key] ?? ''])) } : {}) };
  }
  const usesCloudKey = () => selectedStore() === cloudflare && !data.storage.moveFromThisPc;
  const keyOf = entry => {
    if (!usesCloudKey() || entry.key.state !== 'saved') return entry.key;
    const cloud = cloudflare.keyMetadata(entry.id);
    if (!cloud) return { state: 'none' };
    const { testedAt, problem } = entry.key;
    return { state: 'saved', testedAt, problem, ...cloud };
  };
  function providerState(entry) {
    const adapter = adapterOf(entry.id), view = storeFor().describe(), key = keyOf(entry);
    const saved = key.state === 'saved';
    return { id: entry.id, label: adapter.label, enabled: entry.enabled,
      key: { state: key.state, ...(key.name ? { name: key.name } : {}), ...(key.createdAt ? { createdAt: key.createdAt } : {}), ...(saved && adapter.keyPrefix ? { hint: `${adapter.keyPrefix}…` } : {}), ...(key.testedAt ? { testedAt: key.testedAt } : {}), ...(key.problem ? { problem: key.problem } : {}) },
      tokensMonth: tokens(entry.id), models: entry.models, defaultModel: entry.defaultModel, imageModel: entry.imageModel || adapter.defaultImageModel, canImage: adapter.canImage,
      imageModels: adapter.imageModels(entry.models), ready: entry.enabled && saved && view.state === 'ready' && !data.storage.moveFromThisPc };
  }
  const state = () => ({ version: 1, storage: storageState(), catalog: providerCatalog(), providers: data.providers.map(providerState), relay: relay.describe() });

  const requireStoreReady = () => {
    if (!data.storage.selected) throw new Refusal('Select a key storage provider first.', 409);
    const view = storeFor().describe();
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
    const adapter = adapterOf(entry.id), store = storeFor();
    let route;
    try { route = await store.route(adapter, entry.id, entry); } catch (error) { if (error instanceof CallError) return failureOf(error); throw error; }
    if (!route) return { ok: false, problem: 'No key is saved.' };
    try { return { ok: true, models: await adapter.listModels(route, entry.values, callOptions(AbortSignal.timeout(20_000))) }; }
    catch (error) {
      if (!(error instanceof CallError)) throw error;
      await checkFailedCloudCall(store, entry, error, true);
      return failureOf(error);
    }
  }
  function acceptModels(entry, models) {
    entry.models = models;
    if (entry.defaultModel && !models.includes(entry.defaultModel)) entry.defaultModel = '';
    if (!entry.defaultModel && models.length === 1) entry.defaultModel = models[0];
    if (entry.imageModel && models.length && !models.includes(entry.imageModel)) entry.imageModel = '';
  }

  /** Takes a key out of the stores that hold something for it; a failed delete in the account throws, so the record stays and nothing looks removed. */
  async function forget(entry) {
    const onThisPc = entry.key.state === 'saved' && (data.storage.moveFromThisPc || selectedStore() === thisPc);
    if (onThisPc) await thisPc.removeKey(entry.id).catch(() => {});
    if (selectedStore() !== cloudflare || !cloudflare.holds(entry.id)) return;
    try { await cloudflare.removeKey(entry.id); }
    catch (error) { if (error instanceof CallError) throw new Refusal(error.message, error.status === 409 ? 409 : 503); throw error; }
  }
  const holdsKeys = () => !!cloudflare?.holdsKeys();
  const cloudflareReady = () => !!cloudflare && cloudflare.describe().state === 'ready';
  const canReconcile = () => usesCloudKey() && cloudflareReady();
  async function refreshCloudKeys(entries = data.providers) {
    if (!canReconcile()) return;
    const changed = await Promise.all(entries.map(async entry => {
      if (entryOf(entry.id) !== entry) return false;
      await cloudflare.reconcileKey(entry.id);
      if (entry.key.state !== 'saved' || cloudflare.holdsConfig(entry.id)) return false;
      entry.key = { state: 'none' };
      return true;
    }));
    if (changed.some(Boolean)) await save();
  }
  async function checkFailedCloudCall(store, entry, error, locked = false) {
    if (store !== cloudflare || !canReconcile() || !(error instanceof CallError)) return;
    const possibleMissing = [401, 403, 404].includes(error.upstreamStatus) ||
      /\b(secret|key|provider config(?:uration)?)\b/i.test(error.message) && /\b(not found|missing|deleted|does not exist|not configured)\b/i.test(error.message);
    if (!possibleMissing) return;
    const refresh = () => refreshCloudKeys([entry]);
    // A check failure must not replace the error from a call that may already have incurred usage.
    await (locked ? refresh() : exclusive(refresh)).catch(() => {});
  }
  /** What leaving the selected store would do, worked out from the same facts the leave itself uses. */
  function leavingView() {
    if (selectedStore().id !== 'cloudflare') return undefined;
    if (!holdsKeys()) return { removesKeys: false, message: data.storage.moveFromThisPc ? 'Your keys are still on this PC, waiting to move to Cloudflare. Nothing is removed.' : 'No keys are saved in Cloudflare, so nothing is removed.' };
    if (cloudflareReady()) return { removesKeys: true, message: 'Leaving Cloudflare removes your saved keys from your Cloudflare account. You will add them again on This PC.' };
    return { removesKeys: false, message: 'Your saved keys stay in your Cloudflare account. They work again when you switch back and sign in. Add keys on This PC to use them there.' };
  }
  /** Leaving Cloudflare: signed in, its keys cannot be read back, so they are deleted there; signed out, nothing can be deleted, so they stay in the account. A key still on This PC is not Cloudflare's and stays. */
  async function leaveCloudflare() {
    const remove = cloudflareReady();
    try {
      for (const entry of data.providers) {
        if (!cloudflare.holds(entry.id)) continue;
        if (remove) await cloudflare.removeKey(entry.id).catch(error => { if (error instanceof CallError) throw new Refusal(error.message, error.status === 409 ? 409 : 503); throw error; });
        const onThisPc = await thisPc.route(adapterOf(entry.id), entry.id).catch(() => null);
        if (!onThisPc) { entry.key = { state: 'none' }; entry.models = []; }
      }
    } finally { await save(); }
    data.storage.notice = remove ? 'Keys saved in Cloudflare were removed. Add them again on This PC.' : 'Keys stay in your Cloudflare account. Switch back and sign in to use them.';
  }
  /** Moves every key still on this PC into Cloudflare once it is ready, then removes it from this PC. A provider with no key on this PC but a Cloudflare record already moved (or only ever lived there) and is left alone, so a stopped move can simply run again. */
  async function moveKeys() {
    if (!data.storage.moveFromThisPc || selectedStore() !== cloudflare || cloudflare.describe().state !== 'ready') return;
    const stop = async reason => { data.storage.notice = `Some keys could not be moved to Cloudflare yet: ${reason}`.slice(0, 240); await save(); };
    for (const entry of data.providers) {
      if (entry.key.state !== 'saved') continue;
      const adapter = adapterOf(entry.id);
      let route;
      try { route = await thisPc.route(adapter, entry.id); }
      catch { return stop('Credential Manager did not answer. Sign in again to retry.'); }
      if (!route) {
        if (!cloudflare.holdsConfig(entry.id)) { entry.key = { state: 'none' }; entry.models = []; }
        continue;
      }
      try { await cloudflare.saveKey(entry.id, route.key, entry, adapter); }
      catch (error) { return stop(error instanceof CallError ? error.message : 'try signing in again'); }
      await thisPc.removeKey(entry.id).catch(() => {});
      await save();
    }
    data.storage.moveFromThisPc = false;
    data.storage.notice = 'Keys moved to Cloudflare and removed from this PC.';
    await save();
  }

  /** Counts a move from the moment it is queued until it ends, so the page sees "moving" only while one is queued or running. */
  function scheduleMove() { moves++; return exclusive(moveKeys).catch(() => {}).finally(() => { moves--; }); }

  async function relayCall(work) {
    try { await work(); } catch (error) { if (error instanceof CallError) throw new Refusal(error.message, error.status); throw error; }
    await relay.refresh();
  }

  const operations = {
    state: async () => {
      await booted;
      await Promise.all([relay.refresh(), canReconcile() && exclusive(() => refreshCloudKeys())]);
      return state();
    },
    'storage/select': async ({ id }) => {
      if (!stores.some(store => store.id === id)) throw new Refusal('Unknown key storage', 404);
      if (id === data.storage.selected) return;
      const leaving = data.storage.selected;
      delete data.storage.notice;
      if (leaving === 'cloudflare') {
        if (holdsKeys()) await leaveCloudflare();
        for (const entry of data.providers) entry.key = keyOf(entry);
      }
      thisPc.forget();
      data.storage.selected = id;
      data.storage.moveFromThisPc = id === 'cloudflare' && data.providers.some(entry => entry.key.state === 'saved');
      // Keys left in the account while signed out are usable again once the person signs in.
      if (id === 'cloudflare') for (const entry of data.providers) if (entry.key.state === 'none' && cloudflare?.holdsConfig(entry.id)) entry.key = { state: 'saved' };
      if (data.storage.moveFromThisPc) data.storage.notice = 'Keys on this PC move to Cloudflare once you sign in.';
      await save();
      moves++; try { await moveKeys(); } finally { moves--; }
    },
    'storage/sign-in': async () => {
      if (!cloudflare || data.storage.selected !== 'cloudflare') throw new Refusal('This key storage has no sign-in.', 409);
      try { await cloudflare.signIn(); } catch (error) { if (error instanceof CallError) throw new Refusal(error.message, error.status === 502 ? 502 : 409); throw error; }
    },
    // Signing out (or cancelling a sign-in) only stops using the keys: they stay in the account for the next sign-in.
    'storage/sign-out': async () => { if (cloudflare && selectedStore() === cloudflare) await cloudflare.signOut(); },
    'storage/update': async ({ values }) => {
      if (!values || typeof values !== 'object') throw new Refusal('Values are required.');
      const accepted = new Set((selectedStore().fields ?? []).map(field => field.key)), entries = Object.entries(values);
      for (const [key, value] of entries) if (!accepted.has(key) || typeof value !== 'string' || value.length > 300) throw new Refusal(`Setting ${key} is not accepted.`);
      for (const [key, value] of entries) data.storage.values[key] = value.trim();
      await save();
    },
    // The relay needs more Cloudflare permissions than keys do, so it asks for them in its own sign-in.
    'relay/authorize': async () => {
      if (!cloudflare || selectedStore() !== cloudflare) throw new Refusal('Set Key storage to Cloudflare first.', 409);
      try { await cloudflare.signIn({ relayScopes: true }); } catch (error) { if (error instanceof CallError) throw new Refusal(error.message, error.status === 502 ? 502 : 409); throw error; }
    },
    'relay/setup': async ({ consent }) => relayCall(() => relay.setup({ consent })),
    'relay/remove': async () => relayCall(() => relay.remove()),
    'relay/settings': async ({ values }) => relayCall(() => {
      const keys = RELAY_FIELDS.map(field => field.key);
      if (!values || typeof values !== 'object' || Object.keys(values).some(key => !keys.includes(key))) throw new CallError('That relay setting is not accepted.', 400);
      return relay.settings(values);
    }),
    'relay/device': async ({ id, action }) => relayCall(() => relay.device({ id, action })),
    'provider/add': async ({ id }) => {
      if (!data.storage.selected) throw new Refusal('Select a key storage provider first.', 409);
      const adapter = adapterOf(id);
      if (entryOf(id)) throw new Refusal(`${adapter.label} is already added.`, 409);
      data.providers.push({ id, enabled: true, defaultModel: '', imageModel: '', models: [], values: {}, key: { state: 'none' } });
      await save();
    },
    'provider/remove': async ({ id }) => {
      const entry = entryOf(id); if (!entry) throw new Refusal('That provider is not added.', 404);
      await forget(entry);
      data.providers = data.providers.filter(item => item !== entry); await save();
    },
    'provider/update': async ({ id, enabled, defaultModel, imageModel }) => {
      const entry = entryOf(id); if (!entry) throw new Refusal('That provider is not added.', 404);
      if (enabled !== undefined) { if (typeof enabled !== 'boolean') throw new Refusal('enabled must be true or false.'); entry.enabled = enabled; }
      for (const [name, value] of [['defaultModel', defaultModel], ['imageModel', imageModel]]) {
        if (value === undefined) continue;
        if (typeof value !== 'string' || value.length > 200) throw new Refusal(`${name} must be a model id.`);
        entry[name] = value;
      }
      await save();
    },
    'key/test': async ({ id, key }) => {
      const entry = entryOf(id); if (!entry) throw new Refusal('That provider is not added.', 404);
      if (key !== undefined && (typeof key !== 'string' || !key.trim())) throw new Refusal('Enter a key.');
      if (key !== undefined) return { result: await testDirect(entry, key.trim()) };
      const result = await testSaved(entry);
      if (keyOf(entry).state === 'none') return { result };
      entry.key = { ...entry.key, state: 'saved', ...(result.ok ? { testedAt: new Date(now()).toISOString(), problem: undefined } : { problem: result.problem }) };
      if (result.ok) acceptModels(entry, result.models);
      await save();
      return { result };
    },
    'key/save': async ({ id, key, name }) => {
      const entry = entryOf(id); if (!entry) throw new Refusal('That provider is not added.', 404);
      if (typeof key !== 'string' || !key.trim() || key.length > 4096) throw new Refusal('Enter a key.');
      const adapter = adapterOf(id), secret = key.trim();
      requireStoreReady();
      if (name !== undefined && (typeof name !== 'string' || !name.trim() || name.trim().length > 100)) throw new Refusal('Enter a key name of up to 100 characters.');
      const previous = keyOf(entry), keyName = (previous.state === 'saved' ? previous.name : name?.trim()) || entry.key.name;
      // The provider must accept the key before anything is written, so a failed Replace leaves the old key in place.
      const result = await testDirect(entry, secret);
      if (!result.ok) return { result };
      await storeFor().saveKey(id, secret, entry, adapter, keyName);
      const testedAt = new Date(now()).toISOString();
      entry.key = { state: 'saved', testedAt, ...(keyName ? { name: keyName } : {}), ...(storeFor() === thisPc ? { createdAt: previous.createdAt ?? testedAt } : {}) };
      acceptModels(entry, result.models);
      await save();
      return { result };
    },
    'key/remove': async ({ id }) => {
      const entry = entryOf(id); if (!entry) throw new Refusal('That provider is not added.', 404);
      await forget(entry);
      entry.key = { state: 'none' }; entry.models = []; await save();
    },
  };

  async function request(action, method, body) {
    await booted;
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
    await booted;
    if (closed) throw new CallError('Agents is closed', 409);
    const entry = entryOf(call.provider);
    if (!entry || !providerAdapters.has(call.provider)) throw new CallError('That provider is not added.', 404);
    if (typeof call.usageApp !== 'string' || !call.usageApp) throw new CallError('A call needs a usage name.', 400);
    const adapter = adapterOf(call.provider), store = storeFor();
    if (!entry.enabled) throw new CallError(`${adapter.label} is switched off.`, 409);
    if (keyOf(entry).state !== 'saved' || store.describe().state !== 'ready') throw new CallError(`${adapter.label} has no usable key.`, 409);
    const route = await store.route(adapter, entry.id, entry);
    if (!route) throw new CallError(`${adapter.label} has no usable key.`, 409);
    const controller = new AbortController(), stop = () => controller.abort(), done = () => { inflight.delete(controller); signal.removeEventListener('abort', stop); };
    inflight.add(controller); signal.addEventListener('abort', stop, { once: true });
    if (signal.aborted) controller.abort();
    return { entry, adapter, store, route, controller, done };
  }
  const checkTokens = maxTokens => { if (!Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > MAX_TOKENS) throw new CallError('maxTokens is out of range.', 400); };

  const agents = {
    version: 1,
    async availability() {
      const providers = data.providers.map(providerState).filter(entry => entry.ready)
        .map(({ id, label, key, models, defaultModel, imageModel, canImage }) => ({ id, label, models, defaultModel, imageModel, canImage, keyName: key.name || `${label} key` }));
      return providers.length ? { available: true, providers } : { available: false, reason: 'No AI provider is ready; add a key in Settings > Agents.', providers };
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
      } catch (error) {
        await checkFailedCloudCall(run.store, run.entry, error);
        throw error;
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
      } catch (error) {
        await checkFailedCloudCall(run.store, run.entry, error);
        throw error;
      } finally { run.done(); }
    },
  };

  return {
    request, agents: { ...agents, relay: { address: relay.address, syncApp: (appId, config) => relay.syncApp(appId, config) } },
    busy: () => inflight.size > 0,
    async close() { closed = true; thisPc.forget(); for (const controller of inflight) controller.abort(); await saving.catch(() => {}); },
  };
}
