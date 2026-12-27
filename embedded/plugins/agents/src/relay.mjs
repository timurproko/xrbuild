// The panel's side of the relay: sets the Worker up in the person's Cloudflare account, talks to its admin routes,
// and keeps what the Settings page shows. The gateway token lives only as a Worker secret; the admin token lives only in
// the credential store; the state file holds the relay's address and name, never a token.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { CallError, redact } from './http.mjs';
import { RELAY_VERSION } from '../relay/core.mjs';

const ADMIN_TARGET = 'xr-build/agents/relay-admin-token';
const SCRIPT_NAME = 'app-relay';
const COMPATIBILITY_DATE = '2025-06-01';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
// The upload tests link this exact multipart payload in Node's module loader for both setup and update.
const MODULES = ['relay/worker.mjs', 'relay/core.mjs', 'relay/protocol.mjs', 'src/http.mjs',
  'src/providers/index.mjs', 'src/providers/openai-compatible.mjs', 'src/providers/anthropic.mjs'];

function relayErrorDetail(text, hidden) {
  let safe = redact(String(text ?? '').split(/\r?\n/, 1)[0], hidden);
  for (const secret of hidden) if (secret && secret.length < 6) safe = safe.replaceAll(secret, '[redacted]');
  // Never repeat a source or binding dump if an upstream validation failure echoed one.
  if (/\b(?:ADMIN_TOKEN|GATEWAY_TOKEN|secret_text)\b|\b(?:import|export|const|function)\s+\S+|-----BEGIN/i.test(safe)) return '';
  return safe.replace(/\bBearer\s+\S+/gi, 'Bearer [key]').replace(/\b[\da-f]{32,}\b/gi, '[redacted]').replace(/[\x00-\x1f\x7f]+/g, ' ').trim().replace(/\s+/g,' ').replace(/[.!?]+$/, '').slice(0,200);
}
const invalidUpload = (action, detail) => /(?:no such|missing) module|module .*not found/i.test(detail)
  ? `Could not ${action} the relay. XR Build’s upload was incomplete.` : `Could not ${action} the relay. XR Build’s upload failed validation.`;

export const RELAY_PRICE = 'Cloudflare\'s free plan covers light use; heavier use is about $5 a month for the Workers plan. The AI provider\'s own charges are separate.';

/** Every value the relay enforces or follows, drawn on the page with its meaning, so none is a hidden default. */
export const RELAY_FIELDS = [
  { key: 'newDevices', label: 'New devices', type: 'select', options: [{ value: 'automatic', label: 'Approve automatically' }, { value: 'wait', label: 'Wait for my approval' }],
    hint: 'An app opened on a new device uses AI at once, or shows a 4-character code and waits for Allow. Published pages always wait. Anyone holding a copy of a package can register as a device, so choose Wait if the package leaves your hands.' },
];

const OUTDATED_KEY = 'The relay runs older code that cannot use a chosen key. Open Plugins > AI to update it, then build again.';

