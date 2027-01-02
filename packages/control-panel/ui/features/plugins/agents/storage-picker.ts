import type { AppAiStorage, KeyStorageOption } from '../../../../src/agents-contract.ts';
import { readStored, writeStored } from '../../../shared/storage.ts';

export const isAiStorage = (id: unknown): id is AppAiStorage => id === 'this-pc' || id === 'cloudflare';

// A named target is reusable for this same-origin link. Do not add noopener/noreferrer, which treat it as _blank.
export const AI_SETTINGS_TARGET = 'xrb-ai-settings';
export const aiSettingsHref = (storage: AppAiStorage) => `/plugins/?${new URLSearchParams({ plugin: 'bundled:agents', storage })}`;

// Browser view only, never persisted with keys or app settings. If storage is blocked, keep the choice in this document.
const views = new Map<string, AppAiStorage>();
const viewKey = (workspace: string | null, owner: string) => `panel.agents.storage:${encodeURIComponent(workspace ?? '')}:${owner}`;
export function agentsStorageView(workspace: string | null, owner: string): AppAiStorage {
  const key = viewKey(workspace, owner), value = views.get(key) ?? (workspace ? readStored(key) : null);
  return isAiStorage(value) ? value : 'this-pc';
}
export function setAgentsStorageView(workspace: string | null, owner: string, storage: AppAiStorage) {
  const key = viewKey(workspace, owner);
  views.set(key, storage);
  if (workspace) writeStored(key, storage);
}

export type AgentsViewTab = 'settings' | 'keys' | 'devices';
const tabKey = (workspace: string | null, owner: string) => `panel.agents.tab:${encodeURIComponent(workspace ?? '')}:${owner}`;
const tabs = new Map<string, AgentsViewTab>();
export const agentsTab = (workspace: string | null, owner: string): AgentsViewTab => {
  const key = tabKey(workspace, owner);
  const tab = tabs.get(key) ?? (workspace ? readStored(key) : null);
  return tab === 'keys' || tab === 'devices' ? tab : 'settings';
};
export function setAgentsTab(workspace: string | null, owner: string, tab: AgentsViewTab) {
  const key = tabKey(workspace, owner);
  tabs.set(key, tab);
  if (workspace) writeStored(key, tab);
}

// A link to AI Settings chooses the store from outside the AI section, which page redraws keep: it is drawn anew for a new link.
let linked = 0;
export const agentsLinkRevision = () => linked;
export function linkAgentsView(workspace: string | null, owner: string, storage: AppAiStorage) {
  setAgentsStorageView(workspace, owner, storage);
  setAgentsTab(workspace, owner, 'settings');
  linked++;
}

// Resolve the live workspace before reading any preference, including after a fresh document or a panel restart.
let workspace: string | undefined, pending: Promise<string | null> | null = null;
export const knownAgentsWorkspace = () => workspace;
export function readAgentsWorkspace(): Promise<string | null> {
  if (workspace) return Promise.resolve(workspace);
  return pending ??= fetch('/api/ping', { cache: 'no-store', signal: AbortSignal.timeout(2000) })
    .then(async answer => {
      if (!answer.ok) return null;
      const ping = await answer.json();
      if (typeof ping.workspace === 'string' && ping.workspace) return workspace = ping.workspace;
      return null;
    }).catch(() => null).finally(() => { pending = null; });
}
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
