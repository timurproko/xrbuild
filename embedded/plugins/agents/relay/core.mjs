// The relay: what a packaged app's AI calls reach instead of a provider. It runs as one Durable Object in the person's
// Cloudflare account (worker.mjs) and, for tests and development, as a local server over the same code (local.mjs).
//   - A device registers with the public half of its pass, signed by that pass. It is approved or waits for Allow.
//   - Every call is signed over method, path, app, device, time, nonce and body. The relay refuses stale and replayed
//     calls, then checks the device, the app, the provider, key and model, and the app's limits, and only then adds the
//     gateway token (held by the Worker alone) and the chosen key's alias, and forwards. Only answers and token counts go back.
//   - The panel sends the ids of the saved keys per provider, never a key. A key id outside that list is refused, because
//     the gateway may answer an unknown alias with the provider's default key.
// Prompts and answers pass through memory only; storage keeps names, states and counts.
import { CallError } from '../src/http.mjs';
import { providerAdapters } from '../src/providers/index.mjs';
import { HEADERS, PLATFORMS, SKEW_MS, deviceIdOf, publicJwk, sha256Hex, signingString, verifySignature } from './protocol.mjs';

/** How long new devices are approved on their own after an AI-enabled build, unless the person stops it sooner. */
export const WINDOW_MS = 24 * 60 * 60_000;
export const WINDOW_ACTIONS = ['accept', 'stop'];
/** `deviceCap`: allowed devices per app. The budgets are tokens (input plus output) per calendar month, per device and per app. */
export const DEFAULT_SETTINGS = { deviceCap: 10, deviceTokenBudget: 200_000, appTokenBudget: 2_000_000, windowUntil: 0 };
export const SETTING_LIMITS = { deviceCap: [1, 100], deviceTokenBudget: [1, 1_000_000_000], appTokenBudget: [1, 1_000_000_000] };
/** Abuse guards, not the person's limits: anyone holding a package can register a key, so unanswered requests are capped per app. */
export const MAX_WAITING_PER_APP = 20;
export const MAX_DEVICES_PER_APP = 500;
/** The code version the admin state reports, so the panel can update a relay set up by an earlier version in place. A relay
 * from before versions existed reports none. */
export const RELAY_VERSION = 3;
export const KEY_DELETED = 'The key chosen for this app was deleted. Choose another key in its AI settings, then build or publish it again.';
const KEY_ID = /^[a-z0-9-]{1,40}$/;
const BODY_MAX = 12 * 1024 * 1024;
const MINUTE = 60_000;
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const IMAGE_SIZES = ['1024x1024', '1536x1024', '1024x1536'];
const APP_ID = /^[a-z0-9][a-z0-9-]{0,62}$/;
const encoder = new TextEncoder();

class Refusal extends Error { constructor(message, status, extra = {}) { super(message); this.status = status; this.extra = extra; } }

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, POST, PUT, OPTIONS', 'access-control-allow-headers': `content-type, authorization, ${Object.values(HEADERS).join(', ')}`, 'access-control-max-age': '600' };
const reply = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...CORS, ...headers } });
const monthOf = now => new Date(now).toISOString().slice(0, 7);
const clean = (text, max) => String(text ?? '').replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, max);
const same = async (a, b) => (await sha256Hex(encoder.encode(a))) === (await sha256Hex(encoder.encode(b)));

function newCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  return [...bytes].map(byte => CODE_ALPHABET[byte % CODE_ALPHABET.length]).join('');
}

/**
 * `storage`: get(key), put(key, value), delete(key), list({ prefix, end, limit }) -> Map, like a Durable Object's storage.
 * `env`: { ADMIN_TOKEN, GATEWAY_BASE, GATEWAY_TOKEN }. `fetch` and `now` are test seams.
 */
