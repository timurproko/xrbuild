// Keys in Windows Credential Manager for this user on this PC. Only this process's plugin reads them back.
// The `default` key keeps the credential name the single-key version used, so a key saved by it is still found.
const target = (providerId, keyId) => keyId === 'default' ? `xr-build/agents/key/${providerId}` : `xr-build/agents/key/${providerId}/${keyId}`;

export function thisPcStore({ credentials, problem = '' }) {
  /** A key read once stays in this process's memory, so a call does not start PowerShell. Dropped on replace, remove and close. */
  const cache = new Map();
  return {
    forget: () => cache.clear(),
    id: 'this-pc', label: 'This PC', note: 'Keys stay in Windows Credential Manager for this user. Packaged apps cannot use them.',
    fields: [],
    describe: () => credentials && !problem ? { state: 'ready' } : { state: 'unavailable', problem: problem || 'Windows Credential Manager is not available here.' },
    async hasKey(providerId, keyId) { return !!await credentials.get(target(providerId, keyId)); },
    async saveKey(providerId, keyId, key) { await credentials.set(target(providerId, keyId), key); cache.set(target(providerId, keyId), key); },
    async removeKey(providerId, keyId) { cache.delete(target(providerId, keyId)); await credentials.delete(target(providerId, keyId)); },
    async route(_adapter, providerId, keyId) {
      const name = target(providerId, keyId), key = cache.get(name) ?? await credentials.get(name);
      if (!key) return null;
      cache.set(name, key);
      return { key, headers: {} };
    },
  };
}
