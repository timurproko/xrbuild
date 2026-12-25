// The packaged app's side of the AI relay. A package carries only the relay's address and the app id (`__APP_AI__`); the
// device makes its own pass (a P-256 key that cannot be exported), registers the public half, and signs every call.
// No provider key, token or private key is ever in the page or its storage as readable text.
// The signed string is defined by the relay's protocol file; `relay-client.test.ts` checks the two agree.

export type RelayPlatform = 'station' | 'desktop' | 'headset' | 'page';
export interface AppAiConfig { relay: string; app: string; platform: RelayPlatform; name?: string }
export interface PublicPassKey { kty: 'EC'; crv: 'P-256'; x: string; y: string }

/** Where a device keeps its pass. The private half never leaves it: callers only ask it to sign. */
export interface PassStore {
  publicKey(): Promise<PublicPassKey>;
  /** An IEEE P1363 (r then s) ECDSA P-256 / SHA-256 signature. */
  sign(bytes: Uint8Array): Promise<Uint8Array>;
}

const PROTOCOL = 'app-relay-v1';
const encoder = new TextEncoder();

export function toBase64Url(bytes: ArrayBuffer | Uint8Array): string {
  let text = '';
  for (const byte of new Uint8Array(bytes)) text += String.fromCharCode(byte);
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
const hex = (bytes: ArrayBuffer) => [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, '0')).join('');

export async function deviceIdOf(key: PublicPassKey): Promise<string> {
  const text = JSON.stringify({ crv: key.crv, kty: key.kty, x: key.x, y: key.y });
  return hex(await crypto.subtle.digest('SHA-256', encoder.encode(text))).slice(0, 32);
}

export async function signingString(input: { method: string; path: string; app: string; device: string; time: number; nonce: string; body: string }): Promise<string> {
  const bodyHash = hex(await crypto.subtle.digest('SHA-256', encoder.encode(input.body)));
  return [PROTOCOL, input.method.toUpperCase(), input.path, input.app, input.device, String(input.time), input.nonce, bodyHash].join('\n');
}

/** Reads the stamp a build wrote into the page; null where there is none (a run from the panel, a plain browser tab). */
export function appAiConfig(source: unknown = (globalThis as { __APP_AI__?: unknown }).__APP_AI__): AppAiConfig | null {
  const value = source as Partial<AppAiConfig> | undefined;
  if (!value || typeof value.relay !== 'string' || typeof value.app !== 'string') return null;
  if (!['station', 'desktop', 'headset', 'page'].includes(value.platform as string)) return null;
  try { const url = new URL(value.relay); if (url.protocol !== 'https:' && url.hostname !== '127.0.0.1' && url.hostname !== 'localhost') return null; } catch { return null; }
  return { relay: value.relay.replace(/\/+$/, ''), app: value.app, platform: value.platform as RelayPlatform, ...(typeof value.name === 'string' ? { name: value.name } : {}) };
}

