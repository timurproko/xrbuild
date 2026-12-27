// The versioned agents contract (version 1) between core and an Agents plugin. Core never names a provider: it knows
// roles (a provider id the plugin lists, a model it offers) and these shapes. The plugin exposes two things on its
// panel-extension instance:
//   1. `request(action, method, body)` - the JSON operations the Settings > Agents page uses (AGENTS_ACTIONS).
//   2. `agents` - the in-process service panel features and the app AI route call (AgentsServiceV1).
// No prompt, answer, image or key is ever kept by either side; only token counts are.

export const AGENTS_CONTRACT_VERSION = 1;
/** The panel-extension owner id (plugin id) core looks up for the contract. */
export const AGENTS_PLUGIN_ID = 'agents';

// ---- Settings page operations: GET/POST /api/panel-extensions/<owner>/<action> ----

export type KeyStorageId = string;
export const APP_AI_STORAGES = ['this-pc', 'cloudflare'] as const;
export type AppAiStorage = typeof APP_AI_STORAGES[number];
export type StorageStateName = 'ready' | 'signed-out' | 'signing-in' | 'unavailable';
export interface KeyStorageOption { id: KeyStorageId; label: string; note: string; state?: StorageStateName; account?: string }

/** A setting an adapter (provider or key store) declares; the page draws it with the shared property renderer. */
export interface AgentsFieldDecl { key: string; label: string; type: 'text' | 'select' | 'number'; hint?: string; options?: Array<{ value: string; label: string }>; placeholder?: string; required?: boolean }

export interface KeyStorageState {
  selected: KeyStorageId;
  /** Every store the plugin supports, the first being the recommended one. */
  options: KeyStorageOption[];
  state: StorageStateName;
  /** Present when signed in, for example "Studio account". */
  account?: string;
  /** A temporary Credential Manager read failure; the panel may poll without another sign-in. */
  retryable?: boolean;
  /** Why the store cannot be used yet; also the reason Add key stays off. */
  problem?: string;
  /** While `signing-in`: where the person finishes the sign-in. */
  signInUrl?: string;
  /** What the sign-in button says, when the store has one (absent: nothing to sign in to). */
  signInLabel?: string;
  fields?: AgentsFieldDecl[];
  values?: Record<string, string>;
}

export interface ProviderCatalogEntry {
  id: string;
  label: string;
  /** The Add provider picker's group heading. */
  group: 'API key' | 'Agent tool on this PC';
  keyUrl?: string;
  keyPrefix?: string;
  canImage: boolean;
  fields?: AgentsFieldDecl[];
}

/** One saved key of a provider. `id` names it to calls and apps and is never reused for another key. */
export interface ProviderKey { id: string; name: string; enabled?: boolean; createdAt?: string; hint?: string; testedAt?: string; problem?: string; tokensMonth: number }

export interface ProviderState {
  id: string;
  label: string;
  /** @deprecated Older services report a provider switch. New services enable keys individually. */
  enabled?: boolean;
  /** In the order added; the first enabled key is the provider's default key. */
  keys: ProviderKey[];
  /** The sum of every key's tokens this month. */
  tokensMonth: number;
  models: string[];
  defaultModel: string;
  imageModel: string;
  /** The models that make images; empty while none is known. */
  imageModels: string[];
  canImage: boolean;
  /** At least one enabled key, with the store ready. */
  ready: boolean;
  fields?: AgentsFieldDecl[];
  values?: Record<string, string>;
}

