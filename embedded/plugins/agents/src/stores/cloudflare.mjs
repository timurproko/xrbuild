// Key storage in the person's own Cloudflare account.
//  - Sign in: OAuth authorization code with PKCE (S256), a public client (no client secret). The redirect is a loopback
//    listener this store opens only while a sign-in is pending: a panel extension route cannot read the query string.
//  - The refresh token goes to the credential backend only; access tokens live in memory.
//  - Each tested key is written to Secrets Store (scope ai_gateway) as {gateway}_{provider slug}_{alias}, which is the name
//    AI Gateway looks keys up by, and registered as a provider config. Secrets Store values cannot be read back, so calls go
//    through the gateway, which adds the stored key.
//  - Calls carry the OAuth access token as `cf-aig-authorization`, because the gateway is created with authentication on.
import crypto from 'node:crypto';
import http from 'node:http';
import { CallError, failure, redact, send } from '../http.mjs';

const REFRESH_TARGET = 'xr-build/agents/cloudflare-refresh-token';
const ALIAS = 'default';
// XR Build's own public OAuth client id (not a secret), registered in the captain's Cloudflare account as a private client.
// Nobody types a client id, so it is the only client sign-in uses; an empty id leaves sign-in off.
export const BUILT_IN_CLIENT_ID = 'e0c4faea6df07ddd4a4623cbf54c92ec';
export const CLOUDFLARE_DEFAULTS = {
  issuer: 'https://dash.cloudflare.com', apiBase: 'https://api.cloudflare.com/client/v4', gatewayBase: 'https://gateway.ai.cloudflare.com/v1',
  callbackPort: '53682', scope: 'offline_access account-settings.read aig.write aig.run secrets-store.write',
  // Asked only when the person sets up the relay, so a wrong name here can never break the ordinary sign-in.
  relayScope: 'workers-scripts.edit account-api-tokens.write', clientId: BUILT_IN_CLIENT_ID,
};
const b64url = buffer => buffer.toString('base64url');

function defaultListen(port, handler) {
  return new Promise((resolve, reject) => {
    const server = http.createServer(handler);
    server.once('error', reject);
    server.listen(Number(port), '127.0.0.1', () => resolve({ port: server.address().port, close: () => server.close() }));
  });
}

/**
 * `persist`: { read(): object, write(object) } for the non-secret facts (account, gateway, secret ids).
 * `endpoints`: addresses, callback port and client id, a test seam the person cannot set.
 * `onSignedIn()`: runs once a sign-in has finished.
 */