export function createRelay({ storage, env, fetch: fetchImpl = globalThis.fetch, now = Date.now }) {
  const readSettings = async () => ({ ...DEFAULT_SETTINGS, ...(await storage.get('settings') ?? {}) });

  async function pruneNonces() {
    const stale = await storage.list({ prefix: 'nt:', end: `nt:${String(now() - SKEW_MS - 1000).padStart(15, '0')}`, limit: 100 });
    for (const [key, value] of stale) { await storage.delete(key); await storage.delete(value); }
  }

  /** The one place a call is authenticated. Returns the device. Everything after the nonce check is atomic with it: no await on the network sits between the check and the write. */
  async function authenticate(request, bodyBytes, path, deviceHeader) {
    const app = request.headers.get(HEADERS.app) ?? '', time = Number(request.headers.get(HEADERS.time)), nonce = request.headers.get(HEADERS.nonce) ?? '';
    const signature = request.headers.get(HEADERS.signature) ?? '';
    if (!APP_ID.test(app) || !Number.isFinite(time) || !/^[A-Za-z0-9_-]{16,64}$/.test(nonce) || !signature) throw new Refusal('The call is missing its signature.', 401);
    if (Math.abs(now() - time) > SKEW_MS) throw new Refusal('The call is too old or too new. Check this device\'s clock.', 401, { code: 'stale' });
    const device = deviceHeader.id;
    const text = await signingString({ method: request.method, path, app, device, time, nonce, body: bodyBytes });
    if (!await verifySignature(deviceHeader.jwk, signature, text)) throw new Refusal('The signature does not match.', 401, { code: 'signature' });
    const seen = `nn:${device}:${nonce}`;
    if (await storage.get(seen) !== undefined) throw new Refusal('This call was already received.', 401, { code: 'replay' });
    const marker = `nt:${String(time).padStart(15, '0')}:${device}:${nonce}`;
    await storage.put(seen, marker); await storage.put(marker, seen);
    await pruneNonces();
    return { app };
  }

  async function readBody(request) {
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.length > BODY_MAX) throw new Refusal('The request is too large.', 413);
    return bytes;
  }
  const parseJson = bytes => { try { const value = JSON.parse(new TextDecoder().decode(bytes)); if (value && typeof value === 'object' && !Array.isArray(value)) return value; } catch { /* below */ } throw new Refusal('The request is not valid JSON.', 400); };

  // ---- registration ----
  async function register(request) {
    const bytes = await readBody(request), body = parseJson(bytes);
    const jwk = publicJwk(body.key);
    if (!jwk) throw new Refusal('The pass key is not a P-256 public key.', 400);
    const id = await deviceIdOf(jwk);
    if (request.headers.get(HEADERS.device) !== id) throw new Refusal('The device id does not match its key.', 401);
    const { app } = await authenticate(request, bytes, '/v1/register', { id, jwk });
    if (body.app !== app) throw new Refusal('The app id differs from the signed one.', 400);
    const config = await storage.get(`app:${app}`);
    if (!config?.enabled) throw new Refusal('This app has no AI set up.', 403);
    const platform = PLATFORMS.includes(body.platform) ? body.platform : null;
    if (!platform) throw new Refusal('Unknown platform.', 400);
    const known = await storage.get(`dev:${id}`);
    if (known) return reply(200, publicDevice(known, true));
    const devices = [...(await storage.list({ prefix: `dev:` })).values()].filter(device => device.app === app);
    if (devices.length >= MAX_DEVICES_PER_APP) throw new Refusal('This app has too many devices. Revoke some in Plugins > AI > Devices.', 429);
    const settings = await readSettings();
    // A published page can be opened by anyone, so it always waits; an installed app is approved only while the window after
    // a build is open and the app has room under its device cap.
    const open = settings.windowUntil > now() && devices.filter(device => device.state === 'approved').length < settings.deviceCap;
    const approved = platform !== 'page' && open;
    if (!approved && devices.filter(device => device.state === 'waiting').length >= MAX_WAITING_PER_APP) throw new Refusal('Too many devices are waiting. Review them in Plugins > AI > Devices.', 429);
    const device = { id, app, name: clean(body.name, 80) || 'Unnamed device', platform, jwk, state: approved ? 'approved' : 'waiting', ...(approved ? {} : { code: newCode() }), createdAt: now(), lastCallAt: null };
    await storage.put(`dev:${id}`, device);
    return reply(200, publicDevice(device, true));
  }
  const publicDevice = (device, withCode = false) => ({ id: device.id, app: device.app, name: device.name, platform: device.platform, state: device.state, createdAt: device.createdAt, lastCallAt: device.lastCallAt, ...(withCode && device.state === 'waiting' ? { code: device.code } : {}) });

  // ---- calls ----
  async function loadDevice(request) {
    const id = request.headers.get(HEADERS.device) ?? '';
    const device = /^[0-9a-f]{32}$/.test(id) ? await storage.get(`dev:${id}`) : null;
    if (!device) throw new Refusal('This device is not registered.', 401, { code: 'unregistered' });
    return device;
  }

  async function call(request) {
    const device = await loadDevice(request), bytes = await readBody(request);
    const { app } = await authenticate(request, bytes, '/v1/ai', device);
    if (app !== device.app) throw new Refusal('This device belongs to another app.', 403);
    const body = parseJson(bytes);
    if (device.state === 'revoked' || device.state === 'denied') throw new Refusal('This device was turned off in Plugins > AI > Devices.', 403, { state: device.state });
    if (device.state === 'waiting') {
      if (body.op === 'available') return reply(200, { available: false, state: 'waiting', code: device.code, reason: `This device is waiting for approval in Plugins > AI > Devices (code ${device.code}).`, images: false });
      throw new Refusal('This device is waiting for approval in Plugins > AI > Devices.', 403, { state: 'waiting', code: device.code });
    }
    const config = await storage.get(`app:${app}`);
    if (!config?.enabled) {
      if (body.op === 'available') return reply(200, { available: false, state: 'approved', reason: 'AI is off for this app.', images: false });
      throw new Refusal('AI is off for this app.', 403);
    }
    const adapter = providerAdapters.get(config.provider);
    if (!adapter) throw new Refusal('The app\'s provider is not available.', 409);
    const saved = (await storage.get('keys'))?.[config.provider];
    // Provider default is the provider's first saved key; with no list yet, the gateway's default configuration answers.
    const alias = config.key || saved?.[0];
    if (config.key && !saved?.includes(config.key)) {
      if (body.op === 'available') return reply(200, { available: false, state: 'approved', reason: KEY_DELETED, images: false });
      throw new Refusal(KEY_DELETED, 409);
    }
    device.lastCallAt = now();
    await storage.put(`dev:${device.id}`, device);
    if (body.op === 'available') return reply(200, { available: true, state: 'approved', provider: config.provider, model: config.model, images: !!config.canImage });
    if (body.op !== 'chat' && body.op !== 'image') throw new Refusal('Unknown AI operation.', 400);
    if (body.provider !== undefined && body.provider !== config.provider) throw new Refusal('This app may not use that provider.', 403);
    const chat = body.op === 'chat';
    const model = chat ? config.model : config.imageModel || adapter.defaultImageModel;
    if (body.model !== undefined && body.model !== model) throw new Refusal('This app may not use that model.', 403);
    if (!model) throw new Refusal(chat ? 'No model is set for this app.' : 'No image model is set for this app.', 409);
    if (!chat && !config.canImage) throw new Refusal('The app\'s provider makes no images.', 409);
    const input = chat ? chatInput(body, config) : imageInput(body);
    await admit(device, config);
    await withinBudgets(device, app);
    const route = { baseUrl: `${String(env.GATEWAY_BASE).replace(/\/+$/, '')}/${adapter.gatewayPath}`, headers: { 'cf-aig-authorization': `Bearer ${env.GATEWAY_TOKEN}`, ...(alias ? { 'cf-aig-byok-alias': alias } : {}) } };
    const options = { fetch: fetchImpl, signal: request.signal };
    const finish = async usage => { await addUsage(device, app, usage); };
    try {
      if (!chat) { const result = await adapter.image(route, {}, { ...input, model }, options); await finish(result.usage); return reply(200, result); }
      if (body.stream !== true) { const result = await adapter.chat(route, {}, { ...input, model }, options); await finish(result.usage); return reply(200, result); }
      const lines = new TransformStream(), writer = lines.writable.getWriter();
      const write = value => writer.write(encoder.encode(`${JSON.stringify(value)}\n`));
      (async () => {
        try {
          const result = await adapter.chat(route, {}, { ...input, model }, { ...options, onText: text => { void write({ text }); } });
          await finish(result.usage); await write({ done: true, result });
        } catch (error) { const failure = failureOf(error); await write({ error: failure.message, status: failure.status }); }
        finally { await writer.close().catch(() => {}); }
      })();
      return new Response(lines.readable, { status: 200, headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store', ...CORS } });
    } catch (error) { const failure = failureOf(error); throw new Refusal(failure.message, failure.status); }
  }

  const failureOf = error => error instanceof Refusal || error instanceof CallError ? { message: error.message, status: error.status } : { message: 'The AI call failed.', status: 502 };

  function chatInput(body, config) {
    const messages = body.messages;
    if (!Array.isArray(messages) || !messages.length || messages.length > 64) throw new Refusal('Send 1 to 64 messages.', 400);
    for (const message of messages) if (!message || !['user', 'assistant'].includes(message.role) || !(typeof message.content === 'string' || Array.isArray(message.content))) throw new Refusal('A message is not valid.', 400);
    if (body.system !== undefined && (typeof body.system !== 'string' || body.system.length > 40_000)) throw new Refusal('The system text is invalid.', 400);
    const schema = body.jsonSchema;
    if (schema !== undefined && (!schema || typeof schema.name !== 'string' || !/^[\w-]{1,64}$/.test(schema.name) || !schema.schema || typeof schema.schema !== 'object')) throw new Refusal('The JSON schema is invalid.', 400);
    if (body.maxTokens !== undefined && !(Number.isInteger(body.maxTokens) && body.maxTokens > 0)) throw new Refusal('maxTokens must be a positive whole number.', 400);
    return { system: body.system, messages, jsonSchema: schema, maxTokens: Math.min(body.maxTokens ?? config.maxTokens, config.maxTokens) };
  }
  function imageInput(body) {
    if (typeof body.prompt !== 'string' || !body.prompt || body.prompt.length > 8000) throw new Refusal('Describe the image in 1 to 8000 characters.', 400);
    if (body.size !== undefined && !IMAGE_SIZES.includes(body.size)) throw new Refusal('The image size is not offered.', 400);
    return { prompt: body.prompt, size: body.size };
  }

  /** Calls per minute for this device, from the app's own setting. A refused call is not counted. */
  async function admit(device, config) {
    const at = now(), recent = ((await storage.get(`rate:${device.id}`)) ?? []).filter(time => at - time < MINUTE);
    if (recent.length >= config.callsPerMinute) throw new Refusal(`This app may make ${config.callsPerMinute} AI call${config.callsPerMinute === 1 ? '' : 's'} per minute on a device. Try again shortly.`, 429);
    recent.push(at);
    await storage.put(`rate:${device.id}`, recent);
  }
  /** Refuses a call once this month's tokens reach the device's or the app's budget. A call in flight is not cut off, so a
   * budget can be passed by one call's tokens. */
  async function withinBudgets(device, app) {
    const settings = await readSettings(), month = monthOf(now());
    if (((await storage.get(`use:${month}:${device.id}`)) ?? 0) >= settings.deviceTokenBudget) throw new Refusal(`This device used its ${settings.deviceTokenBudget.toLocaleString('en-US')} AI tokens for this month. The budget can be raised in Plugins > AI.`, 429, { code: 'device-budget' });
    if (((await storage.get(`usea:${month}:${app}`)) ?? 0) >= settings.appTokenBudget) throw new Refusal(`This app used its ${settings.appTokenBudget.toLocaleString('en-US')} AI tokens for this month. The budget can be raised in Plugins > AI.`, 429, { code: 'app-budget' });
  }
  async function addUsage(device, app, usage) {
    const total = (usage?.inputTokens ?? 0) + (usage?.outputTokens ?? 0), month = monthOf(now());
    for (const key of [`use:${month}:${device.id}`, `usea:${month}:${app}`]) await storage.put(key, ((await storage.get(key)) ?? 0) + total);
  }

  // ---- administration (the panel only; the admin token is a Worker secret) ----
  async function admin(request, url) {
    const given = (request.headers.get('authorization') ?? '').replace(/^Bearer /, '');
    if (!given || !env.ADMIN_TOKEN || !await same(given, env.ADMIN_TOKEN)) throw new Refusal('Not allowed.', 401);
    const path = url.pathname.replace(/^\/admin/, '');
    if (request.method === 'GET' && path === '/state') return reply(200, await adminState());
    if (request.method === 'PUT' && path === '/settings') {
      const body = parseJson(await readBody(request));
      const next = { ...(await readSettings()) };
      for (const [name, [min, max]] of Object.entries(SETTING_LIMITS)) {
        if (body[name] === undefined) continue;
        if (!Number.isInteger(body[name]) || body[name] < min || body[name] > max) throw new Refusal(`${name} must be a whole number from ${min} to ${max}.`, 400);
        next[name] = body[name];
      }
      if (body.window !== undefined) {
        if (!WINDOW_ACTIONS.includes(body.window)) throw new Refusal('window must be accept or stop.', 400);
        next.windowUntil = body.window === 'accept' ? now() + WINDOW_MS : 0;
      }
      await storage.put('settings', next);
      return reply(200, await adminState());
    }
    if (request.method === 'PUT' && path === '/keys') {
      await storage.put('keys', savedKeys(parseJson(await readBody(request))));
      return reply(200, await adminState());
    }
    let match = /^\/apps\/([a-z0-9-]+)$/.exec(path);
    if (request.method === 'PUT' && match) {
      if (!APP_ID.test(match[1])) throw new Refusal('The app id is not valid.', 400);
      const config = appConfig(parseJson(await readBody(request)));
      await storage.put(`app:${match[1]}`, config);
      // Each AI-enabled build opens the window again, so the devices that install the new package are approved.
      if (config.enabled) await storage.put('settings', { ...(await readSettings()), windowUntil: now() + WINDOW_MS });
      return reply(200, await adminState());
    }
    match = /^\/devices\/([0-9a-f]{32})\/(allow|deny|revoke)$/.exec(path);
    if (request.method === 'POST' && match) {
      const device = await storage.get(`dev:${match[1]}`);
      if (!device) throw new Refusal('That device is not known.', 404);
      const [, , action] = match;
      if (action === 'allow' && device.state !== 'approved') {
        const { deviceCap } = await readSettings();
        const approved = [...(await storage.list({ prefix: 'dev:' })).values()].filter(other => other.app === device.app && other.state === 'approved').length;
        if (approved >= deviceCap) throw new Refusal(`This app already has ${deviceCap} allowed devices. Revoke one or raise the cap first.`, 409);
      }
      device.state = action === 'allow' ? 'approved' : action === 'deny' ? 'denied' : 'revoked';
      delete device.code;
      await storage.put(`dev:${device.id}`, device);
      return reply(200, await adminState());
    }
    throw new Refusal('Unknown request.', 404);
  }
  function appConfig(body) {
    const adapter = providerAdapters.get(body.provider);
    const whole = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
    if (typeof body.enabled !== 'boolean') throw new Refusal('enabled must be true or false.', 400);
    if (!adapter) throw new Refusal('Unknown provider.', 400);
    if (typeof body.model !== 'string' || body.model.length > 200 || typeof (body.imageModel ?? '') !== 'string') throw new Refusal('The model is not valid.', 400);
    if (!whole(body.maxTokens, 1, 32768) || !whole(body.callsPerMinute, 1, 600)) throw new Refusal('The limits are not valid.', 400);
    const key = body.key ?? '';
    if (key !== '' && !KEY_ID.test(key)) throw new Refusal('The key is not valid.', 400);
    return { enabled: body.enabled, provider: adapter.id, key, model: body.model, imageModel: body.imageModel ?? '', canImage: !!adapter.canImage, maxTokens: body.maxTokens, callsPerMinute: body.callsPerMinute };
  }
  /** `{ providers: { <provider>: [key id, ...] } }`, the default key first. */
  function savedKeys(body) {
    const providers = body.providers;
    if (!providers || typeof providers !== 'object' || Array.isArray(providers)) throw new Refusal('providers must list each provider\'s key ids.', 400);
    const entries = Object.entries(providers);
    if (entries.length > 20 || entries.some(([provider, ids]) => !providerAdapters.has(provider) || !Array.isArray(ids) || ids.length > 100 || ids.some(id => typeof id !== 'string' || !KEY_ID.test(id))))
      throw new Refusal('The key ids are not valid.', 400);
    return Object.fromEntries(entries);
  }
  async function adminState() {
    const month = monthOf(now()), usage = await storage.list({ prefix: `use:${month}:` });
    const devices = [...(await storage.list({ prefix: 'dev:' })).values()].map(device => ({ ...publicDevice(device, true), tokensMonth: usage.get(`use:${month}:${device.id}`) ?? 0 }));
    devices.sort((a, b) => b.createdAt - a.createdAt);
    const apps = Object.fromEntries([...(await storage.list({ prefix: 'app:' }))].map(([key, value]) => [key.slice(4), value]));
    const { windowUntil, ...settings } = await readSettings();
    return { version: RELAY_VERSION, settings: { ...settings, windowMs: Math.max(0, windowUntil - now()) }, keys: await storage.get('keys') ?? {}, apps, devices };
  }

  async function handle(request) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    const url = new URL(request.url);
    try {
      if (url.pathname.startsWith('/admin/')) return await admin(request, url);
      if (request.method === 'POST' && url.pathname === '/v1/register') return await register(request);
      if (request.method === 'POST' && url.pathname === '/v1/ai') return await call(request);
      throw new Refusal('Unknown request.', 404);
    } catch (error) {
      if (error instanceof Refusal) return reply(error.status, { error: error.message, ...error.extra });
      return reply(500, { error: 'The relay failed.' });
    }
  }
  return { handle };
}
