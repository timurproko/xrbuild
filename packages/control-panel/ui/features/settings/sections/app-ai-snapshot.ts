import type { AiAvailability, AppAiSettings, AppAiStorage } from '../../../../src/agents-contract.ts';
import { readStored, writeStored } from '../../../shared/storage.ts';

export type ProviderPresence = Partial<Record<AppAiStorage, boolean>>;
export type AppAiSnapshot = Pick<AiAvailability, 'providers' | 'available' | 'storageOptions'> & { settings: AppAiSettings; presence: ProviderPresence };
const key = (workspace: string, app: string) => `panel.appAiView.v1:${JSON.stringify([workspace, app])}`;

export function readAppAiSnapshot(workspace: string, app: string): AppAiSnapshot | null {
  try {
    const view = JSON.parse(readStored(key(workspace, app)) ?? 'null');
    return typeof view?.settings?.enabled === 'boolean' && Array.isArray(view.providers) && view.presence ? view : null;
  } catch { return null; }
}

/** A paint-only snapshot. No revision, sign-in identity, key names, IDs, secrets, or writable source of truth. */
export function rememberAppAiSnapshot(workspace: string | undefined, app: string, answer: Omit<AppAiSnapshot, 'presence'>, presence: ProviderPresence) {
  if (!workspace) return;
  const chosen = answer.providers.find(p => p.id === answer.settings.provider);
  const index = chosen?.keys.findIndex(key => key.id === answer.settings.key) ?? -1;
  const cachedKey = (i: number) => `cached-${i + 1}`;
  const { enabled, storage, maxTokens, callsPerMinute, model } = answer.settings;
  const settings = { enabled, storage, maxTokens, callsPerMinute, provider: chosen?.id ?? '', key: index < 0 ? '' : cachedKey(index), model: chosen?.models.includes(model) ? model : '' };
  const providers = answer.providers.map(({ id, label, keys, models, defaultModel, imageModel, canImage }) => ({ id, label, models, canImage,
    defaultModel: models.includes(defaultModel) ? defaultModel : '', imageModel: models.includes(imageModel) ? imageModel : '',
    keys: keys.map((_, i) => ({ id: cachedKey(i), name: 'Saved key' })) }));
  const storageOptions = answer.storageOptions?.map(({ id, label, state }) => ({ id, label, state }));
  writeStored(key(workspace, app), JSON.stringify({ available: answer.available, settings, providers, presence, storageOptions }));
}