/** `keyIds()`: the saved key ids per provider, the default first, which the relay checks every app's key against. */
export function createRelay({ credentials, fetch: fetchImpl, cloudflare, data, save, now, link, keyIds = () => ({}), timeoutMs = 8000, firstAnswerMs = 20_000, firstPollMs = 250 }) {
  let view = null, problem = '', updateTried = false, updateProblem = '', keysProblem = '';
  const record = () => data.relay ?? null;
  const outdated = () => !!view && view.version !== RELAY_VERSION;

  async function adminToken() { return link?.adminToken ?? await credentials?.get(ADMIN_TARGET) ?? null; }
  const address = () => link?.address ?? record()?.address ?? null;

  async function admin(method, route, body, candidate) {
    const token = candidate?.token ?? await adminToken(), base = candidate?.base ?? address();
    if (!token || !base) throw new CallError('The relay is not set up.', 409);
    let response;
    const timeout = AbortSignal.timeout(candidate?.timeout ?? timeoutMs);
    const signal = candidate?.signal ? AbortSignal.any([candidate.signal, timeout]) : timeout;
    try {
      response = await fetchImpl(`${base}/admin${route}`, { method, headers: { authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'content-type': 'application/json' }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal });
    } catch { candidate?.signal?.throwIfAborted(); throw new CallError('The relay did not answer.', 503); }
    let json = {};
    try { json = await response.json(); } catch { /* an empty answer */ }
    if (!response.ok) {
      const error = new CallError(redact(json.error ?? `The relay answered ${response.status}.`, [token]), response.status === 401 ? 409 : 502);
      error.upstreamStatus = response.status;
      throw error;
    }
    return json;
  }

  /** A newly enabled workers.dev hostname can take time to resolve or serve the first request. Never publish an unverified relay. */
  async function firstAnswer(base, token, signal) {
    const deadline = Date.now() + firstAnswerMs;
    let delay = firstPollMs, lastHttpFailure;
    for (;;) {
      signal.throwIfAborted();
      try {
        const state = await admin('GET', '/state', undefined, { base, token, signal, timeout: Math.max(1, Math.min(timeoutMs, deadline - Date.now())) });
        if (state?.version !== RELAY_VERSION || !Array.isArray(state.devices) || !state.settings) throw new CallError('The relay returned an unexpected first answer.', 502);
        return state;
      } catch (error) {
        signal.throwIfAborted();
        const status = error.upstreamStatus ?? error.status;
        if (error.upstreamStatus) lastHttpFailure = error;
        if (!(status === 404 || status === 408 || status === 429 || status >= 500)) throw error;
        if (Date.now() >= deadline) throw lastHttpFailure ?? error;
        await pause(Math.min(delay, deadline - Date.now()), undefined, { signal });
        delay = Math.min(delay * 2, 2_000);
      }
    }
  }

  /** Reads the relay, updates it once if it runs older code, and sends it the saved key ids when they changed. */
  async function refresh() {
    if (!address()) { view = null; problem = ''; return; }
    try { view = await admin('GET', '/state'); problem = ''; }
    catch (error) { view = null; problem = error instanceof CallError ? error.message : 'The relay could not be read.'; return; }
    if (outdated()) await update();
    await syncKeys();
  }
  /** Sends the relay the saved key ids when they differ from the ids it holds. */
  async function syncKeys() {
    if (!view || outdated()) return;
    const ids = keyIds();
    if (sameKeys(view.keys ?? {}, ids)) { keysProblem = ''; return; }
    try { view = await admin('PUT', '/keys', { providers: ids }); keysProblem = ''; }
    catch (error) { keysProblem = `The relay could not be told which keys are saved: ${error instanceof CallError ? error.message : 'it did not answer.'}`; }
  }

  /** Uploads the current code to the same Worker. `keep_bindings` keeps the gateway and admin tokens, and the Durable Object
   * keeps its devices; no migration is sent, because its class already exists. Tried once per run of the plugin. */
  async function update() {
    if (updateTried || link || !record()?.script || !cloudflare || cloudflare.describe().state !== 'ready') return;
    updateTried = true;
    let accountId;
    try {
      ({ accountId } = cloudflare.ready());
      const form = await modules();
      form.set('metadata', workerMetadata([], { keep_bindings: ['secret_text'] }), 'metadata');
      await cloudflare.request('PUT', `/accounts/${accountId}/workers/scripts/${record().script}`, form, undefined, [accountId, record().tokenId]);
      view = await admin('GET', '/state');
      updateProblem = outdated() ? 'The relay still runs older code after the update.' : '';
    } catch (error) {
      if (error?.cloudflare?.code === 10021) {
        const detail = relayErrorDetail(error.cloudflare.message, [accountId, record()?.tokenId]);
        console.warn(`[AI] Relay update failed: step=upload the relay status=${error.cloudflare.status} code=10021${detail ? `; message=${JSON.stringify(detail)}` : ''}`);
        updateProblem = invalidUpload('update', detail);
      } else updateProblem = `The relay could not be updated: ${error instanceof CallError ? error.message : 'Cloudflare did not answer.'}`;
    }
  }

  let setupWork = null, setupAbort = null, setupProblem = '', setupHelp = '';

  function describe() {
    const base = { price: RELAY_PRICE, fields: RELAY_FIELDS, permissions: !!cloudflare?.relayPermissions(),
      ...(setupWork ? { settingUp: true } : {}), ...(setupProblem ? { setupProblem } : {}), ...(setupHelp ? { setupHelp } : {}), ...cloudflare?.relayAuthorization?.() };
    if (!address()) {
      const store = cloudflare?.describe?.();
      if (!store || store.state !== 'ready') return { ...base, state: 'needs-cloudflare', problem: 'Sign in to Cloudflare first.' };
      return { ...base, state: 'not-set-up' };
    }
    if (!view) return { ...base, state: 'unreachable', address: address(), problem };
    const notice = outdated() ? updateProblem || 'The relay runs older code. Sign in to Cloudflare so it can be updated.' : keysProblem;
    return { ...base, state: 'ready', address: address(), ...(notice ? { problem: notice } : {}), values: { newDevices: view.settings.newDevices },
      devices: view.devices.map(({ id, app, name, platform, state, code, createdAt, lastCallAt, tokensMonth }) => ({ id, app, name, platform, state, createdAt, lastCallAt, tokensMonth, ...(code ? { code } : {}) })) };
  }

  async function modules() {
    const files = [...MODULES];
    const form = new FormData();
    for (const name of files) form.append(name, new Blob([await fs.readFile(path.join(ROOT, name))], { type: 'application/javascript+module' }), name);
    return form;
  }
  const randomToken = () => crypto.randomBytes(32).toString('hex');
  const workerMetadata = (secrets, extra) => new Blob([JSON.stringify({
    main_module: 'relay/worker.mjs', compatibility_date: COMPATIBILITY_DATE,
    bindings: [
      { type: 'durable_object_namespace', name: 'RELAY', class_name: 'RelayState' },
      ...secrets,
      { type: 'plain_text', name: 'GATEWAY_BASE', text: cloudflare.gatewayBase() },
    ],
    ...extra,
  })], { type: 'application/json' });

  async function setup({ consent }) {
    if (consent !== true) throw new CallError('Confirm the price before the relay is set up.', 400);
    if (setupWork) return setupWork;
    if (address()) throw new CallError('The relay is already set up.', 409);
    setupAbort = new AbortController(); setupProblem = ''; setupHelp = '';
    const { signal } = setupAbort;
    return setupWork = deploy(signal).catch(error => {
      if (!signal.aborted) {
        setupProblem = error instanceof CallError ? error.message : 'Could not set up the relay. Try again.';
        setupHelp = error.setupHelp ?? '';
        console.warn(`[AI] Relay setup failed: step=${error.setupStep ?? 'unknown'} status=${error.upstreamStatus ?? error.status ?? '-'} code=${error.cloudflareCode ?? '-'}${error.uploadRefused ? `; ${cloudflare.relayScopeDiagnostic()}` : ''}${error.upstreamDetail ? `; message=${JSON.stringify(error.upstreamDetail)}` : ''}`);
      }
      throw error;
    }).finally(() => { setupWork = null; setupAbort = null; });
  }

  async function cancelSetup() {
    setupAbort?.abort();
    await setupWork?.catch(() => {});
  }

  async function deploy(signal) {
    let step = 'check Cloudflare sign-in', accountId, tokenId, gatewayToken, adminSecret, installed;
    let uploaded = false, wroteAdmin = false;
    const api = (method, route, body) => cloudflare.request(method, `/accounts/${accountId}${route}`, body, undefined, [accountId, tokenId, gatewayToken, adminSecret]);
    const failure = (message, status, help) => Object.assign(new CallError(message, status), { setupHelp: help });
    try {
      if (!cloudflare || cloudflare.describe().state !== 'ready') throw new CallError('Sign in to Cloudflare first.', 409);
      if (!cloudflare.relayPermissions()) throw new CallError('Allow the current Cloudflare relay permissions first.', 409);
      ({ accountId } = cloudflare.ready());
      step = 'read the workers.dev name';
      const subdomain = (await api('GET', '/workers/subdomain'))?.subdomain;
      signal.throwIfAborted();
      if (!subdomain || !/^[a-z0-9][a-z0-9-]{0,62}$/i.test(subdomain)) throw failure('Cloudflare has no workers.dev name for this account yet.', 409, 'workers-dashboard');
      step = 'check for an existing relay Worker';
      const scriptPath = `/workers/scripts/${SCRIPT_NAME}`;
      const exists = await api('GET', scriptPath).then(() => true, error => { if (error.cloudflare?.status === 404) return false; throw error; });
      if (exists) throw failure('A Worker named app-relay already exists; inspect it in Cloudflare before retrying.', 409, 'workers-dashboard');
      signal.throwIfAborted();
      step = 'read relay permissions';
      const groups = (await api('GET', '/tokens/permission_groups')) ?? [];
      signal.throwIfAborted();
      const group = Array.isArray(groups) && groups.find(item => item.name === 'AI Gateway Run');
      if (!group) throw new CallError('Cloudflare did not offer the permission the relay needs to call your gateway.', 502);
      // Confirm script creation before minting credentials. The Worker cannot reach the gateway until its secret is installed.
      step = 'upload the relay';
      adminSecret = randomToken();
      const form = await modules();
      form.set('metadata', workerMetadata([{ type: 'secret_text', name: 'ADMIN_TOKEN', text: adminSecret }],
        { migrations: { new_tag: 'v1', new_sqlite_classes: ['RelayState'] } }), 'metadata');
      signal.throwIfAborted();
      await api('PUT', scriptPath, form); uploaded = true;
      signal.throwIfAborted();
      step = 'create the gateway token';
      const created = await api('POST', '/tokens', { name: 'app relay: calls the AI Gateway', policies: [{ effect: 'allow', resources: { [`com.cloudflare.api.account.${accountId}`]: '*' }, permission_groups: [{ id: group.id }] }] });
      tokenId = created?.id; gatewayToken = created?.value;
      signal.throwIfAborted();
      if (!gatewayToken || !tokenId) throw new CallError('Cloudflare did not create the relay\'s gateway token.', 502);
      step = 'bind the gateway token';
      await api('PUT', `${scriptPath}/secrets`, { type: 'secret_text', name: 'GATEWAY_TOKEN', text: gatewayToken });
      signal.throwIfAborted();
      step = 'turn on the relay address';
      await api('POST', `${scriptPath}/subdomain`, { enabled: true, previews_enabled: false });
      signal.throwIfAborted();
      step = 'save the relay admin token';
      wroteAdmin = true;
      await credentials.set(ADMIN_TARGET, adminSecret);
      signal.throwIfAborted();
      step = 'read the relay for the first time';
      const base = `https://${SCRIPT_NAME}.${subdomain}.workers.dev`;
      const healthy = await firstAnswer(base, adminSecret, signal);
      signal.throwIfAborted();
      step = 'save the relay settings';
      data.relay = installed = { address: base, script: SCRIPT_NAME, tokenId };
      await save();
      signal.throwIfAborted();
      view = healthy; problem = '';
      await syncKeys();
      signal.throwIfAborted();
    } catch (error) {
      // Compensate only for this attempt's successful writes, even after its cancellation signal was raised.
      if (uploaded) await api('DELETE', `/workers/scripts/${SCRIPT_NAME}?force=true`).catch(() => {});
      if (tokenId) await api('DELETE', `/tokens/${tokenId}`).catch(() => {});
      if (wroteAdmin) await credentials.delete(ADMIN_TARGET).catch(() => {});
      if (installed && data.relay === installed) { delete data.relay; view = null; await save().catch(() => {}); }
      const upstream = error?.cloudflare;
      const status = upstream?.status ?? error?.upstreamStatus, code = upstream?.code;
      const detail = relayErrorDetail(upstream?.message ?? error?.message, [accountId, tokenId, gatewayToken, adminSecret]);
      const uploadRefused = step === 'upload the relay' && status === 403;
      const uploadInvalid = step === 'upload the relay' && code === 10021;
      const reason = uploadInvalid ? invalidUpload('set up', detail)
        : uploadRefused ? 'Cloudflare did not allow creating the relay. The sign-in is missing a Workers permission.'
        : upstream || status ? `Could not ${step} (HTTP ${status}${code ? `, code ${code}` : ''})${detail ? `: ${detail}` : ''}.`
        : error instanceof CallError && detail ? `${detail}.` : `Could not ${step}. Try again.`;
      const help = error?.setupHelp ?? (step === 'read the workers.dev name' && status === 404 ? 'workers-dashboard' : undefined);
      throw Object.assign(new CallError(reason, error instanceof CallError ? error.status : 502), { setupStep: step, upstreamStatus: status, cloudflareCode: code, setupHelp: help, uploadRefused, upstreamDetail: (uploadRefused || uploadInvalid) && detail });
    }
  }

  async function remove() {
    const current = record();
    if (!current) return;
    if (cloudflare && cloudflare.describe().state === 'ready') {
      const { accountId } = cloudflare.ready();
      const api = (method, route) => cloudflare.request(method, `/accounts/${accountId}${route}`);
      await api('DELETE', `/workers/scripts/${current.script}?force=true`);
      if (current.tokenId) await api('DELETE', `/tokens/${current.tokenId}`).catch(() => {});
    } else if (cloudflare) throw new CallError('Sign in to Cloudflare to remove the relay from your account.', 409);
    await credentials?.delete(ADMIN_TARGET).catch(() => {});
    delete data.relay; view = null; problem = '';
    await save();
  }

  return {
    describe, refresh, syncKeys, setup, remove, address, cancelSetup, settingUp: () => !!setupWork,
    async settings({ newDevices }) { view = await admin('PUT', '/settings', { newDevices }); },
    async device({ id, action }) {
      if (typeof id !== 'string' || !/^[0-9a-f]{32}$/.test(id) || !['allow', 'deny', 'revoke'].includes(action)) throw new CallError('Choose a device and Allow, Deny or Revoke.', 400);
      view = await admin('POST', `/devices/${id}/${action}`);
    },
    /** Tells the relay what this app may do before a build carries the app's id. An older relay would send a chosen key's
     * calls with the provider's default key, so such an app is refused until the relay is updated. */
    async syncApp(appId, config) {
      await refresh();
      if (!view) throw new CallError(problem || 'The relay did not answer.', 503);
      if (outdated() && config.key) throw new CallError(OUTDATED_KEY, 409);
      if (!outdated() && keysProblem) throw new CallError(keysProblem, 503);
      view = await admin('PUT', `/apps/${appId}`, config);
    },
  };
}

/** Whether two lists of key ids per provider are the same, the order of each provider's ids included: the first is its default. */
function sameKeys(a, b) {
  const names = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...names].every(name => JSON.stringify(a[name] ?? []) === JSON.stringify(b[name] ?? []));
}
