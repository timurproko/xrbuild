// Key storage in the person's own Cloudflare account.
//  - Sign in: OAuth authorization code with PKCE (S256), a public client (no client secret). The redirect is a loopback
//    listener this store opens only while a sign-in is pending: a panel extension route cannot read the query string.
//  - The refresh token goes to the credential backend only; access tokens live in memory.
//  - Each tested key is written to Secrets Store (scope ai_gateway) under the person's name for it, or
//    {gateway}_{provider slug}_{alias} without one, and registered as a provider config whose alias is the key's id. Secrets
//    Store values cannot be read back, so calls go through the gateway, which adds the key the `cf-aig-byok-alias` header names.
//  - Records are kept per key as `secrets["<provider>:<key id>"]`.
//  - Calls carry the OAuth access token as `cf-aig-authorization`, because the gateway is created with authentication on.
import crypto from 'node:crypto';
import http from 'node:http';
import { CallError, failure, redact, send } from '../http.mjs';
import { completeKeyList, confirmedParent, keyCheckDiagnostic, secretStatus } from './cloudflare-key-inventory.mjs';

const REFRESH_TARGET = 'xr-build/agents/cloudflare-refresh-token';
// XR Build's own public OAuth client id (not a secret), registered in the captain's Cloudflare account as a private client.
// Nobody types a client id, so it is the only client sign-in uses; an empty id leaves sign-in off.
export const BUILT_IN_CLIENT_ID = 'e0c4faea6df07ddd4a4623cbf54c92ec';
export const CLOUDFLARE_DEFAULTS = {
  issuer: 'https://dash.cloudflare.com', apiBase: 'https://api.cloudflare.com/client/v4', gatewayBase: 'https://gateway.ai.cloudflare.com/v1',
  callbackPort: '53682', scope: 'offline_access account-settings.read aig.write aig.run secrets-store.write',
  // Asked only when the person sets up the relay, so a wrong name here can never break the ordinary sign-in.
  relayScope: 'workers-scripts.admin account-api-tokens.write', clientId: BUILT_IN_CLIENT_ID,
};
// Boolean grants in older settings came from this request; leave it fixed when relayScope changes.
const LEGACY_RELAY_SCOPE = 'account-api-tokens.write workers-scripts.edit';
const scopeNames = scope => [...new Set(String(scope ?? '').split(/\s+/).filter(Boolean))].sort();
const scopeKey = scope => scopeNames(scope).join(' ');
const diagnosticScopes = (scope, requested) => scopeNames(scope).filter(name => scopeNames(requested).includes(name) || /^[a-z][a-z0-9-]{0,32}\.(?:read|write|edit|run|admin)$/.test(name)).join(' ') || '(none)';
const INVALID_RELAY_SCOPE = 'Cloudflare does not know a permission XR Build asked for.';
const b64url = buffer => buffer.toString('base64url');

function defaultListen(port, handler) {
  return new Promise((resolve, reject) => {
    const server = http.createServer(handler);
    server.once('error', reject);
    server.listen(Number(port), '127.0.0.1', () => resolve({ port: server.address().port, close: () => server.close() }));
  });
}

const SIGN_IN_RESULTS = {
  ok: ['Signed in', 'You can close this tab and return.'],
  failed: ['Sign-in failed', 'You can close this tab and try again.'],
  cancelled: ['Sign-in cancelled', 'You can close this tab and return.'],
};

// Exact check-circle / error-circle marks and dark semantic colors from the panel design system.
const SIGN_IN_ICONS = {
  ok: '<svg viewBox="0 0 28 28" width="28" height="28" aria-hidden="true"><circle cx="14" cy="14" r="13" fill="none" stroke="currentColor" stroke-width="2"/><path d="m8.5 14 4 4 7-8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  error: '<svg viewBox="0 0 28 28" width="28" height="28" aria-hidden="true"><circle cx="14" cy="14" r="13" fill="none" stroke="currentColor" stroke-width="2"/><path d="m9.5 9.5 9 9m0-9-9 9" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
};