/** A pass held as a non-extractable WebCrypto key in IndexedDB: the page can use it to sign but cannot read it out. */
export function webCryptoPass(options: { database?: string; indexedDB?: IDBFactory } = {}): PassStore {
  const name = options.database ?? 'app-pass';
  let loading: Promise<CryptoKeyPair> | null = null;
  const open = () => new Promise<IDBDatabase>((resolve, reject) => {
    const request = (options.indexedDB ?? indexedDB).open(name, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('keys');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const request = <T>(database: IDBDatabase, mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>) => new Promise<T>((resolve, reject) => {
    const done = run(database.transaction('keys', mode).objectStore('keys'));
    done.onsuccess = () => resolve(done.result);
    done.onerror = () => reject(done.error);
  });
  async function pair(): Promise<CryptoKeyPair> {
    const database = await open();
    try {
      const found = await request<CryptoKeyPair | undefined>(database, 'readonly', store => store.get('pass'));
      if (found) return found;
      const made = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']) as CryptoKeyPair;
      await request(database, 'readwrite', store => store.put(made, 'pass'));
      // Two tabs can race to make the first key; the stored one wins so every tab signs with the same pass.
      return await request<CryptoKeyPair>(database, 'readonly', store => store.get('pass')) ?? made;
    } finally { database.close(); }
  }
  const keys = () => loading ??= pair().catch(error => { loading = null; throw error; });
  return {
    async publicKey() {
      const jwk = await crypto.subtle.exportKey('jwk', (await keys()).publicKey);
      return { kty: 'EC', crv: 'P-256', x: jwk.x!, y: jwk.y! };
    },
    async sign(bytes) { return new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, (await keys()).privateKey, bytes as BufferSource)); },
  };
}

export interface RelayRegistration { state: 'approved' | 'waiting' | 'denied' | 'revoked'; code?: string }

function deviceName(config: AppAiConfig): string {
  if (config.name) return config.name.slice(0, 80);
  const agent = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  const browser = /OculusBrowser\/([\d.]+)/.exec(agent) ? 'Quest browser' : /Chrome\/([\d]+)/.exec(agent)?.[0]?.replace('/', ' ') ?? 'Browser';
  return `${config.platform[0].toUpperCase()}${config.platform.slice(1)} · ${browser}`;
}

/** A signed channel to the relay. `register` is idempotent and remembered for the page's life. */
export function createRelayChannel(config: AppAiConfig, options: { pass?: PassStore; fetch?: typeof fetch; now?: () => number } = {}) {
  const pass = options.pass ?? webCryptoPass(), now = options.now ?? Date.now;
  let identity: Promise<{ key: PublicPassKey; id: string }> | null = null, registration: Promise<RelayRegistration> | null = null;
  const who = () => identity ??= pass.publicKey().then(async key => ({ key, id: await deviceIdOf(key) }), error => { identity = null; throw error; });
  async function signed(path: string, payload: unknown, signal?: AbortSignal): Promise<Response> {
    const { id } = await who(), body = JSON.stringify(payload), time = now();
    const nonce = toBase64Url(crypto.getRandomValues(new Uint8Array(16)));
    const text = await signingString({ method: 'POST', path, app: config.app, device: id, time, nonce, body });
    const signature = toBase64Url(await pass.sign(encoder.encode(text)));
    // No credentials and no preflight-triggering content type beyond the signed headers: the relay answers CORS for them.
    return (options.fetch ?? globalThis.fetch)(`${config.relay}${path}`, { method: 'POST', credentials: 'omit', signal, body,
      headers: { 'x-app-id': config.app, 'x-app-device': id, 'x-app-time': String(time), 'x-app-nonce': nonce, 'x-app-signature': signature } });
  }
  function register(signal?: AbortSignal): Promise<RelayRegistration> {
    return registration ??= (async () => {
      const { key } = await who();
      const response = await signed('/v1/register', { app: config.app, name: deviceName(config), platform: config.platform, key }, signal);
      const body = await response.json().catch(() => null) as { state?: RelayRegistration['state']; code?: string; error?: string } | null;
      if (!response.ok || !body?.state) throw new Error(body?.error ?? `The relay answered ${response.status}`);
      return { state: body.state, ...(body.code ? { code: body.code } : {}) };
    })().catch(error => { registration = null; throw error; });
  }
  return { register, call: (payload: unknown, signal?: AbortSignal) => register(signal).then(() => signed('/v1/ai', payload, signal)) };
}

/** The stamp a build writes into a page so the app can reach its relay: the address and app id, nothing secret. */
export function aiDocument(html: string, config: AppAiConfig | undefined): string {
  const clean = html.replace(/<!--app-ai--><script>[\s\S]*?<\/script><!--\/app-ai-->/g, '');
  if (!config) return clean;
  const block = `<!--app-ai--><script>globalThis.__APP_AI__=${JSON.stringify({ relay: config.relay, app: config.app, platform: config.platform }).replace(/</g, '\\u003c')};</script><!--/app-ai-->`;
  return /<head(?:\s[^>]*)?>/i.test(clean) ? clean.replace(/<head(?:\s[^>]*)?>/i, head => head + block) : block + clean;
}