export function cloudflareStore({ credentials, fetch: fetchImpl, persist, endpoints: overrides = {}, onSignedIn = () => {}, listen = defaultListen, now = Date.now, timeoutMs = 5 * 60_000 }) {
  let pending = null, signedIn = false, problem = '', access = null, booting = null, refreshToken = null, refreshing = null;
  const setting = key => String(overrides[key] ?? CLOUDFLARE_DEFAULTS[key] ?? '').trim();
  const secretsToHide = () => [access?.token];

  async function endpoints() {
    const issuer = setting('issuer').replace(/\/+$/, '');
    const discovered = await send(fetchImpl, `${issuer}/.well-known/openid-configuration`, {}).then(r => r.ok ? r.json() : null, () => null);
    return { authorize: discovered?.authorization_endpoint ?? `${issuer}/oauth2/auth`, token: discovered?.token_endpoint ?? `${issuer}/oauth2/token` };
  }

  async function tokenRequest(form) {
    const { token } = await endpoints();
    const response = await send(fetchImpl, token, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: setting('clientId'), ...form }) });
    if (!response.ok) throw await failure(response);
    const json = await response.json().catch(() => null);
    if (!json?.access_token) throw new CallError('Cloudflare did not return an access token.', 502);
    access = { token: json.access_token, expires: now() + Math.max(30, (json.expires_in ?? 3600) - 60) * 1000 };
    if (json.refresh_token) { await credentials.set(REFRESH_TARGET, json.refresh_token); refreshToken = json.refresh_token; }
    return json;
  }

  async function accessToken() {
    if (refreshing) return refreshing;
    if (access && access.expires > now()) return access.token;
    // Parallel resource lookups must not exchange the same rotating refresh token twice.
    refreshing = refreshAccess().finally(() => { refreshing = null; });
    return refreshing;
  }

  async function refreshAccess() {
    const refresh = refreshToken ?? await credentials.get(REFRESH_TARGET);
    if (!refresh) { signedIn = false; throw new CallError('Sign in to Cloudflare again.', 401); }
    try { await tokenRequest({ grant_type: 'refresh_token', refresh_token: refresh }); }
    catch (error) { if (error.status === 401 || error.status === 403 || error.status === 502 && /400/.test(error.message)) { signedIn = false; problem = 'Cloudflare sign-in expired. Sign in again.'; } throw error; }
    return access.token;
  }

  /** `body` is JSON, or a FormData sent as multipart (its content type, with the boundary, is the runtime's to set). */
  async function api(method, path, body, signal) {
    const token = await accessToken(), form = typeof FormData !== 'undefined' && body instanceof FormData;
    const response = await send(fetchImpl, `${setting('apiBase').replace(/\/+$/, '')}${path}`, { method, signal, headers: { authorization: `Bearer ${token}`, ...(form ? {} : { 'content-type': 'application/json' }) }, ...(body === undefined ? {} : { body: form ? body : JSON.stringify(body) }) }, [token]);
    const json = await response.json().catch(() => null);
    if (!response.ok || json?.success === false) {
      const reason = json?.errors?.[0]?.message ?? `${response.status}`;
      throw new CallError(`Cloudflare refused the request: ${redact(reason, [token]).slice(0, 200)}`, [401, 403, 404].includes(response.status) ? response.status : 502);
    }
    return json?.result;
  }

  async function provision() {
    const facts = persist.read();
    let { accountId, accountName, gatewayId, secretsStoreId } = facts;
    if (!accountId) {
      const accounts = await api('GET', '/accounts');
      if (!accounts?.length) throw new CallError('This Cloudflare sign-in has no account.', 409);
      ({ id: accountId, name: accountName } = accounts[0]);
    }
    if (!secretsStoreId) {
      const stores = await api('GET', `/accounts/${accountId}/secrets_store/stores`);
      secretsStoreId = stores?.[0]?.id ?? (await api('POST', `/accounts/${accountId}/secrets_store/stores`, { name: 'default_secrets_store' })).id;
    }
    if (!gatewayId) {
      gatewayId = `agents-${crypto.randomBytes(3).toString('hex')}`;
      await api('POST', `/accounts/${accountId}/ai-gateway/gateways`, { id: gatewayId, store_id: secretsStoreId, authentication: true, collect_logs: false, cache_ttl: 0, cache_invalidate_on_update: false, rate_limiting_interval: 0, rate_limiting_limit: 0, rate_limiting_technique: 'fixed' });
    }
    await persist.write({ ...facts, accountId, accountName, gatewayId, secretsStoreId });
  }

  async function finishSignIn(code, verifier, redirectUri, relayScopes) {
    await tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: redirectUri, code_verifier: verifier });
    await provision();
    await persist.write({ ...persist.read(), relayScopes });
    signedIn = true; problem = '';
  }

  const ready = () => { const facts = persist.read(); if (!signedIn || !facts.gatewayId) throw new CallError('Sign in to Cloudflare first.', 409); return facts; };

  const pathsFor = facts => ({
    secrets: `/accounts/${facts.accountId}/secrets_store/stores/${facts.secretsStoreId}/secrets`,
    configs: `/accounts/${facts.accountId}/ai-gateway/gateways/${facts.gatewayId}/provider_configs`,
  });
  const usable = record => !!(record?.secretId && record.configId);
  const ignoreMissing = request => request.catch(error => { if (error.status !== 404) throw error; });

  function remember(providerId, record) {
    const facts = persist.read(), secrets = { ...facts.secrets };
    if (record.secretId || record.configId) secrets[providerId] = record;
    else delete secrets[providerId];
    return persist.write({ ...facts, secrets });
  }

  async function reconcileKey(providerId) {
    const facts = ready(), known = facts.secrets?.[providerId];
    if (!known) return;
    const { secrets, configs } = pathsFor(facts);
    // Only a resource lookup's 404 can remove its local reference. Other failures leave it available for repair or removal.
    const confirmedMissing = (collection, id) => id
      ? api('GET', `${collection}/${id}`, undefined, AbortSignal.timeout(5000)).then(() => false, error => error.status === 404)
      : false;
    const [secretGone, configGone] = await Promise.all([confirmedMissing(secrets, known.secretId), confirmedMissing(configs, known.configId)]);
    if (persist.read().secrets?.[providerId] !== known) return persist.read().secrets?.[providerId];
    if (secretGone || configGone) {
      await remember(providerId, { ...known, secretId: secretGone ? null : known.secretId, configId: configGone ? null : known.configId });
    }
    return persist.read().secrets?.[providerId];
  }

  return {
    id: 'cloudflare', label: 'Cloudflare', note: 'Keys go into your Cloudflare account\'s Secrets Store, where nobody can read them back. Apps call through your AI Gateway.',
    fields: [],
    /** Reads whether a refresh token is already saved, so a restart stays signed in. */
    init() { return booting ??= credentials.get(REFRESH_TARGET).then(token => { signedIn = !!token; refreshToken = token; }, () => {}); },
    describe() {
      const facts = persist.read();
      if (pending) return { state: 'signing-in', signInUrl: pending.url, signInLabel: 'Sign in to Cloudflare' };
      if (signedIn && facts.gatewayId) return { state: 'ready', account: facts.accountName ?? 'Cloudflare account' };
      if (!setting('clientId')) return { state: 'unavailable', problem: 'Cloudflare sign-in is not set up in this version of XR Build.', signInLabel: 'Sign in to Cloudflare' };
      return { state: 'signed-out', signInLabel: 'Sign in to Cloudflare', ...(problem ? { problem } : {}) };
    },

    /** `relayScopes`: also ask for what setting up the relay needs; the answer is remembered with the account. */
    async signIn({ relayScopes = false } = {}) {
      if (!setting('clientId')) throw new CallError('Cloudflare sign-in is not set up in this version of XR Build.', 409);
      if (pending) return;
      const verifier = b64url(crypto.randomBytes(48)), state = b64url(crypto.randomBytes(16));
      const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
      const { authorize } = await endpoints();
      let redirectUri = '', done = false, timer;
      const end = () => { done = true; clearTimeout(timer); server?.close(); pending = null; };
      const server = await listen(setting('callbackPort'), (req, res) => {
        const url = new URL(req.url, 'http://127.0.0.1');
        if (url.pathname !== '/callback') { res.writeHead(404).end(); return; }
        const reply = text => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(`<!doctype html><title>Cloudflare</title><p>${text}</p>`); };
        if (done || url.searchParams.get('state') !== state) { res.writeHead(400).end(); return; }
        const code = url.searchParams.get('code');
        if (!code) { const error = url.searchParams.get('error'); problem = error === 'access_denied' ? 'Cloudflare sign-in was cancelled.' : `Cloudflare did not complete the sign-in${error ? `: ${url.searchParams.get('error_description') ?? error}` : '.'}`.slice(0, 240); reply('Sign-in did not finish. You can close this tab.'); end(); return; }
        reply('Signed in. You can close this tab and return to XR Build.');
        finishSignIn(code, verifier, redirectUri, relayScopes).then(() => true, error => { problem = `Cloudflare sign-in failed: ${redact(error.message, secretsToHide())}`.slice(0, 240); return false; })
          // The sign-in is over (state is `ready`) before the hook runs, because the hook uses the store.
          .then(async ok => { end(); if (ok) await onSignedIn(); });
      });
      redirectUri = `http://127.0.0.1:${server.port}/callback`;
      const url = new URL(authorize);
      for (const [key, value] of Object.entries({ response_type: 'code', client_id: setting('clientId'), redirect_uri: redirectUri, scope: relayScopes ? `${setting('scope')} ${setting('relayScope')}` : setting('scope'), state, code_challenge: challenge, code_challenge_method: 'S256' })) url.searchParams.set(key, value);
      problem = '';
      timer = setTimeout(() => { if (!done) { problem = 'Cloudflare sign-in timed out.'; end(); } }, timeoutMs);
      timer.unref?.();
      pending = { url: url.href, close: end };
    },
    async signOut() {
      pending?.close();
      await credentials.delete(REFRESH_TARGET);
      access = null; refreshToken = null; signedIn = false; problem = '';
      // Keys, secrets, provider configs and the gateway stay recorded and in the account: signing in again uses them.
    },
    /** Authenticated calls for the relay's setup; a failed answer is a CallError with no token in it. */
    request: api,
    facts: () => persist.read(),
    ready: () => ready(),
    gatewayBase: () => `${setting('gatewayBase').replace(/\/+$/, '')}/${ready().accountId}/${ready().gatewayId}`,
    /** Whether the account holds a key (or a half-saved one) for this provider. */
    holds: providerId => !!persist.read().secrets?.[providerId],
    holdsConfig: providerId => usable(persist.read().secrets?.[providerId]),
    holdsKeys: () => Object.keys(persist.read().secrets ?? {}).length > 0,
    reconcileKey,

    async saveKey(providerId, key, _entry, adapter) {
      const known = await reconcileKey(providerId), facts = ready();
      const { secrets, configs } = pathsFor(facts), name = `${facts.gatewayId}_${adapter.gatewaySlug}_${ALIAS}`;
      let secretId = known?.secretId, configId = known?.configId;
      if (secretId) {
        try { await api('PATCH', `${secrets}/${secretId}`, { value: key, scopes: ['ai_gateway'] }); }
        catch (error) {
          if (error.status !== 404) throw error;
          secretId = null;
          await remember(providerId, { secretId, configId, name });
        }
      }
      if (!secretId) {
        if (configId) {
          // A dangling config still owns the provider alias. Only a save may replace it, never a metadata refresh.
          await ignoreMissing(api('DELETE', `${configs}/${configId}`));
          configId = null;
          await remember(providerId, { secretId, configId, name });
        }
        secretId = (await api('POST', secrets, [{ name, value: key, scopes: ['ai_gateway'], comment: 'XR Build' }]))?.[0]?.id;
        if (!secretId) throw new CallError('Cloudflare did not confirm the saved key.', 502);
        // Recorded before the gateway call, so a failure there never leaves a secret nobody can find to remove.
        await remember(providerId, { secretId, configId: null, name });
      }
      if (!configId) {
        configId = (await api('POST', configs, { provider_slug: adapter.gatewaySlug, alias: ALIAS, secret_id: secretId, default_config: true }))?.id;
        if (!configId) throw new CallError('Cloudflare did not confirm the provider configuration.', 502);
        await remember(providerId, { secretId, configId, name });
      }
    },
    /** The record is kept until the account confirms each delete, so a failure never orphans a secret nobody can find; a 404 means it is already gone. */
    async removeKey(providerId) {
      const facts = persist.read(), known = facts.secrets?.[providerId];
      if (!known) return;
      if (!signedIn) throw new CallError('Sign in to Cloudflare first.', 409);
      const { secrets, configs } = pathsFor(facts);
      if (known.configId) {
        await ignoreMissing(api('DELETE', `${configs}/${known.configId}`));
        await remember(providerId, { ...known, configId: null });
      }
      if (known.secretId) {
        await ignoreMissing(api('DELETE', `${secrets}/${known.secretId}`));
        await remember(providerId, { ...known, secretId: null, configId: null });
      }
    },
    async route(adapter, providerId) {
      const facts = ready();
      if (!usable(facts.secrets?.[providerId])) return null;
      const token = await accessToken();
      return { baseUrl: `${setting('gatewayBase').replace(/\/+$/, '')}/${facts.accountId}/${facts.gatewayId}/${adapter.gatewayPath}`, headers: { 'cf-aig-authorization': `Bearer ${token}` } };
    },
  };
}
