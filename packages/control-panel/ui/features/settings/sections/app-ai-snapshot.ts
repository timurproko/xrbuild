import type { AiAvailability, AiProviderOffer, AppAiSettings, AppAiStorage } from '../../../../src/agents-contract.ts';
import { readStored, writeStored } from '../../../shared/storage.ts';
import { modelsForKey } from '../../../shared/models/app-ai-choices.ts';

export type ProviderPresence = Partial<Record<AppAiStorage, boolean>>;
export type AppAiSnapshot = Pick<AiAvailability, 'providers' | 'available' | 'storageOptions' | 'storeOffers'> & { settings: AppAiSettings; presence: ProviderPresence; storageChosen?: boolean };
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
  const { enabled, storage, maxTokens, callsPerMinute, model, provider, key: savedKey } = answer.settings;
  const settings = { enabled, storage, maxTokens, callsPerMinute, provider,
    key: index >= 0 ? cachedKey(index) : savedKey ? 'unavailable' : '', model: chosen && modelsForKey(chosen, savedKey).models.includes(model) ? model : '' };
  const clean = (offer: AiProviderOffer[]) => offer.map(({ id, label, keys, models, defaultModel, imageModel, canImage }) => ({ id, label, models, canImage,
    defaultModel: models.includes(defaultModel) ? defaultModel : '', imageModel: models.includes(imageModel) ? imageModel : '',
    keys: keys.map((key, i) => ({ id: cachedKey(i), name: 'Saved key', models: key.models, defaultModel: key.models?.includes(key.defaultModel ?? '') ? key.defaultModel : undefined })) }));
  const storageOptions = answer.storageOptions?.map(({ id, label, state }) => ({ id, label, state }));
  const storeOffers = answer.storeOffers && Object.fromEntries(Object.entries(answer.storeOffers).map(([id, offer]) => [id, offer && clean(offer)]));
  writeStored(key(workspace, app), JSON.stringify({ available: answer.available, settings, providers: clean(answer.providers), presence, storageChosen: answer.storageChosen, storageOptions, storeOffers }));
}
