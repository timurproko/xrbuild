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

const THIS_PC = 'this-pc';
const EMPTY = () => ({ version: 1, storage: { selected: THIS_PC, values: {}, cloudflare: {} }, providers: [], usage: {} });
const MAX_TOKENS = 32768;
const KEY_OFF = 'The key chosen for this app is switched off.';
/** Operations that can change the relay's list of usable key ids. */
const KEY_CHANGES = new Set(['key/save', 'key/update', 'key/remove', 'provider/remove', 'storage/select']);

/** Reads the single-key state as each provider's `default` key, which is already that key's gateway alias and credential
 * name, so nothing in the account or Credential Manager changes. Earlier months' tokens were all that key's. */
function migrate(state) {
  const secrets = state.storage.cloudflare?.secrets;
  if (secrets) state.storage.cloudflare.secrets = Object.fromEntries(Object.entries(secrets).map(([name, record]) => [name.includes(':') ? name : `${name}:default`, record]));
  for (const entry of state.providers) {
    if (!Array.isArray(entry.keys)) {
      const { state: saved, ...fields } = entry.key ?? {};
      entry.keys = saved === 'saved' ? [{ id: 'default', ...fields }] : [];
      delete entry.key;
    }
    if (entry.enabled === false) {
      // Cloud keys left behind while signed out can be reattached when Cloudflare is selected again.
      const prefix = `${entry.id}:`;
      const retained = Object.keys(state.storage.cloudflare?.secrets ?? {}).filter(id => id.startsWith(prefix)).map(id => id.slice(prefix.length));
      if (retained.length) entry.offCloudKeys = [...new Set([...(entry.offCloudKeys ?? []), ...retained])];
    }
    for (const key of entry.keys) key.enabled = entry.enabled !== false && key.enabled !== false;
    delete entry.enabled;
  }
  for (const bucket of Object.values(state.usage)) bucket.keys ??= Object.fromEntries(Object.entries(bucket.providers ?? {}).map(([provider, total]) => [`${provider}:default`, total]));
  return state;
}
const cloudflareNote = 'Keys go into your Cloudflare account\'s Secrets Store, where nobody can read them back. Apps call through your AI Gateway.';

