// An app's AI switch and limits, kept beside its working copy on this PC: never part of a preset, a manifest or a package.
import { HttpError } from './http.ts';
import { portableRunCompanion, type PortableRunAppScope, type PortableRunCompanionFile } from './portable-run-store.ts';
import { APP_AI_DEFAULTS, APP_AI_LIMITS, APP_AI_STORAGES, type AgentsServiceV1, type AppAiSettings, type AppAiStorage } from './agents-contract.ts';

const KEYS = ['enabled', 'storage', 'provider', 'key', 'model', 'modelCleared', 'maxTokens', 'callsPerMinute'] as const;
const whole = (value: unknown, { min, max }: { min: number; max: number }) => typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
const text = (value: unknown) => typeof value === 'string' && value.length <= 120 && !/[\x00-\x1f\x7f]/.test(value);

/** Throws a plain Error naming the first bad field; callers map it to 400 or to an unreadable document. */
function checked(raw: Record<string, unknown>): AppAiSettings {
  if (typeof raw.enabled !== 'boolean') throw new Error('Allow AI must be on or off');
  // Settings saved before keys could be chosen have no `key`: they use the provider's default key.
  const key = raw.key ?? '';
  if (!text(raw.provider) || !text(key) || !text(raw.model)) throw new Error('Provider, key and model must be short text');
  if (!whole(raw.maxTokens, APP_AI_LIMITS.maxTokens)) throw new Error(`Tokens per call must be a whole number from ${APP_AI_LIMITS.maxTokens.min} to ${APP_AI_LIMITS.maxTokens.max}`);
  if (!whole(raw.callsPerMinute, APP_AI_LIMITS.callsPerMinute)) throw new Error(`Calls per minute must be a whole number from ${APP_AI_LIMITS.callsPerMinute.min} to ${APP_AI_LIMITS.callsPerMinute.max}`);
  const storage = raw.storage as AppAiStorage | undefined;
  if (storage !== undefined && !APP_AI_STORAGES.includes(storage)) throw new Error('Choose This PC or Cloudflare for key storage');
  if (raw.modelCleared !== undefined && typeof raw.modelCleared !== 'boolean') throw new Error('Model choice must be a boolean');
  return { enabled: raw.enabled, ...(storage ? { storage } : {}), provider: raw.provider as string, key: key as string, model: raw.model as string, ...(!raw.model && raw.modelCleared === true ? { modelCleared: true } : {}), maxTokens: raw.maxTokens as number, callsPerMinute: raw.callsPerMinute as number };
}

export const APP_AI_COMPANION = {
  name: 'run-ai.json', label: 'The app\'s AI settings', keys: KEYS,
  parse: raw => checked(raw),
} satisfies PortableRunCompanionFile<AppAiSettings>;

export interface AppAiSettingsView { settings: AppAiSettings; revision: string; storageChosen: boolean }
// Older app saves wrote the implicit This PC default even when no route had ever been chosen.
const storageChosen = (settings: AppAiSettings | null | undefined) => !!settings && (settings.storage === 'cloudflare' || !!(settings.provider || settings.key || settings.model));
export async function readAppAiSettings(workspace: string, app: PortableRunAppScope): Promise<AppAiSettingsView> {
  const { value, revision } = await portableRunCompanion(workspace, app, APP_AI_COMPANION).read();
  return { settings: value ?? { ...APP_AI_DEFAULTS }, revision, storageChosen: storageChosen(value) };
}
/** Old saves resolve against the immutable ownership snapshot, not against today's keys or the Plugins view. */
export async function resolveAppAiStorage(settings: AppAiSettings, service: AgentsServiceV1 | null): Promise<AppAiSettings> {
  if (settings.storage || !service?.legacyChoice) return settings;
  try { return { ...settings, ...await service.legacyChoice(settings.provider, settings.key) }; }
  catch (error) {
    if ((error as Error).name === 'Refusal') throw new HttpError(409, (error as Error).message);
    throw error;
  }
}

export async function saveAppAiSettings(workspace: string, app: PortableRunAppScope, settings: unknown, expectedRevision: unknown, service: AgentsServiceV1 | null = null, selectRoute = false): Promise<AppAiSettingsView> {
  if (typeof expectedRevision !== 'string') throw new HttpError(400, 'AI settings revision required');
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) throw new HttpError(400, 'AI settings must be an object');
  const raw = settings as Record<string, unknown>;
  if (Object.keys(raw).some(key => !(KEYS as readonly string[]).includes(key))) throw new HttpError(400, 'Unknown AI setting');
  let value: AppAiSettings;
  try { value = checked(raw); } catch (error) { throw new HttpError(400, (error as Error).message); }
  const previous = await readAppAiSettings(workspace, app);
  const current = await resolveAppAiStorage(previous.settings, service);
  if (selectRoute) {
    if (!value.storage || !service) throw new HttpError(409, 'Choose an available key storage.');
    const offer = await service.availability(value.storage);
    const provider = offer.providers.find(item => item.id === value.provider);
    if (!provider?.keys.some(key => key.id === value.key)) throw new HttpError(409, 'Choose an available provider key.');
    if (value.model && !provider.models.includes(value.model)) throw new HttpError(409, 'Choose an available model.');
  } else if (value.storage && value.storage !== current.storage) value = { ...value, provider: '', key: '', model: '', modelCleared: undefined };
  else if (!value.storage && current.storage) value = { ...value, storage: current.storage };
  const saved = await portableRunCompanion(workspace, app, APP_AI_COMPANION).replace(expectedRevision, value);
  return { settings: saved.value, revision: saved.revision, storageChosen: storageChosen(saved.value) };
}