export type RelayStateName = 'waiting-storage' | 'needs-cloudflare' | 'not-set-up' | 'starting' | 'checking' | 'unreachable' | 'ready';
export interface RelayDevice { id: string; app: string; name: string; platform: string; state: 'approved' | 'waiting' | 'denied' | 'revoked'; createdAt: number; lastCallAt?: number; tokensMonth: number; /** The 4-character code a waiting device shows, so the person can match it. */ code?: string }
/** The relay that lets packaged apps use AI with no key in the package. `fields` are every value it follows, each with what it does. */
export interface RelayView { state: RelayStateName; problem?: string; address?: string; retryAfterMs?: number; price: string; /** Whether the Cloudflare sign-in already holds the extra permissions setting up the relay needs. */ permissions: boolean; authorizing?: boolean; authorizationUrl?: string; settingUp?: boolean; setupProblem?: string; setupHelp?: 'workers-dashboard'; fields: AgentsFieldDecl[]; values?: Record<string, string>; devices?: RelayDevice[] }
export interface KeyNameRule { pattern: string; maxLength: number; characters: string; length: string }
export interface AgentsState { version: 1; storage: KeyStorageState; catalog: ProviderCatalogEntry[]; providers: ProviderState[]; keyNameRule?: KeyNameRule; relay?: RelayView }

/**
 * GET state (This PC) or state/<storage>. POST operations take a `storage` field (default This PC).
 * POST storage/select {id} is a compatibility read of a view; it never changes a setting.
 * POST storage/sign-in {}       POST storage/sign-out {}   POST storage/update {values}
 * POST storage/cancel-sign-in {} - stops a first sign-in without signing out an active account
 * POST provider/add {id, values?} POST provider/remove {id}     POST provider/update {id, defaultModel?, imageModel?, values?}
 * POST key/test {id, keyId?, key?}  - tests the typed key, or the saved key `keyId` (the default key when absent)
 * POST key/save {id, key, name?, keyId?}  - tests first and saves only when the provider accepts it: with `keyId` it
 *      replaces that key, keeping its name, and otherwise adds a key named `name`, unique among all saved keys
 * POST key/update {id, keyId, enabled}   POST key/remove {id, keyId}
 * POST key/refresh {}  POST relay/refresh {}  — explicit checks bypass the normal throttle and return refreshProblem if inconclusive.
 * POST relay/authorize {consent?: true} - extra permissions; consent also allows automatic setup after this grant
 * POST relay/cancel-authorize {} - cancels only the extra grant, keeping the active login
 * POST relay/setup {consent: true}   POST relay/remove {}   POST relay/settings {values}   POST relay/device {id, action: allow|deny|revoke}
 * Each answers the new AgentsState, plus `result` for the key operations.
 */
export const AGENTS_ACTIONS = ['state', 'storage/select', 'storage/sign-in', 'storage/cancel-sign-in', 'storage/sign-out', 'storage/update', 'provider/add', 'provider/remove', 'provider/update', 'key/test', 'key/save', 'key/update', 'key/remove', 'key/refresh', 'relay/refresh', 'relay/authorize', 'relay/cancel-authorize', 'relay/setup', 'relay/remove', 'relay/settings', 'relay/device'] as const;
export interface KeyResult { ok: boolean; problem?: string; models?: string[]; status?: number; field?: 'name' | 'key' }
export type AgentsAnswer = AgentsState & { result?: KeyResult; refreshProblem?: string };

// ---- In-process service ----

export type AiContentPart = { type: 'text'; text: string } | { type: 'image'; mime: string; dataBase64: string };
export interface AiMessage { role: 'user' | 'assistant'; content: string | AiContentPart[] }
export interface AiChatCall {
  provider: string;
  /** Omit to use the calling app’s storage, or This PC for a non-app caller. */
  storage?: AppAiStorage;
  /** A saved key's id; absent or empty: the provider's default key. A key that is not saved is refused, never replaced. */
  key?: string;
  /** Empty: the provider's default model. */
  model?: string;
  system?: string;
  messages: AiMessage[];
  /** Ask for JSON matching this schema. */
  jsonSchema?: { name: string; schema: Record<string, unknown> };
  maxTokens: number;
  /** Who is counted for the tokens (an app id or a feature name); never a prompt. */
  usageApp: string;
}
export interface AiUsage { inputTokens: number; outputTokens: number }
export interface AiChatResult { text: string; json?: unknown; usage: AiUsage; model: string }
export interface AiImageCall { provider: string; storage?: AppAiStorage; key?: string; model?: string; prompt: string; size?: '1024x1024' | '1536x1024' | '1024x1536'; usageApp: string }
export interface AiImageResult { mime: string; dataBase64: string; usage: AiUsage; model: string }
export interface DisabledAiKey { provider: string; id: string; name: string }
export interface AiModelChoices { models: string[]; defaultModel: string }
export interface AiProviderOffer extends AiModelChoices { id: string; label: string; imageModel: string; canImage: boolean; /** Enabled keys in provider order. Older services provide model choices only on the provider. */ keys: Array<{ id: string; name: string } & Partial<AiModelChoices>> }
export interface AiAvailability {
  available: boolean; reason?: string; storageOptions?: KeyStorageOption[];
  /** Whether each store has an enabled key; null means it cannot be read now. */
  storeProviders?: Record<AppAiStorage, boolean | null>;
  /** Local offers for all stores. Unknown is not an empty store and never replaces an app's saved choice. */
  storeOffers?: Record<AppAiStorage, AiProviderOffer[] | null>;
  /** Not offered as choices; reported only to diagnose an app's saved choice. */
  disabledKeys?: DisabledAiKey[];
  providers: AiProviderOffer[];
}