function signInPage(res, result, status = 200) {
  const [title, next] = SIGN_IN_RESULTS[result];
  const mark = result === 'ok' ? SIGN_IN_ICONS.ok : SIGN_IN_ICONS.error;
  res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' }).end(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title>
<style>
:root { color-scheme: dark; font-family: system-ui, sans-serif; color: #eef0f5; background: #0e1219 }
body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 1.5rem; box-sizing: border-box }
main { width: min(100%, 28rem); box-sizing: border-box; text-align: center; border: 1px solid #2d3747; border-radius: 1rem; background: #171d28; padding: 2rem }
svg { display: block; margin: 0 auto 1rem; color: #ff8f85 }
[data-ok] svg { color: #71c995 } h1 { font-size: 1.25rem; margin: 0 } p { color: #b7bfcc; margin: .6rem 0 0 }
</style></head><body><main${result === 'ok' ? ' data-ok' : ''}>${mark}<h1>${title}</h1><p>${next}</p></main></body></html>`);
}

/**
 * `persist`: { read(): object, write(object) } for the non-secret facts (account, gateway, secret ids).
 * `endpoints`: addresses, callback port and client id, a test seam the person cannot set.
 */
export function cloudflareStore({ credentials, fetch: fetchImpl, persist, endpoints: overrides = {}, listen = defaultListen, now = Date.now, timeoutMs = 5 * 60_000 }) {
  let pending = null, signedIn = false, problem = '', relayAuthorizationProblem = '', access = null, booting = null, refreshToken = null, refreshing = null, promoting = null;
  let checkedCredential = false, credentialFailure = false, closed = false, rejectedRefresh = null, nextCredentialCheck = 0, lastDiagnostic;
  let keyStorageProblem = '';
  // Log fixed reasons only. Backend messages, account identifiers and credential material do not belong here.
  function authDiagnostic(state, reason) {
    const line = `[AI] Cloudflare storage ${state}: ${reason}.`;
    if (line !== lastDiagnostic) console.warn(line);
    lastDiagnostic = line;
  }
  function rejectRefresh(refresh) {
    rejectedRefresh = refresh;
    nextCredentialCheck = 0;
    signedIn = false;
    access = null;
    problem = 'Cloudflare sign-in expired. Sign in again.';
    authDiagnostic('signed out', 'refresh rejected');
  }
  async function readRefreshCredential() {
    try {
      const token = await credentials.get(REFRESH_TARGET);
      credentialFailure = false;
      return token;
    } catch (error) {
      credentialFailure = true;
      authDiagnostic('unavailable', 'saved sign-in read failed');
      throw error;
    }
  }
  const setting = key => String(overrides[key] ?? CLOUDFLARE_DEFAULTS[key] ?? '').trim();
  const secretsToHide = () => [access?.token];

  async function endpoints(signal) {
    const issuer = setting('issuer').replace(/\/+$/, '');
    const discovered = await send(fetchImpl, `${issuer}/.well-known/openid-configuration`, { signal }).then(r => r.ok ? r.json() : null, () => null);
    return { authorize: discovered?.authorization_endpoint ?? `${issuer}/oauth2/auth`, token: discovered?.token_endpoint ?? `${issuer}/oauth2/token` };
  }

  async function tokenRequest(form, signal, relayGrant = false) {
    const { token } = await endpoints(signal);
    signal?.throwIfAborted();
    const secrets = [form.refresh_token, form.code, form.code_verifier];
    const response = await send(fetchImpl, token, { method: 'POST', signal, headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: setting('clientId'), ...form }) }, secrets);
    if (!response.ok) {
      if (relayGrant && (await response.clone().json().catch(() => null))?.error === 'invalid_scope')
        throw Object.assign(new CallError(INVALID_RELAY_SCOPE, 409), { oauthError: 'invalid_scope' });
      throw await failure(response, secrets);
    }
    const json = await response.json().catch(() => null);
    if (!json?.access_token) throw new CallError('Cloudflare did not return an access token.', 502);
    signal?.throwIfAborted();
    return json;
  }

  const accessOf = json => ({ token: json.access_token, expires: now() + Math.max(30, (json.expires_in ?? 3600) - 60) * 1000 });

  async function accessToken() {
    if (closed) throw new CallError('Cloudflare key storage is closing.', 503);
    if (refreshing) return refreshing;
    if (access && access.expires > now()) return access.token;
    if (promoting) { await promoting.catch(() => {}); return accessToken(); }
    // Parallel resource lookups must not exchange the same rotating refresh token twice.
    refreshing = refreshAccess().finally(() => { refreshing = null; });
    return refreshing;
  }

  const invalidRefresh = error => [400, 401, 403].includes(error.upstreamStatus ?? error.status);
  async function refreshAccess() {
    let refresh = refreshToken ?? await readRefreshCredential();
    const refreshWith = token => tokenRequest({ grant_type: 'refresh_token', refresh_token: token });
    if (!refresh) {
      signedIn = false;
      authDiagnostic('signed out', 'no saved sign-in');
      throw new CallError('Sign in to Cloudflare again.', 401);
    }
    let json;
    try { json = await refreshWith(refresh); }
    catch (error) {
      if (!invalidRefresh(error)) throw error;
      // A predecessor may have rotated the credential while this process was starting. Never retry the rejected value.
      const latest = await readRefreshCredential();
      if (!latest || latest === refresh) { rejectRefresh(refresh); throw error; }
      refresh = latest;
      try { json = await refreshWith(refresh); }
      catch (retryError) { if (invalidRefresh(retryError)) rejectRefresh(refresh); throw retryError; }
    }
    if (json.refresh_token) {
      // Do not write a late rotation over a newer login or a deliberate sign-out.
      if (await readRefreshCredential() !== refresh) throw new CallError('Cloudflare sign-in changed. Try again.', 409);
      try { await credentials.set(REFRESH_TARGET, json.refresh_token); }
      catch (error) { authDiagnostic('refresh incomplete', 'new sign-in could not be saved'); throw error; }
    }
    refreshToken = json.refresh_token ?? refresh;
    access = accessOf(json);
    signedIn = true; rejectedRefresh = null; problem = ''; lastDiagnostic = undefined;
    return access.token;
  }

  /** `body` is JSON, or a FormData sent as multipart (its content type, with the boundary, is the runtime's to set). */
  async function api(method, path, body, signal, sensitive = []) {
    return apiWithToken(await accessToken(), method, path, body, signal, sensitive);
  }

  async function apiWithToken(token, method, path, body, signal, sensitive = [], envelope = false) {
    const form = typeof FormData !== 'undefined' && body instanceof FormData;
    const hidden = [token, ...sensitive];
    const response = await send(fetchImpl, `${setting('apiBase').replace(/\/+$/, '')}${path}`, { method, signal, headers: { authorization: `Bearer ${token}`, ...(form ? {} : { 'content-type': 'application/json' }) }, ...(body === undefined ? {} : { body: form ? body : JSON.stringify(body) }) }, hidden);
    const json = await response.json().catch(() => null);
    if (!response.ok || json?.success === false) {
      const reported = json?.errors?.[0], reason = String(reported?.message ?? response.status);
      const message = redact(reason.split(/\r?\n/, 1)[0], hidden).slice(0, 200);
      const error = new CallError(`Cloudflare refused the request: ${message}`, [401, 403, 404].includes(response.status) ? response.status : 502);
      error.cloudflare = { status: response.status, code: Number.isSafeInteger(reported?.code) ? reported.code : undefined, message };
      throw error;
    }
    return envelope ? { json, status: response.status } : json?.result;
  }

  async function provision(token, signal) {
    let { accountId, accountName, gatewayId, secretsStoreId } = persist.read();
    const call = (method, path, body) => apiWithToken(token, method, path, body, signal);
    const accounts = await call('GET', '/accounts');
    const account = Array.isArray(accounts) && (accountId ? accounts.find(item => item.id === accountId) : accounts[0]);
    if (!account) throw new CallError(accountId ? 'Choose the Cloudflare account already in use.' : 'This Cloudflare sign-in has no account.', 409);
    accountId = account.id;
    accountName ??= account.name;
    if (!secretsStoreId) {
      const stores = await call('GET', `/accounts/${accountId}/secrets_store/stores`);
      secretsStoreId = stores?.[0]?.id ?? (await call('POST', `/accounts/${accountId}/secrets_store/stores`, { name: 'default_secrets_store' })).id;
    }
    if (!gatewayId) {
      gatewayId = `agents-${crypto.randomBytes(3).toString('hex')}`;
      await call('POST', `/accounts/${accountId}/ai-gateway/gateways`, { id: gatewayId, store_id: secretsStoreId, authentication: true, collect_logs: false, cache_ttl: 0, cache_invalidate_on_update: false, rate_limiting_interval: 0, rate_limiting_limit: 0, rate_limiting_technique: 'fixed' });
    }
    return { accountId, accountName, gatewayId, secretsStoreId };
  }

  async function finishSignIn(code, verifier, redirectUri, scope, relayScopes, signal) {
    const candidate = await tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: redirectUri, code_verifier: verifier }, signal, relayScopes);
    // OAuth permits omitting scope only when it matches the request. An explicit reduced grant is not usable.
    const granted = typeof candidate.scope === 'string' ? candidate.scope : candidate.scope === undefined ? scope : '';
    const relayGrant = relayScopes ? { requested: scopeKey(setting('relayScope')), granted: diagnosticScopes(granted, scope) } : null;
    if (relayGrant) console.info(`[AI] Cloudflare relay authorization: requested=${scopeKey(scope)}; granted=${relayGrant.granted}${candidate.scope === undefined ? ' (scope omitted; as requested)' : ''}`);
    if (scopeNames(scope).some(part => !scopeNames(granted).includes(part)))
      throw new CallError('Cloudflare did not grant all the requested permissions.', 409);
    if (typeof candidate.refresh_token !== 'string' || !candidate.refresh_token) throw new CallError('Cloudflare did not return a refresh token.', 502);
    const account = await provision(candidate.access_token, signal);
    // Only the final local promotion is serialized with settings writes. Live calls keep using the old access token.
    await (persist.commit ?? (work => work()))(async () => {
      promoting = (async () => {
        await refreshing?.catch(() => {});
        signal.throwIfAborted();
        const before = persist.read(), oldToken = refreshToken ?? await credentials.get(REFRESH_TARGET);
        signal.throwIfAborted();
        let writingToken = false;
        try {
          await persist.write({ ...before, ...account, relayScopes, relayGrant });
          signal.throwIfAborted();
          writingToken = true;
          await credentials.set(REFRESH_TARGET, candidate.refresh_token);
          signal.throwIfAborted();
        } catch (error) {
          try {
            if (writingToken) {
              if (oldToken) await credentials.set(REFRESH_TARGET, oldToken);
              else await credentials.delete(REFRESH_TARGET);
            }
          } finally { await persist.write(before); }
          throw error;
        }
        refreshToken = candidate.refresh_token;
        access = accessOf(candidate);
        signedIn = true; rejectedRefresh = null; problem = ''; lastDiagnostic = undefined;
      })().finally(() => { promoting = null; });
      await promoting;
    });
  }

  const ready = () => { const facts = persist.read(); if (!signedIn || !facts.gatewayId) throw new CallError('Sign in to Cloudflare first.', 409); return facts; };

  const pathsFor = facts => ({
    secrets: `/accounts/${facts.accountId}/secrets_store/stores/${facts.secretsStoreId}/secrets`,
    configs: `/accounts/${facts.accountId}/ai-gateway/gateways/${facts.gatewayId}/provider_configs`,
  });
  const usable = record => !!(record?.secretId && record.configId);
  const ignoreMissing = request => request.catch(error => { if (error.status !== 404) throw error; });

  const recordOf = (providerId, keyId) => `${providerId}:${keyId}`;
  const known = (providerId, keyId) => persist.read().secrets?.[recordOf(providerId, keyId)];
  const keysOf = providerId => Object.keys(persist.read().secrets ?? {}).filter(name => name.startsWith(`${providerId}:`)).map(name => name.slice(providerId.length + 1));

  function remember(providerId, keyId, record) {
    const facts = persist.read(), secrets = { ...facts.secrets };
    if (record.secretId || record.configId || record.retiredSecretIds?.length) secrets[recordOf(providerId, keyId)] = record;
    else delete secrets[recordOf(providerId, keyId)];
    return persist.write({ ...facts, secrets });
  }

  const deletedKey = () => Object.assign(new CallError('This key was deleted. Add it again.', 404), { keyDeleted: true });
  const secretNameFor = (facts, adapter, keyId) => `${facts.gatewayId}_${adapter.gatewaySlug}_${keyId}`;

  async function reconciliationView() {
    const facts = ready(), { secrets, configs } = pathsFor(facts);
    let token;
    try { token = await accessToken(); }
    catch (error) { keyCheckDiagnostic('authorization', error?.cloudflare); return null; }
    const bounded = AbortSignal.timeout(8000);
    const read = path => apiWithToken(token, 'GET', path, undefined, AbortSignal.any([bounded, AbortSignal.timeout(4000)]), [], true);
    const [store, gateway] = await Promise.all([
      confirmedParent(read, secrets.slice(0, -'/secrets'.length), facts.secretsStoreId, 'secrets-store'),
      confirmedParent(read, configs.slice(0, -'/provider_configs'.length), facts.gatewayId, 'gateway'),
    ]);
    if (store.missing || gateway.missing) keyStorageProblem = store.missing
      ? 'The Cloudflare Secrets Store could not be found. Your saved keys are unchanged.'
      : 'The Cloudflare AI Gateway could not be found. Your saved keys are unchanged.';
    if (!store.ok || !gateway.ok) return null;
    keyStorageProblem = '';
    const [secretList, configList] = await Promise.all([
      completeKeyList(read, secrets, 'secrets', facts.secretsStoreId), completeKeyList(read, configs, 'provider-configs'),
    ]);
    return secretList && configList ? { facts, configs, secrets: secretList, providerConfigs: configList, uncertainStatuses: new Set() } : null;
  }

  async function cleanMissingConfig(providerId, keyId, record, view) {
    if (!record?.secretDeleted || !record.configId) return record;
    const config = view.providerConfigs.get(record.configId);
    // A changed cloud binding is no longer ours to clean up. Never touch the surviving secret of a deleted config.
    if (config && (!config.alias || config.alias === keyId) && (!config.secret_id || !record.deletedSecretId || config.secret_id === record.deletedSecretId)) {
      try { await ignoreMissing(api('DELETE', `${view.configs}/${encodeURIComponent(record.configId)}`, undefined, AbortSignal.timeout(5000))); }
      catch (error) { keyCheckDiagnostic('provider-config-cleanup', error?.cloudflare); return record; }
    }
    if (known(providerId, keyId) === record) await remember(providerId, keyId, { ...record, configId: null });
    return known(providerId, keyId);
  }

  async function reconcileKey(providerId, keyId, inventory) {
    const before = known(providerId, keyId);
    if (!before) return {};
    const view = inventory === undefined ? await reconciliationView() : inventory;
    const current = persist.read();
    if (!view || !signedIn || known(providerId, keyId) !== before || ['accountId', 'gatewayId', 'secretsStoreId'].some(id => current[id] !== view.facts[id])) return {};
    if (before.secretDeleted) return { record: await cleanMissingConfig(providerId, keyId, before, view), deleted: true };
    const secret = view.secrets.get(before.secretId), status = secretStatus(secret?.status);
    if (before.secretId && (!secret || status === 'deleted')) {
      const missing = { ...before, secretDeleted: true, deletedSecretId: before.secretId, secretId: null, createdAt: undefined };
      await remember(providerId, keyId, missing);
      return { record: await cleanMissingConfig(providerId, keyId, missing, view), deleted: true };
    }
    if (secret && status !== 'active' && !view.uncertainStatuses.has(status)) {
      view.uncertainStatuses.add(status);
      keyCheckDiagnostic('secret', { status: 200 }, status);
    }
    const configGone = !!before.configId && !view.providerConfigs.has(before.configId);
    const secretName = typeof secret?.name === 'string' ? secret.name : before.secretName;
    const createdAt = typeof secret?.created === 'string' ? secret.created : before.createdAt;
    if (configGone || secretName !== before.secretName || createdAt !== before.createdAt) {
      await remember(providerId, keyId, { ...before, secretName, createdAt, ...(configGone ? { configId: null, configDeleted: true } : {}) });
    }
    return { record: known(providerId, keyId), configGone };
  }

  /** A failed cleanup stays recorded. Never look up or adopt similarly named secrets that we don't own. */
  async function removeRetiredSecrets(providerId, keyId, record, secrets, bestEffort) {
    for (const id of record.retiredSecretIds ?? []) {
      if (id === record.secretId) continue;
      try { await ignoreMissing(api('DELETE', `${secrets}/${encodeURIComponent(id)}`)); }
      catch (error) {
        if (!bestEffort) throw error;
        console.warn('[AI] Cloudflare could not remove a retired key secret; it is still recorded.');
        continue;
      }
      const remaining = record.retiredSecretIds.filter(item => item !== id);
      record = { ...record, retiredSecretIds: remaining.length ? remaining : undefined };
      await remember(providerId, keyId, record);
    }
    return record;
  }

  return {
    id: 'cloudflare', label: 'Cloudflare', note: 'Keys go into your Cloudflare account\'s Secrets Store, where nobody can read them back. Apps call through your AI Gateway.',
    fields: [],
    /** Reads whether a refresh token is already saved, so a restart stays signed in. */
    init() {
      if (booting) return booting;
      if (closed || (checkedCredential && !credentialFailure && !rejectedRefresh)) return;
      if (rejectedRefresh && now() < nextCredentialCheck) return;
      if (rejectedRefresh) nextCredentialCheck = now() + 1_000;
      return booting = readRefreshCredential().then(token => {
        checkedCredential = true;
        // A retiring instance may save the replacement after our first rejected refresh. Read locally, never resend
        // that rejected value. Accept only the new saved credential; credential absence is not a new sign-in.
        if (rejectedRefresh && (!token || token === rejectedRefresh)) return;
        signedIn = !!token; refreshToken = token; rejectedRefresh = null;
        if (token) { problem = ''; lastDiagnostic = undefined; }
        else if (persist.read().gatewayId && setting('clientId')) authDiagnostic('signed out', 'no saved sign-in');
      }, () => {}).finally(() => { booting = null; });
    },
    describe() {
      const facts = persist.read();
      if (pending && !pending.relayScopes) return { state: 'signing-in', signInUrl: pending.url, signInLabel: 'Sign in to Cloudflare' };
      if (credentialFailure) return { state: 'unavailable', retryable: true, problem: 'Cloudflare sign-in could not be read from Credential Manager. Trying again.', signInLabel: 'Sign in to Cloudflare' };
      if (signedIn && facts.gatewayId) return { state: 'ready', account: facts.accountName ?? 'Cloudflare account', ...(keyStorageProblem ? { problem: keyStorageProblem } : {}) };
      if (!setting('clientId')) return { state: 'unavailable', problem: 'Cloudflare sign-in is not set up in this version of XR Build.', signInLabel: 'Sign in to Cloudflare' };
      return { state: 'signed-out', signInLabel: 'Sign in to Cloudflare', ...(problem ? { problem } : {}) };
    },

    relayAuthorization: () => pending?.relayScopes ? { authorizing: true, authorizationUrl: pending.url, setupProblem: undefined, setupHelp: undefined }
      : relayAuthorizationProblem ? { setupProblem: relayAuthorizationProblem, setupHelp: undefined } : {},
    cancelSignIn(relayScopes) { if (pending && (relayScopes === undefined || pending.relayScopes === relayScopes)) return pending.close(); },
    async close() { closed = true; await pending?.close(); await refreshing?.catch(() => {}); },
    /** `relayScopes`: also ask for what setting up the relay needs, without replacing the active login while waiting. */
    async signIn({ relayScopes = false, onAuthorized } = {}) {
      if (closed || credentialFailure) throw new CallError('Cloudflare sign-in is temporarily unavailable.', 503);
      if (!setting('clientId')) throw new CallError('Cloudflare sign-in is not set up in this version of XR Build.', 409);
      if (pending) return;
      if (relayScopes && !signedIn) throw new CallError('Sign in to Cloudflare first.', 409);
      if (!relayScopes && signedIn) return;
      const scope = relayScopes ? `${setting('scope')} ${setting('relayScope')}` : setting('scope');
      const invalidScope = () => {
        relayAuthorizationProblem = INVALID_RELAY_SCOPE;
        console.warn(`[AI] Cloudflare relay authorization failed: error=invalid_scope; requested=${scopeKey(scope)}`);
      };
      const verifier = b64url(crypto.randomBytes(48)), state = b64url(crypto.randomBytes(16));
      const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
      const { authorize } = await endpoints();
      const controller = new AbortController();
      let redirectUri = '', done = false, timer, exchange, attempt;
      const end = () => { done = true; clearTimeout(timer); server?.close(); if (pending === attempt) pending = null; };
      const cancel = () => { controller.abort(); end(); return exchange; };
      const server = await listen(setting('callbackPort'), (req, res) => {
        const url = new URL(req.url, 'http://127.0.0.1');
        if (url.pathname !== '/callback') { res.writeHead(404).end(); return; }
        if (done || exchange || url.searchParams.get('state') !== state) { signInPage(res, 'failed', 400); return; }
        const code = url.searchParams.get('code');
        if (!code) {
          const error = url.searchParams.get('error');
          if (relayScopes && error === 'invalid_scope') invalidScope();
          else if (!relayScopes) problem = error === 'access_denied' ? 'Cloudflare sign-in was cancelled.' : `Cloudflare did not complete the sign-in${error ? `: ${url.searchParams.get('error_description') ?? error}` : '.'}`.slice(0, 240);
          end(); signInPage(res, error === 'access_denied' ? 'cancelled' : 'failed'); return;
        }
        exchange = finishSignIn(code, verifier, redirectUri, scope, relayScopes, controller.signal).then(() => {
          end(); signInPage(res, 'ok');
          // Consent belongs to this in-memory attempt, never to a later page poll, sign-in or restart.
          if (!closed && !controller.signal.aborted) onAuthorized?.();
        }, error => {
          if (!controller.signal.aborted) {
            if (relayScopes && error?.oauthError === 'invalid_scope') invalidScope();
            else if (!relayScopes) problem = `Cloudflare sign-in failed: ${redact(error.message, secretsToHide())}`.slice(0, 240);
            end();
          }
          signInPage(res, 'failed');
        });
      });
      redirectUri = `http://127.0.0.1:${server.port}/callback`;
      const url = new URL(authorize);
      for (const [key, value] of Object.entries({ response_type: 'code', client_id: setting('clientId'), redirect_uri: redirectUri, scope, state, code_challenge: challenge, code_challenge_method: 'S256' })) url.searchParams.set(key, value);
      if (relayScopes) relayAuthorizationProblem = ''; else problem = '';
      timer = setTimeout(() => { if (!done) { if (!relayScopes) problem = 'Cloudflare sign-in timed out.'; void cancel(); } }, timeoutMs);
      timer.unref?.();
      pending = attempt = { url: url.href, relayScopes, close: cancel };
    },
    async signOut() {
      pending?.close();
      await refreshing?.catch(() => {});
      await credentials.delete(REFRESH_TARGET);
      access = null; refreshToken = null; rejectedRefresh = null; signedIn = false; problem = relayAuthorizationProblem = keyStorageProblem = '';
      authDiagnostic('signed out', 'person signed out');
      // Keys, secrets, provider configs and the gateway stay recorded and in the account: signing in again uses them.
    },
    /** Authenticated calls for the relay's setup; a failed answer is a CallError with no token in it. */
    request: api,
    relayPermissions: () => {
      const { relayScopes, relayGrant } = persist.read();
      return signedIn && relayScopes === true && (relayGrant?.requested ?? LEGACY_RELAY_SCOPE) === scopeKey(setting('relayScope'));
    },
    relayScopeDiagnostic: () => {
      const scope = `${setting('scope')} ${setting('relayScope')}`, { relayScopes, relayGrant } = persist.read();
      return `requested=${scopeKey(scope)}; granted=${relayGrant ? diagnosticScopes(relayGrant.granted, scope) : relayScopes ? '(legacy grant; names not recorded)' : '(none)'}`;
    },
    ready: () => ready(),
    gatewayBase: () => `${setting('gatewayBase').replace(/\/+$/, '')}/${ready().accountId}/${ready().gatewayId}`,
    /** Whether the account holds this key (or a half-saved one). */
    holds: (providerId, keyId) => !!known(providerId, keyId),
    holdsConfig: (providerId, keyId) => usable(known(providerId, keyId)),
    holdsKeys: () => Object.keys(persist.read().secrets ?? {}).length > 0,
    /** Every key id the account holds something for, in the order first saved. */
    keysOf,
    /** An interrupted save can be retried under the same display name (omitted for older callers). */
    reusable(providerId, keyId, name) {
      const record = known(providerId, keyId);
      return !!record && !record.secretDeleted && !record.configDeleted && (!name || record.name === name);
    },
    needsMissingCleanup: (providerId, keyId) => !!known(providerId, keyId)?.secretDeleted && !!known(providerId, keyId)?.configId,
    reconcileKey, reconciliationView,
    keyMetadata(providerId, keyId) {
      const record = known(providerId, keyId);
      return usable(record) ? { name: record.name, createdAt: record.createdAt } : null;
    },

    async saveKey(providerId, keyId, key, _entry, adapter, requestedName, { replacing = false } = {}) {
      const before = known(providerId, keyId), facts = ready();
      if (replacing && (!before?.secretId || before.secretDeleted)) throw deletedKey();
      const { secrets, configs } = pathsFor(facts);
      // BYOK resolves the secret by this name, even if provider_configs gets an explicit secret_id.
      const requiredName = secretNameFor(facts, adapter, keyId);
      const name = before?.name ?? requestedName ?? requiredName;
      let record = { ...before, name };
      const wrongName = record.secretId && !record.configId && (record.secretName ?? before?.name) !== requiredName;
      if (record.secretId && !wrongName) {
        let rejected;
        try {
          const answer = await api('PATCH', `${secrets}/${record.secretId}`, { value: key, scopes: ['ai_gateway'] }, undefined, [key]);
          if (answer?.status === 'deleted') rejected = Object.assign(new CallError('Cloudflare did not update this key.', 409), { cloudflare: { status: 200 } });
        } catch (error) {
          if (error?.cloudflare?.status !== 404) throw error;
          rejected = error;
        }
        if (rejected) {
          const view = await reconciliationView();
          const found = await reconcileKey(providerId, keyId, view);
          if (found.deleted || found.configGone) throw deletedKey();
          keyCheckDiagnostic('secret-update', rejected.cloudflare, secretStatus(view?.secrets.get(record.secretId)?.status));
          throw new CallError('Cloudflare could not confirm the updated key.', 503);
        }
      }
      if (!record.secretId || wrongName) {
        if (record.configId) {
          // A dangling config still owns the alias. Only an explicit save may replace it.
          await ignoreMissing(api('DELETE', `${configs}/${record.configId}`));
          record = { ...record, configId: null };
          await remember(providerId, keyId, record);
        }
        const comment = name === requiredName ? 'XR Build' : `XR Build: ${name}`;
        const made = (await api('POST', secrets, [{ name: requiredName, value: key, scopes: ['ai_gateway'], comment }], undefined, [key]))?.[0];
        if (!made?.id) throw new CallError('Cloudflare did not confirm the saved key.', 502);
        const retired = wrongName ? [...new Set([...(record.retiredSecretIds ?? []), record.secretId])] : record.retiredSecretIds;
        record = { ...record, secretId: made.id, secretName: requiredName, createdAt: made.created, retiredSecretIds: retired };
        // Save both references before creating the config. A retry patches the new secret and never creates another.
        await remember(providerId, keyId, record);
      }
      if (!record.configId) {
        const first = !keysOf(providerId).some(other => other !== keyId && known(providerId, other)?.configId);
        const configId = (await api('POST', configs, { provider_slug: adapter.gatewaySlug, alias: keyId, secret_id: record.secretId, default_config: first }))?.id;
        if (!configId) throw new CallError('Cloudflare did not confirm the provider configuration.', 502);
        record = { ...record, configId, configDeleted: undefined };
        await remember(providerId, keyId, record);
      }
      await removeRetiredSecrets(providerId, keyId, record, secrets, true);
    },
    /** The record is kept until the account confirms each delete, so a failure never orphans a secret nobody can find; a 404 means it is already gone. */
    async removeKey(providerId, keyId) {
      const facts = persist.read(), before = known(providerId, keyId);
      if (!before) return;
      if (!signedIn) throw new CallError('Sign in to Cloudflare first.', 409);
      const { secrets, configs } = pathsFor(facts);
      const record = await removeRetiredSecrets(providerId, keyId, before, secrets, false);
      if (record.configId) {
        await ignoreMissing(api('DELETE', `${configs}/${record.configId}`));
        await remember(providerId, keyId, { ...record, configId: null });
      }
      if (record.secretId) {
        await ignoreMissing(api('DELETE', `${secrets}/${record.secretId}`));
        await remember(providerId, keyId, { ...record, secretId: null, configId: null });
      }
    },
    async route(adapter, providerId, keyId) {
      const facts = ready();
      if (!usable(known(providerId, keyId))) return null;
      const token = await accessToken();
      return { baseUrl: `${setting('gatewayBase').replace(/\/+$/, '')}/${facts.accountId}/${facts.gatewayId}/${adapter.gatewayPath}`,
        headers: { 'cf-aig-authorization': `Bearer ${token}`, 'cf-aig-byok-alias': keyId } };
    },
  };
}
