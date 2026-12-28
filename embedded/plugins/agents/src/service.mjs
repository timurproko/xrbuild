// The Agents v1 service. Only metadata and usage counts go in its state file.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { CallError, redact } from './http.mjs';
import { keyNameProblem, keyNameRule } from './key-name.mjs';
import { providerAdapters, providerCatalog } from './providers/index.mjs';
import { basicChatModel, chatModels } from './providers/chat-models.mjs';
import { createRelay, RELAY_FIELDS } from './relay.mjs';
import { cloudflareStore } from './stores/cloudflare.mjs';
import { thisPcStore } from './stores/this-pc.mjs';
import { CLOUDFLARE, THIS_PC, STORAGE_IDS, emptyState, legacyMetadata, splitLegacy } from './storage-migration.mjs';

export class Refusal extends Error { constructor(message, status = 400) { super(message); this.name = 'Refusal'; this.status = status; } }
const KEY_OFF = 'The key chosen for this app is switched off.';
const KEY_DELETED = 'This key was deleted. Add it again.';
const CLOUD_CHECK_MS = 10_000;
const KEY_CHANGES = new Set(['key/save', 'key/update', 'key/remove', 'provider/remove']);
const credentialId = key => key.credentialId ?? key.id;
const dropKey = (entry, id) => { entry.keys = entry.keys.filter(key => key.id !== id); if (!entry.keys.length) entry.models = []; };
const adapterOf = id => providerAdapters.get(id) ?? (() => { throw new Refusal('Unknown provider', 404); })();
const failureOf = error => ({ ok: false, problem: error.problem, status: error.status, ...([401, 403].includes(error.upstreamStatus) ? { field: 'key' } : {}) });
const keyRefused = (problem, status, field) => ({ result: { ok: false, problem, status, ...(field ? { field } : {}) } });

