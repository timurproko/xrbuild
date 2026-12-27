import type { AiProviderOffer, AppAiSettings, AppAiStorage } from '../../src/agents-contract.ts';

export type AppStoreOffers = Partial<Record<AppAiStorage, AiProviderOffer[] | null>>;
export const STORES = ['this-pc', 'cloudflare'] as const;
export const availableOffers = (providers: AiProviderOffer[] = []) => providers.filter(provider => provider.keys.length > 0);
const modelDefault = (provider: AiProviderOffer) => provider.models.includes(provider.defaultModel) ? provider.defaultModel : '';

/** A deliberate upstream pick fills its dependants from the chosen store, never from another store. */
export function routeFor(storage: AppAiStorage, provider: AiProviderOffer) {
  return { storage, provider: provider.id, key: provider.keys[0]!.id, model: modelDefault(provider), modelCleared: false };
}

/** Used by the app view, Run and Build. Fill only absent choices; never silently replace a saved route. */
export function firstRoute(settings: AppAiSettings, offers: AppStoreOffers, chosen: boolean): Partial<AppAiSettings> | undefined {
  const storage = chosen ? settings.storage : STORES.find(id => offers[id]?.length);
  if (!storage) return;
  const list = offers[storage];
  const provider = settings.provider ? list?.find(candidate => candidate.id === settings.provider) : list?.[0];
  const key = settings.key ? provider?.keys.find(candidate => candidate.id === settings.key) : provider?.keys[0];
  if (!provider || !key) return;
  const patch: Partial<AppAiSettings> = {};
  if (!chosen || storage !== settings.storage) patch.storage = storage;
  if (!settings.provider) patch.provider = provider.id;
  if (!settings.key) patch.key = key.id;
  if (!settings.model && !settings.modelCleared && modelDefault(provider)) patch.model = modelDefault(provider);
  return Object.keys(patch).length ? patch : undefined;
}
