// The old file names one active store, but an interrupted move or sign-out can leave keys in either store.
export const THIS_PC = 'this-pc', CLOUDFLARE = 'cloudflare';
export const STORAGE_IDS = [THIS_PC, CLOUDFLARE];
const emptyStores = () => Object.fromEntries(STORAGE_IDS.map(id => [id, { providers: [], values: {}, usage: {} }]));
export const emptyState = () => ({ version: 2, storage: { cloudflare: {} }, stores: emptyStores() });

const fields = (source, names) => Object.fromEntries(names.filter(name => source?.[name] !== undefined).map(name => [name, source[name]]));
const fieldsOfKeys = ['name', 'createdAt', 'testedAt', 'problem'];
const cloudFields = ['accountId', 'accountName', 'gatewayId', 'secretsStoreId', 'relayScopes', 'relayGrant'];
const safeCounts = counts => Object.fromEntries(Object.entries(counts ?? {}).filter(([, count]) => Number.isFinite(count)));

/** Snapshot only the legacy metadata schema. Credential values, OAuth and relay tokens are never read into the snapshot. */
export function legacyMetadata(raw) {
  const cloud = raw.storage?.cloudflare;
  return { version: 1, storage: { ...fields(raw.storage, ['selected', 'moveFromThisPc', 'notice']),
    cloudflare: { ...fields(cloud, cloudFields), secrets: Object.fromEntries(Object.entries(cloud?.secrets ?? {}).map(([id, value]) => [id, fields(value, ['secretId', 'configId', 'name', 'createdAt'])])) } },
    providers: (raw.providers ?? []).map(entry => ({ ...fields(entry, ['id', 'enabled', 'models', 'defaultModel', 'imageModel', 'offCloudKeys']),
      ...(entry.key ? { key: fields(entry.key, ['state', ...fieldsOfKeys]) } : {}),
      ...(Array.isArray(entry.keys) ? { keys: entry.keys.map(key => fields(key, ['id', 'enabled', ...fieldsOfKeys])) } : {}) })),
    usage: Object.fromEntries(Object.entries(raw.usage ?? {}).map(([month, bucket]) => [month, Object.fromEntries(['providers', 'apps', 'keys'].filter(key => bucket[key]).map(key => [key, safeCounts(bucket[key])]))])),
    ...(raw.relay ? { relay: fields(raw.relay, ['address', 'script', 'tokenId']) } : {}) };
}

/** Uses only recorded Cloudflare ownership, and checks local credentials without copying or deleting a value. */
export async function splitLegacy(metadata, hasLocal, knownProvider) {
  const state = emptyState();
  const cloud = state.storage.cloudflare = metadata.storage.cloudflare;
  if (metadata.relay) state.relay = metadata.relay;
  const secrets = cloud.secrets = Object.fromEntries(Object.entries(cloud.secrets).map(([id, value]) => [id.includes(':') ? id : `${id}:default`, value]));
  const hasCloudFacts = cloud.accountId || cloud.accountName || cloud.gatewayId || cloud.secretsStoreId || Object.keys(secrets).length || state.relay?.address || state.relay?.script;
  const selected = STORAGE_IDS.includes(metadata.storage.selected) ? metadata.storage.selected : hasCloudFacts ? CLOUDFLARE : THIS_PC;
  const prior = metadata.storage.moveFromThisPc ? THIS_PC : selected;
  const legacy = state.legacy = { selected, providers: {} };
  const providers = new Map(metadata.providers.filter(entry => knownProvider(entry.id)).map(entry => [entry.id, entry]));
  for (const address of Object.keys(secrets)) {
    const [id] = address.split(':');
    if (!providers.has(id) && knownProvider(id)) providers.set(id, { id });
  }
  for (const [id, entry] of providers) {
    const listed = entry.keys ?? (entry.key?.state === 'saved' ? [{ id: 'default', ...fields(entry.key, fieldsOfKeys) }] : []);
    const keys = new Map(listed.map(key => [key.id, key]));
    for (const address of Object.keys(secrets)) if (address.startsWith(`${id}:`)) {
      const keyId = address.slice(id.length + 1);
      if (!keys.has(keyId)) keys.set(keyId, { id: keyId });
    }
    const perStore = { [THIS_PC]: [], [CLOUDFLARE]: [] };
    const choices = [], occupied = new Set(keys.keys());
    const base = { id, models: entry.models ?? [], defaultModel: entry.defaultModel ?? '', imageModel: entry.imageModel ?? '', values: {} };
    const source = new Map();
    for (const [keyId, key] of keys) {
      const record = secrets[`${id}:${keyId}`], local = await hasLocal(id, keyId);
      const enabled = entry.enabled !== false && key.enabled !== false;
      const stored = { ...key, enabled };
      const remote = !!(record?.secretId || record?.configId);
      // A stopped move can have the same legacy id in both stores. Keep the Worker alias and the credential target unchanged.
      let localId = keyId;
      if (local && remote) {
        do { localId = `pc-${localId}`; } while (occupied.has(localId));
        occupied.add(localId);
      }
      if (local) perStore[THIS_PC].push(localId === keyId ? stored : { ...stored, id: localId, credentialId: keyId });
      if (remote) perStore[CLOUDFLARE].push({ ...stored, enabled: enabled && !entry.offCloudKeys?.includes(keyId) });
      const storage = local && remote ? prior : local ? THIS_PC : remote ? CLOUDFLARE : prior;
      const choice = { storage, key: storage === THIS_PC ? localId : keyId };
      choices.push([keyId, choice]);
      source.set(keyId, choice);
    }
    const defaults = perStore[prior].find(key => key.enabled && (prior === THIS_PC || secrets[`${id}:${key.id}`]?.secretId && secrets[`${id}:${key.id}`]?.configId));
    const waitingOnPc = metadata.storage.moveFromThisPc && perStore[THIS_PC].length;
    const defaultStorage = defaults || waitingOnPc ? prior : selected;
    legacy.providers[id] = { defaultStorage, keys: Object.fromEntries(choices) };
    for (const storage of STORAGE_IDS) if (perStore[storage].length || (storage === prior && metadata.providers.some(provider => provider.id === id))) {
      state.stores[storage].providers.push({ ...structuredClone(base), keys: perStore[storage] });
    }
    for (const [month, bucket] of Object.entries(metadata.usage)) {
      const counts = bucket.keys ?? Object.fromEntries(Object.entries(bucket.providers ?? {}).map(([provider, total]) => [`${provider}:default`, total]));
      for (const [address, total] of Object.entries(counts)) if (address.startsWith(`${id}:`)) {
        const keyId = address.slice(id.length + 1), { storage, key } = source.get(keyId) ?? { storage: prior, key: keyId };
        const out = state.stores[storage].usage[month] ??= { providers: {}, apps: {}, keys: {} };
        out.keys[`${id}:${key}`] = total;
        out.providers[id] = (out.providers[id] ?? 0) + total;
      }
    }
  }
  // Old per-app totals were not attributed to keys or stores. They remain in the backup, not mixed into new store totals.
  return state;
}