/** Network addresses, credentials and clock are test seams, not driven by settings or requests. */
export async function createAgents({ workspace, pluginId = 'agents', credentials = null, credentialsProblem = '', fetch: fetchImpl = globalThis.fetch, listen, now = Date.now, timeoutMs, endpoints, relayLink = null, relayFirstAnswerMs, relayFirstPollMs, appStorage }) {
  const file = path.join(workspace, 'config', 'plugins', pluginId, 'state.json');
  const loaded = await load();
  const data = loaded.version === 2 ? loaded : emptyState();
  const thisPc = thisPcStore({ credentials, problem: credentials ? '' : credentialsProblem });
  let saving = Promise.resolve(), lock = Promise.resolve(), migration, loadedDefaults, defaultsDirty = false, closed = false;
  const inflight = new Map();

  async function load() {
    try {
      const json = JSON.parse(await fs.readFile(file, 'utf8'));
      if (json?.version === 1) return legacyMetadata(json);
      if (json?.version === 2 && json.storage?.cloudflare && STORAGE_IDS.every(id => Array.isArray(json.stores?.[id]?.providers) && json.stores[id].usage)) return json;
      throw new Error('Unsupported settings format');
    } catch (error) {
      if (error.code === 'ENOENT') return emptyState();
      throw new Refusal('The AI plugin’s settings file is unreadable. Fix or delete it, then reload.', 409);
    }
  }
  async function write(target, value) {
    await fs.mkdir(path.dirname(target), { recursive: true });
    const temporary = `${target}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    try { await fs.writeFile(temporary, JSON.stringify(value, null, 2)); await fs.rename(temporary, target); }
    finally { await fs.rm(temporary, { force: true }).catch(() => {}); }
  }
  const save = () => saving = saving.catch(() => {}).then(() => write(file, data));
  function exclusive(work) { const result = lock.then(work, work); lock = result.catch(() => {}); return result; }

  async function migrate() {
    const migrated = await splitLegacy(loaded, async (id, key) => {
      if (!credentials) throw new Refusal('Windows Credential Manager is needed to check where the old keys are saved.', 409);
      try { return await thisPc.hasKey(id, key); }
      catch { throw new Refusal('Windows Credential Manager could not check the old keys. Try again before changing AI settings.', 409); }
    }, id => providerAdapters.has(id));
    if (closed) return;
    const backup = path.join(path.dirname(file), 'state.before-storage-split.json');
    if (!(await fs.stat(backup).then(() => true, error => { if (error.code === 'ENOENT') return false; throw error; }))) await write(backup, loaded);
    await write(file, migrated);
    Object.assign(data, migrated);
  }
  async function ready() {
    if (closed) throw new Refusal('The AI plugin is closed', 409);
    if (loaded.version === 1 && !data.legacy) await (migration ??= migrate().finally(() => { migration = undefined; }));
    await (loadedDefaults ??= exclusive(async () => {
      for (const storage of STORAGE_IDS) for (const entry of providersOf(storage)) {
        if (providerAdapters.has(entry.id) && normalizeDefault(storage, entry)) defaultsDirty = true;
      }
      if (defaultsDirty) { await save(); defaultsDirty = false; }
    }).catch(error => { loadedDefaults = undefined; throw error; }));
    await cloudflare?.init();
    if (closed) throw new Refusal('The AI plugin is closed', 409);
  }

  const persist = { read: () => data.storage.cloudflare, write: facts => { data.storage.cloudflare = facts; return save(); }, commit: exclusive };
  const cloudflare = credentials ? cloudflareStore({ credentials, fetch: fetchImpl, persist, endpoints, listen, now, timeoutMs }) : null;
  const stores = [thisPc, cloudflare ?? { id: CLOUDFLARE, label: 'Cloudflare', note: 'Keys stay in your Cloudflare account.', fields: [],
    describe: () => ({ state: 'unavailable', problem: credentialsProblem || 'Cloudflare sign-in needs Windows Credential Manager.' }) }];
  const storeFor = (id = THIS_PC) => stores.find(store => store.id === id) ?? (() => { throw new Refusal('Unknown key storage', 404); })();
  const providersOf = id => data.stores[id].providers;
  const month = () => new Date(now()).toISOString().slice(0, 7);
  const callOptions = signal => ({ signal, fetch: fetchImpl });

  function viewOf(storage, entry, key) {
    if (storage !== CLOUDFLARE) return key;
    const record = persist.read().secrets?.[`${entry.id}:${key.id}`];
    return record?.secretId && record.configId ? { ...key, name: record.name, createdAt: record.createdAt } : null;
  }
  const savedKeys = (storage, entry) => entry.keys.map(key => viewOf(storage, entry, key)).filter(Boolean);
  const activeKeys = (storage, entry) => savedKeys(storage, entry).filter(key => key.enabled !== false);
  const findKey = (storage, entry, id) => id ? savedKeys(storage, entry).find(key => key.id === id) : activeKeys(storage, entry)[0];
  const storeOptions = () => stores.map(({ id, label, note, describe }) => {
    const { state, account } = describe();
    return { id, label, note, state, ...(account ? { account } : {}) };
  });
  const modelKey = (storage, entry) => findKey(storage, entry) ?? savedKeys(storage, entry)[0];
  // Before per-key lists existed, use the stored provider list without re-testing a credential on load.
  const listedModels = (entry, key) => key?.models ?? entry.models ?? [];
  function modelChoices(entry, key) {
    const policy = adapterOf(entry.id).chatPolicy, models = chatModels(listedModels(entry, key), policy).sort();
    return { models, defaultModel: !entry.defaultModelAutomatic && models.includes(entry.defaultModel) ? entry.defaultModel : basicChatModel(listedModels(entry, key), policy) };
  }
  function normalizeDefault(storage, entry) {
    const { defaultModel } = modelChoices(entry, modelKey(storage, entry));
    const cleared = Object.hasOwn(entry, 'defaultModelCleared');
    delete entry.defaultModelCleared;
    if (entry.defaultModel === defaultModel) return cleared;
    entry.defaultModel = defaultModel;
    entry.defaultModelAutomatic = true;
    return true;
  }
  function providerState(storage, entry) {
    const adapter = adapterOf(entry.id), keys = savedKeys(storage, entry), usage = data.stores[storage].usage[month()];
    const primary = modelKey(storage, entry);
    return { id: entry.id, label: adapter.label,
      keys: keys.map(key => ({ id: key.id, name: key.name ?? '', enabled: key.enabled !== false, ...(key.createdAt ? { createdAt: key.createdAt } : {}), ...(adapter.keyPrefix ? { hint: `${adapter.keyPrefix}…` } : {}),
        ...(key.testedAt ? { testedAt: key.testedAt } : {}), ...(key.problem ? { problem: key.problem } : {}), tokensMonth: usage?.keys[`${entry.id}:${key.id}`] ?? 0 })),
      tokensMonth: usage?.providers[entry.id] ?? 0, ...modelChoices(entry, primary), imageModel: entry.imageModel || adapter.defaultImageModel, canImage: adapter.canImage,
      imageModels: adapter.imageModels(listedModels(entry, primary)), ready: keys.some(key => key.enabled !== false) && storeFor(storage).describe().state === 'ready' };
  }
  function state(storage) {
    const store = storeFor(storage), record = data.stores[storage];
    return { version: 1, storage: { selected: storage, options: storeOptions(), ...store.describe(),
      ...(store.fields?.length ? { fields: store.fields, values: record.values } : {}) },
    catalog: providerCatalog(), keyNameRule, providers: record.providers.map(entry => providerState(storage, entry)),
    ...(storage === CLOUDFLARE ? { relay: relay.describe() } : {}) };
  }

  const relay = createRelay({ credentials, fetch: fetchImpl, cloudflare, data, save, now, link: relayLink, firstAnswerMs: relayFirstAnswerMs, firstPollMs: relayFirstPollMs,
    keyIds: () => Object.fromEntries(providersOf(CLOUDFLARE).flatMap(entry => {
      const ids = activeKeys(CLOUDFLARE, entry).map(key => key.id);
      return ids.length ? [[entry.id, ids]] : [];
    })) });
  const cloudReady = () => cloudflare?.describe().state === 'ready';
  let cloudCheck = null, nextCloudCheck = 0, relayCheck = null, forceRelayCheck = false;
  function refreshRelay(force = false) {
    forceRelayCheck ||= force;
    return relayCheck ??= exclusive(() => relay.refresh(forceRelayCheck)).finally(() => { relayCheck = null; forceRelayCheck = false; });
  }
  const refusalChecks = new Map();
  async function reconcileCloudKey(entry, keyId, inventory) {
    if (!cloudReady() || !providersOf(CLOUDFLARE).includes(entry)) return false;
    const result = await cloudflare.reconcileKey(entry.id, keyId, inventory);
    if ((result.deleted || result.configGone) && entry.keys.some(key => key.id === keyId)) {
      dropKey(entry, keyId); normalizeDefault(CLOUDFLARE, entry); await save();
      return true;
    }
    return !!(result.deleted || result.configGone);
  }
  /** Opening, refocusing and using AI may share one throttled sweep. Nothing wakes up to scan keys on its own. */
  function refreshCloudKeys(force = false) {
    if (cloudCheck) return cloudCheck;
    if (!cloudReady() || (!force && now() < nextCloudCheck)) return;
    const owned = providersOf(CLOUDFLARE).flatMap(entry => {
      const ids = new Set(entry.keys.filter(key => cloudflare.holdsConfig(entry.id, key.id)).map(key => key.id));
      for (const id of cloudflare.keysOf(entry.id)) if (cloudflare.needsMissingCleanup(entry.id, id)) ids.add(id);
      return [...ids].map(id => [entry, id]);
    });
    if (!owned.length && !force) return;
    nextCloudCheck = now() + CLOUD_CHECK_MS;
    const sweep = exclusive(async () => {
      if (!cloudReady()) return false;
      const inventory = await cloudflare.reconciliationView();
      if (!inventory) return false;
      let changed = false;
      for (const [entry, id] of owned) if (await reconcileCloudKey(entry, id, inventory)) changed = true;
      if (changed) await relay.syncKeys();
      return !inventory.uncertainStatuses.size;
    });
    cloudCheck = sweep.finally(() => { cloudCheck = null; });
    return cloudCheck;
  }
  function refreshLocalKeys() {
    return exclusive(async () => {
      if (thisPc.describe().state !== 'ready') return false;
      const keys = providersOf(THIS_PC).flatMap(entry => entry.keys.map(key => ({ entry, key })));
      const present = [];
      try {
        // Bound Credential Manager calls: the Windows backend launches a command for each read.
        for (let at = 0; at < keys.length; at += 4) present.push(...await Promise.all(keys.slice(at, at + 4).map(({ entry, key }) => thisPc.hasKey(entry.id, credentialId(key)))));
      } catch { return false; } // A failed credential read is not proof of absence. Do not prune a partial result.
      thisPc.forget();
      if (present.every(Boolean)) return true;
      const changed = new Map();
      for (const [index, { entry, key }] of keys.entries()) if (!present[index]) {
        if (!changed.has(entry)) changed.set(entry, { ...entry });
        dropKey(entry, key.id);
      }
      for (const entry of changed.keys()) normalizeDefault(THIS_PC, entry);
      try { await save(); return true; }
      catch { for (const [entry, before] of changed) Object.assign(entry, before); return false; }
    });
  }
  async function checkFailedCloudCall(storage, entry, keyId, error, locked = false) {
    if (storage !== CLOUDFLARE || !cloudReady() || !(error instanceof CallError)) return;
    if (![400, 401, 403, 404].includes(error.upstreamStatus)) return;
    // Real refusals merit a fresh check of the exact key, not another sweep or a replay of the failed call.
    const refresh = async () => {
      const at = now(), scope = `${entry.id}:${keyId}`, previous = refusalChecks.get(scope);
      if (previous !== undefined && at - previous < CLOUD_CHECK_MS) return;
      for (const [id, checked] of refusalChecks) if (at - checked >= CLOUD_CHECK_MS) refusalChecks.delete(id);
      refusalChecks.set(scope, at);
      if (await reconcileCloudKey(entry, keyId)) await relay.syncKeys();
    };
    await (locked ? refresh() : exclusive(refresh)).catch(() => {});
  }
  async function relayCall(work, refresh = true) {
    try { await work(); } catch (error) { if (error instanceof CallError) throw new Refusal(error.message, error.status); throw error; }
    if (refresh) await relay.refresh();
  }
  async function signIn(relayScopes = false, onAuthorized) {
    if (!cloudflare) throw new Refusal('Cloudflare sign-in is unavailable.', 409);
    try { await cloudflare.signIn({ relayScopes, onAuthorized }); } catch (error) { if (error instanceof CallError) throw new Refusal(error.message, error.status === 502 ? 502 : 409); throw error; }
  }
  async function testKey(entry, route, storage, keyId) {
    try { return { ok: true, models: await adapterOf(entry.id).listModels(route, entry.values, callOptions(AbortSignal.timeout(20_000))) }; }
    catch (error) { if (!(error instanceof CallError)) throw error; if (storage && keyId) await checkFailedCloudCall(storage, entry, keyId, error, true); return failureOf(error); }
  }
  function acceptModels(storage, entry, key, models) {
    key.models = models;
    normalizeDefault(storage, entry);
    if (key.id === modelKey(storage, entry)?.id && entry.imageModel && models.length && !models.includes(entry.imageModel)) entry.imageModel = '';
  }
  function newKeyId() {
    const taken = new Set([...STORAGE_IDS.flatMap(id => providersOf(id).flatMap(entry => entry.keys.flatMap(key => [key.id, key.credentialId]))),
      ...Object.keys(persist.read().secrets ?? {}).map(address => address.split(':')[1]),
      ...Object.values(data.legacy?.providers ?? {}).flatMap(entry => Object.keys(entry.keys))]);
    for (;;) { const id = `k${crypto.randomBytes(6).toString('hex')}`; if (!taken.has(id)) return id; }
  }

  // Each operation takes a store explicitly. There is no process-wide selection for a view to change.
  function operations(storage) {
    const store = storeFor(storage), record = data.stores[storage];
    const requireReady = () => {
      const view = store.describe();
      if (view.state !== 'ready') throw new Refusal(view.state === 'unavailable' ? view.problem : 'Sign in to Cloudflare first.', 409);
    };
    function entryOf(id) {
      const entry = record.providers.find(entry => entry.id === id);
      if (!entry) throw new Refusal('That provider is not added.', 404);
      return entry;
    }
    async function forget(entry, id) {
      requireReady();
      if (store === thisPc) return store.removeKey(entry.id, credentialId(entry.keys.find(key => key.id === id)));
      try { await store.removeKey(entry.id, id); }
      catch (error) { if (error instanceof CallError) throw new Refusal(error.message, error.status === 409 ? 409 : 503); throw error; }
    }
    return {
      'storage/sign-in': () => { if (storage !== CLOUDFLARE) throw new Refusal('This key storage has no sign-in.', 409); return signIn(); },
      'storage/cancel-sign-in': () => {}, // The pending listener is cancelled before taking the settings lock.
      'storage/sign-out': async () => { if (storage === CLOUDFLARE) { await relay.cancelSetup(); await cloudflare?.signOut(); } },
      'storage/update': async ({ values }) => {
        if (!values || typeof values !== 'object') throw new Refusal('Values are required.');
        const allowed = new Set(store.fields.map(field => field.key));
        for (const [key, value] of Object.entries(values)) if (!allowed.has(key) || typeof value !== 'string' || value.length > 300) throw new Refusal(`Setting ${key} is not accepted.`);
        for (const [key, value] of Object.entries(values)) record.values[key] = value.trim();
        await save();
      },
      'relay/authorize': ({ consent }) => {
        if (relay.describe().permissions && relay.describe().setupProblem) {
          return consent === true ? relayCall(() => relay.setup({ consent }), false) : undefined;
        }
        return signIn(true, consent === true ? () => {
          if (!closed) void relay.setup({ consent: true }).catch(() => {}); // Setup retains and logs its stage-specific failure.
        } : undefined);
      },
      'relay/cancel-authorize': () => {},
      'relay/setup': ({ consent }) => relayCall(() => relay.setup({ consent }), false),
      'relay/remove': () => relayCall(() => relay.remove()),
      'relay/settings': ({ values }) => relayCall(() => {
        if (!values || typeof values !== 'object' || Object.keys(values).some(key => !RELAY_FIELDS.some(field => field.key === key))) throw new CallError('That relay setting is not accepted.', 400);
        return relay.settings(values);
      }),
      'relay/device': ({ id, action }) => relayCall(() => relay.device({ id, action })),
      'provider/add': async ({ id }) => {
        const adapter = adapterOf(id);
        if (record.providers.some(entry => entry.id === id)) throw new Refusal(`${adapter.label} is already added.`, 409);
        record.providers.push({ id, defaultModel: '', imageModel: '', models: [], values: {}, keys: [] });
        await save();
      },
      'provider/remove': async ({ id }) => {
        const entry = entryOf(id);
        const ids = new Set([...entry.keys.map(key => key.id), ...(storage === CLOUDFLARE ? cloudflare?.keysOf(id) ?? [] : [])]);
        for (const id of ids) await forget(entry, id);
        record.providers = record.providers.filter(item => item !== entry); await save();
      },
      'provider/update': async ({ id, defaultModel, imageModel }) => {
        const entry = entryOf(id), models = { defaultModel, imageModel };
        for (const [name, value] of Object.entries(models)) if (value !== undefined && (typeof value !== 'string' || value.length > 200)) throw new Refusal(`${name} must be a model id.`);
        const choices = modelChoices(entry, modelKey(storage, entry)).models;
        if (defaultModel !== undefined && (defaultModel ? !choices.includes(defaultModel) : choices.length > 0)) throw new Refusal('Use a chat model offered by the default key.');
        for (const [name, value] of Object.entries(models)) if (value !== undefined) entry[name] = value;
        if (defaultModel !== undefined) delete entry.defaultModelAutomatic;
        await save();
      },
      'key/test': async ({ id, keyId, key }) => {
        const entry = entryOf(id);
        if (key !== undefined && (typeof key !== 'string' || !key.trim())) throw new Refusal('Enter a key.');
        if (keyId !== undefined && typeof keyId !== 'string') throw new Refusal('keyId must be a key id.');
        if (key !== undefined) return { result: await testKey(entry, { key: key.trim(), headers: {} }) };
        const target = findKey(storage, entry, keyId);
        if (storage === CLOUDFLARE && target && await reconcileCloudKey(entry, target.id)) return { result: { ok: false, status: 404, problem: KEY_DELETED } };
        if (target?.enabled === false) return { result: { ok: false, status: 409, problem: KEY_OFF } };
        let route;
        try { route = target && await store.route(adapterOf(id), id, credentialId(target)); }
        catch (error) { if (error instanceof CallError) return { result: failureOf(error) }; throw error; }
        if (!route) return { result: { ok: false, problem: 'No key is saved.' } };
        const result = await testKey(entry, route, storage, target.id);
        const stored = entry.keys.find(item => item.id === target.id);
        if (stored && viewOf(storage, entry, stored)) {
          if (result.ok) { stored.testedAt = new Date(now()).toISOString(); delete stored.problem; acceptModels(storage, entry, stored, result.models); }
          else stored.problem = result.problem;
          await save();
        }
        return { result };
      },
      'key/save': async ({ id, key, name, keyId }) => {
        const entry = entryOf(id), adapter = adapterOf(id);
        if (typeof key !== 'string' || !key.trim() || key.length > 4096) return keyRefused('Enter a key.', 400, 'key');
        if (keyId !== undefined && (typeof keyId !== 'string' || !keyId)) throw new Refusal('keyId must be a key id.');
        const replacing = keyId === undefined ? null : findKey(storage, entry, keyId);
        if (keyId !== undefined && !replacing) {
          if (storage === CLOUDFLARE) return keyRefused(KEY_DELETED, 404);
          throw new Refusal('That key is not saved.', 404);
        }
        const nameToSave = replacing ? replacing.name : name;
        // Omitted names remain supported by older callers. Replace never renames or validates an old name.
        const invalid = !replacing && name !== undefined ? keyNameProblem(name) : null;
        if (invalid) return keyRefused(invalid, 400, 'name');
        if (!replacing && nameToSave && record.providers.some(entry => savedKeys(storage, entry).some(key => key.name?.toLowerCase() === nameToSave.toLowerCase()))) return keyRefused('Another saved key has this name.', 409, 'name');
        try { requireReady(); } catch (error) { return keyRefused(error.message, error.status); }
        if (storage === CLOUDFLARE && replacing && await reconcileCloudKey(entry, keyId)) {
          await relay.syncKeys();
          return keyRefused(KEY_DELETED, 404);
        }
        const secret = key.trim(), result = await testKey(entry, { key: secret, headers: {} });
        if (!result.ok) return { result };
        let retry = !replacing && storage === CLOUDFLARE && cloudflare.keysOf(id).find(alias => !savedKeys(storage, entry).some(key => key.id === alias) && cloudflare.reusable(id, alias, nameToSave));
        if (retry && (await reconcileCloudKey(entry, retry) || !cloudflare.reusable(id, retry, nameToSave))) retry = false;
        const savedId = replacing?.id ?? (retry || newKeyId()), previous = entry.keys.find(key => key.id === savedId);
        const metadata = { keys: entry.keys, defaultModel: entry.defaultModel, defaultModelAutomatic: entry.defaultModelAutomatic, imageModel: entry.imageModel };
        try {
          await store.saveKey(id, replacing ? credentialId(replacing) : savedId, secret, entry, adapter, nameToSave, { replacing: !!replacing });
          const testedAt = new Date(now()).toISOString();
          const saved = { id: savedId, enabled: previous?.enabled !== false, testedAt, ...(nameToSave ? { name: nameToSave } : {}),
            ...(previous?.credentialId ? { credentialId: previous.credentialId } : {}), ...(store === thisPc ? { createdAt: previous?.createdAt ?? testedAt } : {}) };
          entry.keys = previous ? entry.keys.map(item => item.id === savedId ? saved : item) : [...entry.keys, saved];
          acceptModels(storage, entry, saved, result.models);
          await save();
          return { result };
        } catch (error) {
          Object.assign(entry, metadata);
          if (storage === CLOUDFLARE && error?.keyDeleted) {
            if (previous) { dropKey(entry, previous.id); normalizeDefault(storage, entry); await save(); }
            await relay.syncKeys(); return keyRefused(KEY_DELETED, 404);
          }
          // Do not surface raw storage errors to the dialog or log an exception/body that may contain credentials.
          const detail = secret.length < 6 ? 'Details omitted' : redact(error?.message ?? 'Storage error', [secret]).replace(/\s+/g, ' ').slice(0, 200);
          console.warn(`[AI] ${store.label} key save failed: ${detail}`);
          return keyRefused(`The key works, but ${store.label} could not save it. Try again.`, 503);
        }
      },
      'key/update': async ({ id, keyId, enabled }) => {
        if (typeof enabled !== 'boolean') throw new Refusal('enabled must be true or false.');
        const entry = entryOf(id), key = entry.keys.find(key => key.id === keyId);
        if (storage === CLOUDFLARE && (!key || await reconcileCloudKey(entry, keyId))) return;
        if (!key) throw new Refusal('That key is not saved.', 404);
        if (key.enabled === enabled) return;
        const before = { enabled: key.enabled, defaultModel: entry.defaultModel, automatic: entry.defaultModelAutomatic };
        key.enabled = enabled;
        normalizeDefault(storage, entry);
        if (!enabled) for (const [controller, scope] of inflight) {
          if (scope.storage === storage && scope.provider === id && scope.keyId === keyId) controller.abort(new CallError(KEY_OFF, 409));
        }
        try { await save(); } catch (error) { key.enabled = before.enabled; entry.defaultModel = before.defaultModel; entry.defaultModelAutomatic = before.automatic; throw error; }
      },
      'key/remove': async ({ id, keyId }) => {
        const entry = entryOf(id);
        if (typeof keyId !== 'string' || !keyId) throw new Refusal('Choose a saved key.', 400);
        if (!entry.keys.some(key => key.id === keyId)) {
          if (storage !== CLOUDFLARE) throw new Refusal('That key is not saved.', 404);
          if (!cloudflare.holds(id, keyId)) return;
        }
        await forget(entry, keyId);
        dropKey(entry, keyId); normalizeDefault(storage, entry); await save();
      },
    };
  }

  async function request(action, method, body) {
    await ready();
    const get = action === 'state' || action.startsWith('state/');
    const select = action === 'storage/select'; // Compatibility: a read-only view, never writes a selection.
    if (method !== (get ? 'GET' : 'POST')) throw new Refusal('Method not allowed', 405);
    const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
    const storage = storeFor(get ? (action === 'state' ? THIS_PC : action.slice(6)) : select ? input.id : input.storage).id;
    if (select) return state(storage);
    if (get) {
      if (storage === CLOUDFLARE && relay.settingUp()) return state(storage);
      if (storage === CLOUDFLARE) { await refreshCloudKeys(); await refreshRelay(); }
      return state(storage);
    }
    if (action.startsWith('relay/') && storage !== CLOUDFLARE) throw new Refusal('Open the Cloudflare storage view first.', 409);
    if (action === 'key/refresh' || action === 'relay/refresh') {
      // Outside the mutation lock so an explicit check can join an already queued or running automatic one.
      const devices = action === 'relay/refresh';
      const ok = await (devices ? refreshRelay(true) : storage === CLOUDFLARE ? refreshCloudKeys(true) : refreshLocalKeys());
      const refreshProblem = storage === CLOUDFLARE ? 'Cloudflare could not be reached. Try again later.'
        : 'Windows Credential Manager could not be read. Your keys are unchanged.';
      return { ...state(storage), ...(ok ? {} : { refreshProblem }) };
    }
    const handlers = operations(storage);
    if (!Object.hasOwn(handlers, action)) throw new Refusal('This AI plugin operation is unavailable', 404);
    // Interrupt a callback even if its final save is still holding the settings lock.
    if (storage === CLOUDFLARE) {
      if (action === 'storage/sign-out') { cloudflare?.cancelSignIn(); void relay.cancelSetup(); }
      if (action === 'storage/cancel-sign-in') cloudflare?.cancelSignIn(false);
      if (action === 'relay/cancel-authorize') cloudflare?.cancelSignIn(true);
    }
    return exclusive(async () => {
      const out = await handlers[action](input);
      if (storage === CLOUDFLARE && (KEY_CHANGES.has(action) || action === 'key/test')) await relay.syncKeys();
      return { ...state(storage), ...(out?.result ? { result: out.result } : {}) };
    });
  }

  async function recordUsage(call, storage, entry, key, usage) {
    const bucket = data.stores[storage].usage[month()] ??= { providers: {}, apps: {}, keys: {} };
    const total = (usage?.inputTokens ?? 0) + (usage?.outputTokens ?? 0), address = `${entry.id}:${key.id}`;
    bucket.providers[entry.id] = (bucket.providers[entry.id] ?? 0) + total;
    bucket.keys[address] = (bucket.keys[address] ?? 0) + total;
    const before = Object.hasOwn(bucket.apps, call.usageApp) ? bucket.apps[call.usageApp] : 0;
    Object.defineProperty(bucket.apps, call.usageApp, { value: before + total, enumerable: true, writable: true, configurable: true });
    await save().catch(() => {});
  }
  async function runCall(call, signal, send) {
    try { await ready(); } catch (error) { if (error instanceof Refusal) throw new CallError(error.message, error.status); throw error; }
    if (typeof call.usageApp !== 'string' || !call.usageApp) throw new CallError('A call needs a usage name.', 400);
    const storage = call.storage ?? await appStorage?.(call.usageApp) ?? THIS_PC;
    if (!STORAGE_IDS.includes(storage)) throw new CallError('Unknown key storage', 400);
    const entry = providersOf(storage).find(entry => entry.id === call.provider);
    if (!entry || !providerAdapters.has(call.provider)) throw new CallError('That provider is not added in this key storage.', 404);
    const store = storeFor(storage), adapter = adapterOf(call.provider);
    if (call.key !== undefined && typeof call.key !== 'string') throw new CallError('key must be a saved key\'s id.', 400);
    if (storage === CLOUDFLARE) await refreshCloudKeys();
    // Refuse a missing or disabled explicit key; never choose another account or budget on the app's behalf.
    if (call.key && entry.keys.some(key => key.id === call.key && key.enabled === false)) throw new CallError(KEY_OFF, 409);
    const key = findKey(storage, entry, call.key);
    if (call.key && !key) throw new CallError(`The chosen ${adapter.label} key is no longer saved.`, 409);
    if (!key || store.describe().state !== 'ready') throw new CallError(`${adapter.label} has no usable key.`, 409);
    const controller = new AbortController(), stop = () => controller.abort();
    inflight.set(controller, { storage, provider: entry.id, keyId: key.id });
    signal.addEventListener('abort', stop, { once: true });
    if (signal.aborted) stop();
    try {
      controller.signal.throwIfAborted();
      const route = await store.route(adapter, entry.id, credentialId(key));
      controller.signal.throwIfAborted();
      if (!route) throw new CallError(`${adapter.label} has no usable key.`, 409);
      const result = await send(adapter, entry, route, controller.signal, key);
      await recordUsage(call, storage, entry, key, result.usage);
      controller.signal.throwIfAborted();
      return result;
    } catch (error) {
      if (controller.signal.aborted) throw controller.signal.reason;
      await checkFailedCloudCall(storage, entry, key.id, error);
      throw error;
    } finally { inflight.delete(controller); signal.removeEventListener('abort', stop); }
  }

  const agents = {
    version: 1,
    async legacyChoice(provider, key) {
      await ready();
      const legacy = data.legacy, entry = legacy && Object.hasOwn(legacy.providers, provider) ? legacy.providers[provider] : undefined;
      const chosen = key && entry && Object.hasOwn(entry.keys, key) ? entry.keys[key] : undefined;
      return chosen ?? { storage: (!key && entry?.defaultStorage) || legacy?.selected || THIS_PC, key };
    },
    async availability(storage = THIS_PC) {
      await ready();
      const view = storeFor(storage).describe();
      const names = providersOf(storage).map(entry => providerState(storage, entry));
      const enabledOffers = (store, entries) => entries.filter(entry => entry.ready)
        .map(({ id, label, models, defaultModel, imageModel, canImage }) => {
          const entry = providersOf(store).find(entry => entry.id === id);
          return { id, label, models, defaultModel, imageModel, canImage, keys: activeKeys(store, entry).map(key => ({ id: key.id, name: key.name || `${label} key`, ...modelChoices(entry, key) })) };
        });
      const providers = enabledOffers(storage, names);
      const disabledKeys = view.state === 'ready' ? names.flatMap(({ id, label, keys }) => keys.filter(key => !key.enabled).map(key => ({ provider: id, id: key.id, name: key.name || `${label} key` }))) : [];
      const available = providers.length > 0;
      const reason = storage === CLOUDFLARE && view.state !== 'ready' ? 'Sign in to Cloudflare to use AI in this app.' : 'No AI provider is ready; add a key in Plugins > AI.';
      // Only local records and local sign-in state. An availability read never asks a cloud API for this summary.
      const storageOptions = storeOptions();
      const storeOffers = Object.fromEntries(storageOptions.map(({ id, state }) => [id, ['unavailable', 'signing-in'].includes(state)
        ? null : state !== 'ready' ? [] : id === storage ? providers : enabledOffers(id, providersOf(id).map(entry => providerState(id, entry)))]));
      const storeProviders = Object.fromEntries(Object.entries(storeOffers).map(([id, offer]) => [id, offer === null ? null : offer.length > 0]));
      return { available, providers, storageOptions, storeProviders, storeOffers, ...(disabledKeys.length ? { disabledKeys } : {}), ...(!available ? { reason } : {}) };
    },
    async chat(call, { signal, onText }) {
      if (!Number.isInteger(call.maxTokens) || call.maxTokens < 1 || call.maxTokens > 32768) throw new CallError('maxTokens is out of range.', 400);
      if (!Array.isArray(call.messages) || !call.messages.length) throw new CallError('A chat needs at least one message.', 400);
      return runCall(call, signal, (adapter, entry, route, signal, key) => {
        const choices = modelChoices(entry, key);
        const model = choices.models.includes(call.model) ? call.model : choices.defaultModel;
        if (!model) throw new CallError('No chat model is available for this key.', 409);
        return adapter.chat(route, entry.values, { ...call, model }, { ...callOptions(signal), onText: onText ? text => { if (!signal.aborted) onText(text); } : undefined });
      });
    },
    async image(call, { signal }) {
      return runCall(call, signal, (adapter, entry, route, signal) => {
        if (!adapter.canImage) throw new CallError(`${adapter.label} cannot make pictures.`, 400);
        if (typeof call.prompt !== 'string' || !call.prompt.trim()) throw new CallError('A picture needs a prompt.', 400);
        return adapter.image(route, entry.values, { ...call, model: call.model || entry.imageModel || adapter.defaultImageModel }, callOptions(signal));
      });
    },
    async reconcileCloudflareOffers() { await ready(); await refreshCloudKeys(); },
    relay: { address: relay.address, async syncApp(appId, config) {
      await ready(); await refreshCloudKeys();
      const entry = providersOf(CLOUDFLARE).find(item => item.id === config.provider);
      if (entry && !activeKeys(CLOUDFLARE, entry).some(key => !config.key || key.id === config.key)) throw new CallError('The app no longer has a usable Cloudflare key.', 409);
      await relay.syncApp(appId, config);
    } },
  };
  return { request, agents, busy: () => inflight.size > 0,
    async close() {
      closed = true; thisPc.forget(); for (const controller of inflight.keys()) controller.abort();
      await Promise.all([cloudflare?.cancelSignIn(), relay.cancelSetup()]);
      await lock; await cloudflare?.close(); // Let a rotating refresh finish before releasing the credential store.
      await migration?.catch(() => {}); await saving.catch(() => {});
    } };
}