/** `endpoints` (Cloudflare's addresses and callback port) is a test seam: no setting or request can change where sign-in and keys are sent. */
export async function createAgents({ workspace, pluginId = 'agents', credentials = null, credentialsProblem = '', fetch: fetchImpl = globalThis.fetch, listen, now = Date.now, timeoutMs, endpoints, relayLink = null }) {
  const file = path.join(workspace, 'config', 'plugins', pluginId, 'state.json');
  let storageDefaulted = false;
  let data = await load();
  let saving = Promise.resolve(), lock = Promise.resolve(), closed = false, moves = 0;
  const inflight = new Map();

  async function load() {
    try {
      const json = JSON.parse(await fs.readFile(file, 'utf8'));
      if (json?.version !== 1) return EMPTY();
      const state = migrate({ ...EMPTY(), ...json, storage: { ...EMPTY().storage, ...json.storage, selected: json.storage?.selected || '' } });
      if (!state.storage.selected) {
        const cloud = state.storage.cloudflare;
        const hasCloudFacts = cloud?.accountId || cloud?.accountName || cloud?.gatewayId || cloud?.secretsStoreId
          || Object.keys(cloud?.secrets ?? {}).length > 0 || state.relay?.address || state.relay?.script;
        state.storage.selected = hasCloudFacts ? 'cloudflare' : THIS_PC;
        storageDefaulted = true;
      }
      return state;
    } catch (error) {
      if (error.code === 'ENOENT') return EMPTY();
      throw new Refusal('The AI plugin’s settings file is unreadable. Fix or delete it, then reload.', 409);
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
  const relay = createRelay({ credentials, fetch: fetchImpl, cloudflare, selectedIsCloudflare: () => data.storage.selected === 'cloudflare', data, save, now, link: relayLink,
    keyIds: () => Object.fromEntries(data.providers.map(entry => [entry.id, activeKeys(entry).map(key => key.id)])) });
  const cloudStoreOption = cloudflare ?? unavailableCloudflare(credentialsProblem);
  const stores = [thisPc, cloudStoreOption];
  // Reading the saved sign-in starts PowerShell; the plugin must not wait for it to load, so each operation waits instead.
  const booted = (cloudflare?.init() ?? Promise.resolve()).then(() => { if (!storageDefaulted && data.storage.moveFromThisPc) scheduleMove(); });
  const selectedStore = () => stores.find(store => store.id === data.storage.selected) ?? cloudStoreOption;
  const storeFor = () => selectedStore();

  function unavailableCloudflare(problem) {
    return { id: 'cloudflare', label: 'Cloudflare', note: cloudflareNote, fields: [], describe: () => ({ state: 'unavailable', problem: problem || 'Cloudflare sign-in needs Windows Credential Manager.' }) };
  }

  const month = () => new Date(now()).toISOString().slice(0, 7);
  const entryOf = id => data.providers.find(entry => entry.id === id);
  const adapterOf = id => providerAdapters.get(id) ?? (() => { throw new Refusal('Unknown provider', 404); })();
  const tokens = id => data.usage[month()]?.providers?.[id] ?? 0;
  const keyTokens = (id, keyId) => data.usage[month()]?.keys?.[`${id}:${keyId}`] ?? 0;

  function storageState() {
    const options = stores.map(({ id, label, note }) => ({ id, label, note }));
    const store = selectedStore(), view = store.describe(), keys = (store.fields ?? []).map(field => field.key);
    const leaving = leavingView();
    return { selected: store.id, options, ...view, ...(data.storage.notice ? { notice: data.storage.notice } : {}), ...(leaving ? { leaving } : {}), ...(data.storage.moveFromThisPc && view.state === 'ready' && moves > 0 ? { moving: true } : {}),
      ...(store.fields?.length ? { fields: store.fields, values: Object.fromEntries(keys.map(key => [key, data.storage.values[key] ?? ''])) } : {}) };
  }
  const usesCloudKey = () => selectedStore() === cloudflare && !data.storage.moveFromThisPc;
  /** A saved key as the page and calls see it: through Cloudflare only while the account holds it, with the account's name and date. */
  const viewOf = (entry, key) => {
    if (!usesCloudKey()) return key;
    const cloud = cloudflare.keyMetadata(entry.id, key.id);
    return cloud ? { ...key, ...cloud } : null;
  };
  const savedKeys = entry => entry.keys.map(key => viewOf(entry, key)).filter(Boolean);
  const activeKeys = entry => savedKeys(entry).filter(key => key.enabled !== false);
  /** With no `keyId`, the provider's default key is the first enabled one. */
  const findKey = (entry, keyId) => keyId ? savedKeys(entry).find(key => key.id === keyId) : activeKeys(entry)[0];
  const dropKey = (entry, keyId) => { entry.keys = entry.keys.filter(key => key.id !== keyId); if (!entry.keys.length) entry.models = []; };
  const keyNames = () => data.providers.flatMap(entry => savedKeys(entry).map(key => key.name)).filter(Boolean);
  /** An app keeps a key's id as its choice, so an id is never given to a second key of the provider. */
  function newKeyId(entry) {
    const taken = new Set([...entry.keys.map(key => key.id), ...(cloudflare?.keysOf(entry.id) ?? [])]);
    for (;;) { const id = `k${crypto.randomBytes(4).toString('hex')}`; if (!taken.has(id)) return id; }
  }
  /** A record the account holds for the provider that no listed key owns is picked up by the next Add, so a retry after a save
   * stopped partway neither makes a second secret nor leaves a dangling configuration behind. */
  const reusableRecord = (entry, name) => storeFor() === cloudflare
    ? cloudflare.keysOf(entry.id).find(keyId => !entry.keys.some(key => key.id === keyId) && cloudflare.reusable(entry.id, keyId, name)) : undefined;
  function providerState(entry) {
    const adapter = adapterOf(entry.id), view = storeFor().describe(), keys = savedKeys(entry);
    return { id: entry.id, label: adapter.label,
      keys: keys.map(key => ({ id: key.id, name: key.name ?? '', enabled: key.enabled !== false, ...(key.createdAt ? { createdAt: key.createdAt } : {}), ...(adapter.keyPrefix ? { hint: `${adapter.keyPrefix}…` } : {}),
        ...(key.testedAt ? { testedAt: key.testedAt } : {}), ...(key.problem ? { problem: key.problem } : {}), tokensMonth: keyTokens(entry.id, key.id) })),
      tokensMonth: tokens(entry.id), models: entry.models, defaultModel: entry.defaultModel, imageModel: entry.imageModel || adapter.defaultImageModel, canImage: adapter.canImage,
      imageModels: adapter.imageModels(entry.models), ready: keys.some(key => key.enabled !== false) && view.state === 'ready' && !data.storage.moveFromThisPc };
  }
  const state = () => ({ version: 1, storage: storageState(), catalog: providerCatalog(), providers: data.providers.map(providerState), relay: relay.describe() });

  const requireStoreReady = () => {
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
  async function testSaved(entry, key) {
    const adapter = adapterOf(entry.id), store = storeFor();
    let route;
    try { route = key && await store.route(adapter, entry.id, key.id); } catch (error) { if (error instanceof CallError) return failureOf(error); throw error; }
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
  async function forget(entry, keyId) {
    const onThisPc = entry.keys.some(key => key.id === keyId) && (data.storage.moveFromThisPc || selectedStore() === thisPc);
    if (onThisPc) await thisPc.removeKey(entry.id, keyId).catch(() => {});
    if (selectedStore() !== cloudflare || !cloudflare.holds(entry.id, keyId)) return;
    try { await cloudflare.removeKey(entry.id, keyId); }
    catch (error) { if (error instanceof CallError) throw new Refusal(error.message, error.status === 409 ? 409 : 503); throw error; }
  }
  /** The listed keys and any record the account still holds for the provider, such as one from a save that stopped partway. */
  const keyIdsOf = entry => [...new Set([...entry.keys.map(key => key.id), ...(cloudflare?.keysOf(entry.id) ?? [])])];
  const holdsKeys = () => !!cloudflare?.holdsKeys();
  const cloudflareReady = () => !!cloudflare && cloudflare.describe().state === 'ready';
  const canReconcile = () => usesCloudKey() && cloudflareReady();
  async function refreshCloudKeys(entries = data.providers) {
    if (!canReconcile()) return;
    const changed = await Promise.all(entries.flatMap(entry => entry.keys.map(async key => {
      if (entryOf(entry.id) !== entry) return false;
      await cloudflare.reconcileKey(entry.id, key.id);
      if (!entry.keys.includes(key) || cloudflare.holdsConfig(entry.id, key.id)) return false;
      dropKey(entry, key.id);
      return true;
    })));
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
        for (const keyId of cloudflare.keysOf(entry.id)) {
          if (remove) await cloudflare.removeKey(entry.id, keyId).catch(error => { if (error instanceof CallError) throw new Refusal(error.message, error.status === 409 ? 409 : 503); throw error; });
          const onThisPc = await thisPc.route(adapterOf(entry.id), entry.id, keyId).catch(() => null);
          if (!onThisPc) {
            if (!remove && entry.keys.some(key => key.id === keyId && key.enabled === false)) entry.offCloudKeys = [...new Set([...(entry.offCloudKeys ?? []), keyId])];
            dropKey(entry, keyId);
          }
        }
      }
    } finally { await save(); }
    data.storage.notice = remove ? 'Keys saved in Cloudflare were removed. Add them again on This PC.' : 'Keys stay in your Cloudflare account. Switch back and sign in to use them.';
  }
  /** Moves every key still on this PC into Cloudflare once it is ready, under its own id and name, then removes it from this PC. A key with no credential on this PC but a Cloudflare record already moved (or only ever lived there) and is left alone, so a stopped move can simply run again. */
  async function moveKeys() {
    if (!data.storage.moveFromThisPc || selectedStore() !== cloudflare || cloudflare.describe().state !== 'ready') return;
    const stop = async reason => { data.storage.notice = `Some keys could not be moved to Cloudflare yet: ${reason}`.slice(0, 240); await save(); };
    for (const entry of data.providers) {
      const adapter = adapterOf(entry.id);
      for (const key of [...entry.keys]) {
        let route;
        try { route = await thisPc.route(adapter, entry.id, key.id); }
        catch { return stop('Credential Manager did not answer. Sign in again to retry.'); }
        if (!route) {
          if (!cloudflare.holdsConfig(entry.id, key.id)) dropKey(entry, key.id);
          continue;
        }
        try { await cloudflare.saveKey(entry.id, key.id, route.key, entry, adapter, key.name); }
        catch (error) { return stop(error instanceof CallError ? error.message : 'try signing in again'); }
        await thisPc.removeKey(entry.id, key.id).catch(() => {});
        await save();
      }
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
      // A move can hold the write lock while the UI reads its progress. Only reconciliation, which can mutate keys, waits for it.
      await Promise.all([relay.refresh(), canReconcile() && exclusive(() => refreshCloudKeys())]);
      // A key found deleted in the account must also leave the relay's list, or the gateway could answer its alias with another key.
      await relay.syncKeys();
      return state();
    },
    'storage/select': async ({ id }) => {
      if (!stores.some(store => store.id === id)) throw new Refusal('Unknown key storage', 404);
      if (id === data.storage.selected) return;
      const leaving = data.storage.selected;
      delete data.storage.notice;
      if (leaving === 'cloudflare') {
        if (holdsKeys()) await leaveCloudflare();
        for (const entry of data.providers) entry.keys = savedKeys(entry);
      }
      thisPc.forget();
      data.storage.selected = id;
      data.storage.moveFromThisPc = id === 'cloudflare' && data.providers.some(entry => entry.keys.length > 0);
      // Keys left in the account while signed out are usable again once the person signs in.
      if (id === 'cloudflare' && cloudflare) for (const entry of data.providers) {
        for (const keyId of cloudflare.keysOf(entry.id)) if (cloudflare.holdsConfig(entry.id, keyId) && !entry.keys.some(key => key.id === keyId)) {
          entry.keys.push({ id: keyId, enabled: !entry.offCloudKeys?.includes(keyId) });
        }
        delete entry.offCloudKeys;
      }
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
      const adapter = adapterOf(id);
      if (entryOf(id)) throw new Refusal(`${adapter.label} is already added.`, 409);
      data.providers.push({ id, defaultModel: '', imageModel: '', models: [], values: {}, keys: [] });
      await save();
    },
    'provider/remove': async ({ id }) => {
      const entry = entryOf(id); if (!entry) throw new Refusal('That provider is not added.', 404);
      for (const keyId of keyIdsOf(entry)) await forget(entry, keyId);
      data.providers = data.providers.filter(item => item !== entry); await save();
    },
    'provider/update': async ({ id, defaultModel, imageModel }) => {
      const entry = entryOf(id); if (!entry) throw new Refusal('That provider is not added.', 404);
      for (const [name, value] of [['defaultModel', defaultModel], ['imageModel', imageModel]]) {
        if (value === undefined) continue;
        if (typeof value !== 'string' || value.length > 200) throw new Refusal(`${name} must be a model id.`);
        entry[name] = value;
      }
      await save();
    },
    'key/test': async ({ id, keyId, key }) => {
      const entry = entryOf(id); if (!entry) throw new Refusal('That provider is not added.', 404);
      if (key !== undefined && (typeof key !== 'string' || !key.trim())) throw new Refusal('Enter a key.');
      if (keyId !== undefined && typeof keyId !== 'string') throw new Refusal('keyId must be a key id.');
      if (key !== undefined) return { result: await testDirect(entry, key.trim()) };
      const target = findKey(entry, keyId);
      if (target?.enabled === false) return { result: { ok: false, status: 409, problem: KEY_OFF } };
      const result = await testSaved(entry, target);
      // A failed test through Cloudflare may have found the key deleted there, which leaves nothing to record it on.
      const stored = target && entry.keys.find(item => item.id === target.id);
      if (!stored || !viewOf(entry, stored)) return { result };
      if (result.ok) { stored.testedAt = new Date(now()).toISOString(); delete stored.problem; acceptModels(entry, result.models); }
      else stored.problem = result.problem;
      await save();
      return { result };
    },
    'key/save': async ({ id, key, name, keyId }) => {
      const entry = entryOf(id); if (!entry) throw new Refusal('That provider is not added.', 404);
      if (typeof key !== 'string' || !key.trim() || key.length > 4096) throw new Refusal('Enter a key.');
      const adapter = adapterOf(id), secret = key.trim();
      requireStoreReady();
      if (name !== undefined && (typeof name !== 'string' || !name.trim() || name.trim().length > 100)) throw new Refusal('Enter a key name of up to 100 characters.');
      if (keyId !== undefined && typeof keyId !== 'string') throw new Refusal('keyId must be a key id.');
      // Replace keeps the key's name. Add needs a name no saved key has, because the account's secret names are unique across providers.
      const replacing = keyId === undefined ? null : findKey(entry, keyId);
      if (keyId !== undefined && !replacing) throw new Refusal('That key is not saved.', 404);
      const keyName = replacing ? replacing.name : name?.trim();
      if (!replacing && keyName && keyNames().some(taken => taken.toLowerCase() === keyName.toLowerCase())) throw new Refusal(`Another saved key is named “${keyName}”.`, 409);
      // The provider must accept the key before anything is written, so a failed Replace leaves the old key in place.
      const result = await testDirect(entry, secret);
      if (!result.ok) return { result };
      const store = storeFor(), savedId = replacing?.id ?? reusableRecord(entry, keyName) ?? newKeyId(entry);
      await store.saveKey(id, savedId, secret, entry, adapter, keyName);
      const testedAt = new Date(now()).toISOString();
      const saved = { id: savedId, enabled: replacing?.enabled !== false, testedAt, ...(keyName ? { name: keyName } : {}), ...(store === thisPc ? { createdAt: replacing?.createdAt ?? testedAt } : {}) };
      entry.keys = replacing ? entry.keys.map(item => item.id === savedId ? saved : item) : [...entry.keys, saved];
      acceptModels(entry, result.models);
      await save();
      return { result };
    },
    'key/update': async ({ id, keyId, enabled }) => {
      if (typeof enabled !== 'boolean') throw new Refusal('enabled must be true or false.');
      const key = entryOf(id)?.keys.find(key => key.id === keyId);
      if (!key) throw new Refusal('That key is not saved.', 404);
      if (key.enabled === enabled) return;
      const before = key.enabled;
      key.enabled = enabled;
      if (!enabled) for (const [controller, scope] of inflight) {
        if (scope.provider === id && scope.keyId === keyId) controller.abort(new CallError(KEY_OFF, 409));
      }
      try { await save(); } catch (error) { key.enabled = before; throw error; }
    },
    'key/remove': async ({ id, keyId }) => {
      const entry = entryOf(id); if (!entry) throw new Refusal('That provider is not added.', 404);
      if (typeof keyId !== 'string' || !entry.keys.some(key => key.id === keyId)) throw new Refusal('That key is not saved.', 404);
      await forget(entry, keyId);
      dropKey(entry, keyId); await save();
    },
  };

  async function request(action, method, body) {
    await booted;
    if (closed) throw new Refusal('The AI plugin is closed', 409);
    const get = action === 'state';
    if (!Object.hasOwn(operations, action)) throw new Refusal('This AI plugin operation is unavailable', 404);
    if (get !== (method === 'GET')) throw new Refusal('Method not allowed', 405);
    const input = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
    if (get) return operations.state();
    return exclusive(async () => {
      const out = await operations[action](input);
      if (KEY_CHANGES.has(action)) await relay.syncKeys();
      return { ...state(), ...(out?.result ? { result: out.result } : {}) };
    });
  }

  // ---- in-process calls ----
  /** A failed bookkeeping write must not discard an answer the provider already charged for. */
  async function recordUsage(call, provider, keyId, usage) {
    const bucket = data.usage[month()] ??= { providers: {}, apps: {}, keys: {} };
    const total = (usage?.inputTokens ?? 0) + (usage?.outputTokens ?? 0);
    bucket.providers[provider] = (bucket.providers[provider] ?? 0) + total;
    bucket.keys[`${provider}:${keyId}`] = (bucket.keys[`${provider}:${keyId}`] ?? 0) + total;
    bucket.apps[call.usageApp] = (bucket.apps[call.usageApp] ?? 0) + total;
    await save().catch(() => {});
  }
  async function begin(call, signal) {
    await booted;
    if (closed) throw new CallError('The AI plugin is closed', 409);
    const entry = entryOf(call.provider);
    if (!entry || !providerAdapters.has(call.provider)) throw new CallError('That provider is not added.', 404);
    if (typeof call.usageApp !== 'string' || !call.usageApp) throw new CallError('A call needs a usage name.', 400);
    const adapter = adapterOf(call.provider), store = storeFor();
    if (call.key !== undefined && typeof call.key !== 'string') throw new CallError('key must be a saved key\'s id.', 400);
    // A key the caller chose is used or the call is refused: spending another key would bill the wrong account or budget.
    if (call.key && entry.keys.some(key => key.id === call.key && key.enabled === false)) throw new CallError(KEY_OFF, 409);
    const key = findKey(entry, call.key);
    if (call.key && !key) throw new CallError(`The chosen ${adapter.label} key is no longer saved.`, 409);
    if (!key || store.describe().state !== 'ready') throw new CallError(`${adapter.label} has no usable key.`, 409);
    const controller = new AbortController(), stop = () => controller.abort(), done = () => { inflight.delete(controller); signal.removeEventListener('abort', stop); };
    inflight.set(controller, { provider: entry.id, keyId: key.id }); signal.addEventListener('abort', stop, { once: true });
    if (signal.aborted) stop();
    try {
      controller.signal.throwIfAborted();
      const route = await store.route(adapter, entry.id, key.id);
      controller.signal.throwIfAborted();
      if (!route) throw new CallError(`${adapter.label} has no usable key.`, 409);
      return { entry, key, adapter, store, route, controller, done };
    } catch (error) { done(); throw error; }
  }
  const checkTokens = maxTokens => { if (!Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > MAX_TOKENS) throw new CallError('maxTokens is out of range.', 400); };

  const agents = {
    version: 1,
    async availability() {
      const names = data.providers.map(providerState);
      const providers = names.filter(entry => entry.ready)
        .map(({ id, label, keys, models, defaultModel, imageModel, canImage }) => ({ id, label, models, defaultModel, imageModel, canImage, keys: keys.filter(key => key.enabled).map(key => ({ id: key.id, name: key.name || `${label} key` })) }));
      const disabledKeys = names.flatMap(({ id, label, keys }) => keys.filter(key => !key.enabled).map(key => ({ provider: id, id: key.id, name: key.name || `${label} key` })));
      const available = providers.length > 0;
      return { available, providers, ...(disabledKeys.length ? { disabledKeys } : {}), ...(!available ? { reason: 'No AI provider is ready; add a key in Plugins > AI.' } : {}) };
    },
    async chat(call, { signal, onText }) {
      checkTokens(call.maxTokens);
      if (!Array.isArray(call.messages) || !call.messages.length) throw new CallError('A chat needs at least one message.', 400);
      const run = await begin(call, signal);
      try {
        const model = call.model || run.entry.defaultModel;
        if (!model) throw new CallError('Choose a model for this provider in Plugins > AI.', 409);
        const result = await run.adapter.chat(run.route, run.entry.values, { ...call, model }, { fetch: fetchImpl, signal: run.controller.signal,
          onText: onText ? text => { if (!run.controller.signal.aborted) onText(text); } : undefined });
        await recordUsage(call, run.entry.id, run.key.id, result.usage);
        run.controller.signal.throwIfAborted();
        return result;
      } catch (error) {
        if (run.controller.signal.aborted) throw run.controller.signal.reason;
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
        await recordUsage(call, run.entry.id, run.key.id, result.usage);
        run.controller.signal.throwIfAborted();
        return result;
      } catch (error) {
        if (run.controller.signal.aborted) throw run.controller.signal.reason;
        await checkFailedCloudCall(run.store, run.entry, error);
        throw error;
      } finally { run.done(); }
    },
  };

  return {
    request, agents: { ...agents, relay: { address: relay.address, syncApp: (appId, config) => relay.syncApp(appId, config) } },
    busy: () => inflight.size > 0,
    async close() { closed = true; thisPc.forget(); for (const controller of inflight.keys()) controller.abort(); await saving.catch(() => {}); },
  };
}
