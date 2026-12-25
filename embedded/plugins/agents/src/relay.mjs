// The panel's side of the relay: sets the Worker up in the person's Cloudflare account, talks to its admin routes,
// and keeps what the Settings page shows. The gateway token lives only as a Worker secret; the admin token lives only in
// the credential store; the state file holds the relay's address and name, never a token.
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CallError, redact } from './http.mjs';

const ADMIN_TARGET = 'xr-build/agents/relay-admin-token';
const SCRIPT_NAME = 'app-relay';
const COMPATIBILITY_DATE = '2025-06-01';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const MODULES = ['relay/worker.mjs', 'relay/core.mjs', 'relay/protocol.mjs', 'src/http.mjs', 'src/providers/index.mjs'];

export const RELAY_PRICE = 'Cloudflare\'s free plan covers light use; heavier use is about $5 a month for the Workers plan. The AI provider\'s own charges are separate.';

/** Every value the relay enforces or follows, drawn on the page with its meaning, so none is a hidden default. */
export const RELAY_FIELDS = [
  { key: 'newDevices', label: 'New devices', type: 'select', options: [{ value: 'automatic', label: 'Approve automatically' }, { value: 'wait', label: 'Wait for my approval' }],
    hint: 'What happens when an installed app opens for the first time on a new device. Automatic: it can use AI at once and you can revoke it below. Wait: it gets a 4-character code and stays blocked until you press Allow. Published pages always wait. Anyone holding a copy of a package can register as a device, so choose Wait if the package leaves your hands.' },
];

export function createRelay({ credentials, fetch: fetchImpl, cloudflare, selectedIsCloudflare, data, save, now, link, timeoutMs = 8000 }) {
  let view = null, problem = '';
  const record = () => data.relay ?? null;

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

  async function refresh() {
    if (!address()) { view = null; problem = ''; return; }
    try { view = await admin('GET', '/state'); problem = ''; }
    catch (error) { view = null; problem = error instanceof CallError ? error.message : 'The relay could not be read.'; }
  }

  function describe() {
    const base = { price: RELAY_PRICE, fields: RELAY_FIELDS, permissions: !!cloudflare?.facts?.().relayScopes };
    if (!address()) {
      const store = cloudflare?.describe?.();
      if (!selectedIsCloudflare()) return { ...base, state: 'waiting-storage', problem: 'Set Key storage to Cloudflare first. The relay keeps no keys on this PC.' };
      if (!store || store.state !== 'ready') return { ...base, state: 'needs-cloudflare', problem: 'Sign in to Cloudflare first.' };
      return { ...base, state: 'not-set-up' };
    }
    if (!view) return { ...base, state: 'unreachable', address: address(), problem };
    return { ...base, state: 'ready', address: address(), values: { newDevices: view.settings.newDevices },
      devices: view.devices.map(({ id, app, name, platform, state, code, createdAt, lastCallAt, tokensMonth }) => ({ id, app, name, platform, state, createdAt, lastCallAt, tokensMonth, ...(code ? { code } : {}) })) };
  }

  async function modules() {
    const files = [...MODULES];
    const form = new FormData();
    for (const name of files) form.append(name, new Blob([await fs.readFile(path.join(ROOT, name))], { type: 'application/javascript+module' }), name);
    return form;
  }
  const randomToken = () => crypto.randomBytes(32).toString('hex');

  async function setup({ consent }) {
    if (consent !== true) throw new CallError('Confirm the price before the relay is set up.', 400);
    if (address()) throw new CallError('The relay is already set up.', 409);
    if (!selectedIsCloudflare()) throw new CallError('Set Key storage to Cloudflare first.', 409);
    if (!cloudflare || cloudflare.describe().state !== 'ready') throw new CallError('Sign in to Cloudflare first.', 409);
    const { accountId } = cloudflare.ready();
    const api = (method, route, body) => cloudflare.request(method, `/accounts/${accountId}${route}`, body);
    let tokenId = null;
    try {
      const subdomain = (await api('GET', '/workers/subdomain'))?.subdomain;
      if (!subdomain) throw new CallError('Cloudflare has no workers.dev name for this account yet. Open Workers & Pages in the Cloudflare dashboard once, then try again.', 409);
      const groups = (await api('GET', '/tokens/permission_groups')) ?? [];
      const group = groups.find(item => item.name === 'AI Gateway Run');
      if (!group) throw new CallError('Cloudflare did not offer the permission the relay needs to call your gateway.', 502);
      const created = (await api('POST', '/tokens', { name: 'app relay: calls the AI Gateway', policies: [{ effect: 'allow', resources: { [`com.cloudflare.api.account.${accountId}`]: '*' }, permission_groups: [{ id: group.id }] }] }));
      if (!created?.value || !created.id) throw new CallError('Cloudflare did not create the relay\'s gateway token.', 502);
      tokenId = created.id;
      const admin = randomToken();
      const form = await modules();
      form.set('metadata', new Blob([JSON.stringify({
        main_module: 'relay/worker.mjs', compatibility_date: COMPATIBILITY_DATE,
        bindings: [
          { type: 'durable_object_namespace', name: 'RELAY', class_name: 'RelayState' },
          { type: 'secret_text', name: 'GATEWAY_TOKEN', text: created.value },
          { type: 'secret_text', name: 'ADMIN_TOKEN', text: admin },
          { type: 'plain_text', name: 'GATEWAY_BASE', text: cloudflare.gatewayBase() },
        ],
        migrations: { new_tag: 'v1', new_sqlite_classes: ['RelayState'] },
      })], { type: 'application/json' }), 'metadata');
      await api('PUT', `/workers/scripts/${SCRIPT_NAME}`, form);
      await api('POST', `/workers/scripts/${SCRIPT_NAME}/subdomain`, { enabled: true });
      await credentials.set(ADMIN_TARGET, admin);
      data.relay = { address: `https://${SCRIPT_NAME}.${subdomain}.workers.dev`, script: SCRIPT_NAME, tokenId };
      await save();
    } catch (error) {
      if (tokenId && !data.relay) await api('DELETE', `/tokens/${tokenId}`).catch(() => {});
      throw error;
    }
    await refresh();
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
    describe, refresh, setup, remove, address,
    async settings({ newDevices }) { view = await admin('PUT', '/settings', { newDevices }); },
    async device({ id, action }) {
      if (typeof id !== 'string' || !/^[0-9a-f]{32}$/.test(id) || !['allow', 'deny', 'revoke'].includes(action)) throw new CallError('Choose a device and Allow, Deny or Revoke.', 400);
      view = await admin('POST', `/devices/${id}/${action}`);
    },
    /** Tells the relay what this app may do before a build carries the app's id. */
    async syncApp(appId, config) { view = await admin('PUT', `/apps/${appId}`, config); },
  };
}
