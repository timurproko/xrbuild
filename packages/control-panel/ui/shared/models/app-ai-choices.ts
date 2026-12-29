export type AppAiStorage = 'this-pc' | 'cloudflare';
export interface AiModelChoices { models: string[]; defaultModel: string }
export interface AiProviderOffer extends AiModelChoices {
  id: string;
  label: string;
  imageModel: string;
  canImage: boolean;
  keys: Array<{ id: string; name: string } & Partial<AiModelChoices>>;
}
export interface AppAiSettings {
  enabled: boolean;
  storage?: AppAiStorage;
  provider: string;
  key: string;
  model: string;
  maxTokens: number;
  callsPerMinute: number;
}
export type AppStoreOffers = Partial<Record<AppAiStorage, AiProviderOffer[] | null>>;
export const STORES = ['this-pc', 'cloudflare'] as const;
export const availableOffers = (providers: AiProviderOffer[] = []) => providers.filter(provider => provider.keys.length > 0);
export function modelsForKey(provider: AiProviderOffer, key: string) {
  const chosen = key ? provider.keys.find(item => item.id === key) : provider.keys[0];
  const models = chosen?.models ?? provider.models;
  const model = chosen?.defaultModel ?? provider.defaultModel;
  return { models, defaultModel: models.includes(model) ? model : '' };
}

export function effectiveChatModel(provider: AiProviderOffer, key: string, model: string) {
  const choices = modelsForKey(provider, key);
  return choices.models.includes(model) ? model : choices.defaultModel;
}

/** A deliberate upstream pick fills its dependants from the chosen store, never from another store. */
export function routeFor(storage: AppAiStorage, provider: AiProviderOffer) {
  return { storage, provider: provider.id, key: provider.keys[0]!.id, model: '' };
}

/** Used by the app view, Run and Build. A missing model falls back on the same key; never replace the store, provider or key. */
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
  const model = effectiveChatModel(provider, key.id, settings.model);
  if (model !== settings.model) patch.model = model;
  return Object.keys(patch).length ? patch : undefined;
}