export interface AgentsServiceV1 {
  version: 1;
  availability(storage?: AppAiStorage): Promise<AiAvailability>;
  /** Optional, throttled check for externally removed Cloudflare keys when settings are opened or refocused. */
  reconcileCloudflareOffers?(): Promise<void>;
  /** The fixed migration choice for a setting that predates per-app storage; never checks remote services. */
  legacyChoice?(provider: string, key: string): Promise<{ storage: AppAiStorage; key: string }>;
  /** `onText` receives answer text as it streams; the promise resolves with the whole answer. Rejects with AgentsCallError. */
  chat(call: AiChatCall, options: { signal: AbortSignal; onText?: (text: string) => void }): Promise<AiChatResult>;
  image(call: AiImageCall, options: { signal: AbortSignal }): Promise<AiImageResult>;
  /** The relay of packaged apps; absent in a plugin without one. */
  relay?: { address(): string | null; syncApp(appId: string, config: RelayAppConfig): Promise<void> };
}
/** What the relay lets one app do; the model is concrete, so the relay never guesses a default. `key` empty: the provider's default key. */
export interface RelayAppConfig { enabled: boolean; provider: string; key: string; model: string; imageModel: string; maxTokens: number; callsPerMinute: number }

/** A refused or failed call; `message` is safe to show (it never holds a key or a prompt). */
export class AgentsCallError extends Error {
  readonly status: number;
  constructor(message: string, status = 502) { super(message); this.name = 'AgentsCallError'; this.status = status; }
}

// ---- The app route: POST /api/app-ai (text/plain JSON body, the run scope in the query like the other app routes) ----

export type AppAiRequest =
  | { op: 'available' }
  | { op: 'chat'; messages: AiMessage[]; system?: string; jsonSchema?: { name: string; schema: Record<string, unknown> }; maxTokens?: number; stream?: boolean }
  | { op: 'image'; prompt: string; size?: AiImageCall['size'] };
/** `available`/`image`: one JSON document. `chat` with stream: application/x-ndjson lines {text}, then {done:true,result} or {error}. */
export interface AppAiAvailable { available: boolean; reason?: string; provider?: string; model?: string; images: boolean }

/** The per-app AI settings, kept beside the app's working copy on this PC (never in a preset, manifest or package). */
/** `key`: a saved key's id, or empty for the provider's default key. */
export interface AppAiSettings { enabled: boolean; storage?: AppAiStorage; provider: string; key: string; model: string; maxTokens: number; callsPerMinute: number }
export type AiPackagingWarning = 'local-storage' | 'relay-not-configured';
export const APP_AI_DEFAULTS: AppAiSettings = { enabled: false, storage: 'this-pc', provider: '', key: '', model: '', maxTokens: 2048, callsPerMinute: 10 };
export const APP_AI_LIMITS = { maxTokens: { min: 16, max: 32768 }, callsPerMinute: { min: 1, max: 600 } } as const;
