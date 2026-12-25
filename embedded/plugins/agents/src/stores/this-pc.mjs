// Keys in Windows Credential Manager for this user on this PC. Only this process's plugin reads them back.
const target = providerId => `xr-build/agents/key/${providerId}`;

export function thisPcStore({ credentials, problem = '' }) {
  /** A key read once stays in this process's memory, so a call does not start PowerShell. Dropped on replace, remove, store switch and close. */
  const cache = new Map();
  return {
    forget: () => cache.clear(),
    id: 'this-pc', label: 'This PC', note: 'Keys stay in Windows Credential Manager for this user. Packaged apps cannot use them.',
    fields: [],
    describe: () => credentials && !problem ? { state: 'ready' } : { state: 'unavailable', problem: problem || 'Windows Credential Manager is not available here.' },
    async saveKey(providerId, key) { await credentials.set(target(providerId), key); cache.set(providerId, key); },
    async removeKey(providerId) { cache.delete(providerId); await credentials.delete(target(providerId)); },
    async route(_adapter, providerId) {
      const key = cache.get(providerId) ?? await credentials.get(target(providerId));
      if (!key) return null;
      cache.set(providerId, key);
      return { key, headers: {} };
    },
  };
}
