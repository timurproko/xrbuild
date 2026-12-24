// Keys in Windows Credential Manager for this user on this PC. Only this process's plugin reads them back.
const target = providerId => `xr-build/agents/key/${providerId}`;

export function thisPcStore({ credentials, problem = '' }) {
  return {
    id: 'this-pc', label: 'This PC', note: 'Keys stay in Windows Credential Manager for this user. Packaged apps cannot use them.',
    fields: [],
    describe: () => credentials && !problem ? { state: 'ready' } : { state: 'unavailable', problem: problem || 'Windows Credential Manager is not available here.' },
    async saveKey(providerId, key) { await credentials.set(target(providerId), key); },
    async removeKey(providerId) { await credentials.delete(target(providerId)); },
    async route(_adapter, providerId) {
      const key = await credentials.get(target(providerId));
      if (!key) return null;
      return { key, headers: {} };
    },
  };
}
