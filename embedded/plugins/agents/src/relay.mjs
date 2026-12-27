// The panel's side of the relay: sets the Worker up in the person's Cloudflare account, talks to its admin routes,
// and keeps what the Settings page shows. The gateway token lives only as a Worker secret; the admin token lives only in
// the credential store; the state file holds the relay's address and name, never a token.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CallError, redact } from './http.mjs';
import { RELAY_VERSION } from '../relay/core.mjs';

const ADMIN_TARGET = 'xr-build/agents/relay-admin-token';
const SCRIPT_NAME = 'app-relay';
const COMPATIBILITY_DATE = '2025-06-01';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const MODULES = ['relay/worker.mjs', 'relay/core.mjs', 'relay/protocol.mjs', 'src/http.mjs', 'src/providers/index.mjs'];

export const RELAY_PRICE = 'Cloudflare\'s free plan covers light use; heavier use is about $5 a month for the Workers plan. The AI provider\'s own charges are separate.';

/** Every value the relay enforces or follows, drawn on the page with its meaning, so none is a hidden default. */
export const RELAY_FIELDS = [
  { key: 'newDevices', label: 'New devices', type: 'select', options: [{ value: 'automatic', label: 'Approve automatically' }, { value: 'wait', label: 'Wait for my approval' }],
    hint: 'An app opened on a new device uses AI at once, or shows a 4-character code and waits for Allow. Published pages always wait. Anyone holding a copy of a package can register as a device, so choose Wait if the package leaves your hands.' },
];

const OUTDATED_KEY = 'The relay runs older code that cannot use a chosen key. Open Plugins > AI to update it, then build again.';

/** `keyIds()`: the saved key ids per provider, the default first, which the relay checks every app's key against. */
export function createRelay({ credentials, fetch: fetchImpl, cloudflare, data, save, now, link, keyIds = () => ({}), timeoutMs = 8000 }) {
  let view = null, problem = '', updateTried = false, updateProblem = '', keysProblem = '';
  const record = () => data.relay ?? null;
  const outdated = () => !!view && view.version !== RELAY_VERSION;

  async function adminToken() { return link?.adminToken ?? await credentials?.get(ADMIN_TARGET) ?? null; }
  const address = () => link?.address ?? record()?.address ?? null;

  async function admin(method, route, body) {
    const token = await adminToken(), base = address();
    if (!token || !base) throw new CallError('The relay is not set up.', 409);
    let response;
    try {
      response = await fetchImpl(`${base}/admin${route}`, { method, headers: { authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'content-type': 'application/json' }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(timeoutMs) });
    } catch { throw new CallError('The relay did not answer.', 503); }
    let json = {};
    try { json = await response.json(); } catch { /* an empty answer */ }
    if (!response.ok) throw new CallError(redact(json.error ?? `The relay answered ${response.status}.`, [token]), response.status === 401 ? 409 : 502);
    return json;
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
    try {
      const { accountId } = cloudflare.ready();
      const form = await modules();
      form.set('metadata', workerMetadata([], { keep_bindings: ['secret_text'] }), 'metadata');
      await cloudflare.request('PUT', `/accounts/${accountId}/workers/scripts/${record().script}`, form);
      view = await admin('GET', '/state');
      updateProblem = outdated() ? 'The relay still runs older code after the update.' : '';
    } catch (error) { updateProblem = `The relay could not be updated: ${error instanceof CallError ? error.message : 'Cloudflare did not answer.'}`; }
  }

  let setupWork = null, setupAbort = null, setupProblem = '';

  function describe() {
    const base = { price: RELAY_PRICE, fields: RELAY_FIELDS, permissions: !!cloudflare?.facts?.().relayScopes, ...cloudflare?.relayAuthorization?.(),
      ...(setupWork ? { settingUp: true } : {}), ...(setupProblem ? { setupProblem } : {}) };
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
    setupAbort = new AbortController(); setupProblem = '';
    const { signal } = setupAbort;
    return setupWork = deploy(signal).catch(error => {
      if (!signal.aborted) setupProblem = 'Could not set up the relay. Try again.';
      throw error;
    }).finally(() => { setupWork = null; setupAbort = null; });
  }

  async function cancelSetup() {
    setupAbort?.abort();
    await setupWork?.catch(() => {});
  }

  async function deploy(signal) {
    if (!cloudflare || cloudflare.describe().state !== 'ready') throw new CallError('Sign in to Cloudflare first.', 409);
    const { accountId } = cloudflare.ready();
    const api = (method, route, body) => cloudflare.request(method, `/accounts/${accountId}${route}`, body);
    let tokenId = null, uploaded = false, wroteAdmin = false, installed = null;
    try {
      const subdomain = (await api('GET', '/workers/subdomain'))?.subdomain;
      signal.throwIfAborted();
      if (!subdomain) throw new CallError('Cloudflare has no workers.dev name for this account yet. Open Workers & Pages in the Cloudflare dashboard once, then try again.', 409);
      const groups = (await api('GET', '/tokens/permission_groups')) ?? [];
      signal.throwIfAborted();
      const group = groups.find(item => item.name === 'AI Gateway Run');
      if (!group) throw new CallError('Cloudflare did not offer the permission the relay needs to call your gateway.', 502);
      const created = (await api('POST', '/tokens', { name: 'app relay: calls the AI Gateway', policies: [{ effect: 'allow', resources: { [`com.cloudflare.api.account.${accountId}`]: '*' }, permission_groups: [{ id: group.id }] }] }));
      tokenId = created?.id;
      signal.throwIfAborted();
      if (!created?.value || !tokenId) throw new CallError('Cloudflare did not create the relay\'s gateway token.', 502);
      const admin = randomToken();
      const form = await modules();
      form.set('metadata', workerMetadata([
        { type: 'secret_text', name: 'GATEWAY_TOKEN', text: created.value },
        { type: 'secret_text', name: 'ADMIN_TOKEN', text: admin },
      ], { migrations: { new_tag: 'v1', new_sqlite_classes: ['RelayState'] } }), 'metadata');
      signal.throwIfAborted();
      await api('PUT', `/workers/scripts/${SCRIPT_NAME}`, form); uploaded = true;
      signal.throwIfAborted();
      await api('POST', `/workers/scripts/${SCRIPT_NAME}/subdomain`, { enabled: true });
      signal.throwIfAborted();
      wroteAdmin = true;
      await credentials.set(ADMIN_TARGET, admin);
      signal.throwIfAborted();
      data.relay = installed = { address: `https://${SCRIPT_NAME}.${subdomain}.workers.dev`, script: SCRIPT_NAME, tokenId };
      await save();
      signal.throwIfAborted();
      await refresh();
      signal.throwIfAborted();
    } catch (error) {
      // Compensate only for this attempt's successful writes, even after its cancellation signal was raised.
      if (uploaded) await api('DELETE', `/workers/scripts/${SCRIPT_NAME}?force=true`).catch(() => {});
      if (tokenId) await api('DELETE', `/tokens/${tokenId}`).catch(() => {});
      if (wroteAdmin) await credentials.delete(ADMIN_TARGET).catch(() => {});
      if (installed && data.relay === installed) { delete data.relay; view = null; await save().catch(() => {}); }
      throw error;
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
