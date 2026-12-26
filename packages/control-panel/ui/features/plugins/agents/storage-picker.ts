import type { AppAiStorage, KeyStorageOption } from '../../../../src/agents-contract.ts';

// A page preference only, never persisted with keys or app settings.
const views = new Map<string, AppAiStorage>();
export const agentsStorageView = (owner: string) => views.get(owner) ?? 'this-pc';
export const setAgentsStorageView = (owner: string, storage: AppAiStorage) => { views.set(owner, storage); };
export const isAiStorage = (id: string): id is AppAiStorage => id === 'this-pc' || id === 'cloudflare';
const defaults = [{ id: 'this-pc', label: 'This PC', note: '' }, { id: 'cloudflare', label: 'Cloudflare', note: '' }];

/** Keep mark space in the open list even when signed out. The shared Select never reserves it in the closed field. */
export function storagePicker(options: KeyStorageOption[] | undefined, selected: AppAiStorage) {
  const stores = options?.length ? options : defaults;
  const cloud = stores.find(store => store.id === 'cloudflare') as KeyStorageOption | undefined;
  const signedIn = cloud?.state === 'ready';
  const labels = Object.fromEntries(stores.map(store => [store.id, store === cloud && signedIn && cloud.account ? `${store.label} (${cloud.account})` : store.label]));
  return { options: stores.map(store => store.id), labels, marks: signedIn ? { cloudflare: 'ok' } : {} as Record<string, string>,
    markLabels: signedIn ? { cloudflare: 'Signed in' } : undefined,
    title: selected === 'cloudflare' && signedIn && cloud.account ? labels.cloudflare : undefined,
    buttonAttributes: { 'aria-label': 'Key storage', 'aria-description': selected === 'cloudflare' && signedIn ? `${labels.cloudflare}, Signed in` : undefined } };
}
