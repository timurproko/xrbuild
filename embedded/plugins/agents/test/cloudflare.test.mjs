// Intent: the captain's brief - Sign in to Cloudflare uses OAuth with PKCE, the refresh token lives only in Credential
// Manager, a key goes to Secrets Store as a gateway provider key only once the provider accepts it, and calls go through
// the gateway. Several named keys per provider each get their own secret and provider config. Everything runs against a
// local stand-in; no Cloudflare resource is touched.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createAgents } from '../src/service.mjs';
import { anthropicServer, fakeCredentials, GOOD_KEY, json, openAiServer, OTHER_KEY, serve, tempFolder } from './standin.mjs';

const BAD_KEY = 'sk-test-WRONG-0123456789abcdef';
const REFRESH = 'refresh-token-DISTINCT-9d41';
const secretsPath = '/accounts/acc1/secrets_store/stores/store1/secrets';
/** The keys Credential Manager holds for a provider, whatever each key's credential name. */
const onThisPc = (context, provider = 'openai') => [...context.credentials.map].filter(([target]) => target.startsWith(`xr-build/agents/key/${provider}`)).map(([, key]) => key);
const gatewayIdOf = async context => JSON.parse(await fs.readFile(path.join(context.workspace, 'config', 'plugins', 'agents', 'state.json'), 'utf8')).storage.cloudflare.gatewayId;

/** Records the authorize URL's challenge so the token step can verify the verifier against it. */
async function cloudflareServer(gatewayHits) {
  const seen = { challenge: null, scope: '', grants: [], order: [], failConfig: false, failName: false, failDelete: false, failLookup: false, secrets: new Map(), configs: new Map() };
  let nextSecret = 0, nextConfig = 0;
  const found = (res, result) => json(res, 200, { success: true, result });
  const missing = (res, message) => json(res, 404, { success: false, errors: [{ message }] });
  const unavailable = (res, message) => json(res, 503, { success: false, errors: [{ message }] });
  const server = await serve(async (request, _req, res) => {
    const url = new URL(request.path, 'http://x'), form = request.headers['content-type']?.includes('x-www-form') ? new URLSearchParams(request.raw) : null;
    if (url.pathname === '/.well-known/openid-configuration') return json(res, 200, { authorization_endpoint: `${server.origin}/oauth2/auth`, token_endpoint: `${server.origin}/oauth2/token` });
    if (url.pathname === '/oauth2/auth') { seen.scope = url.searchParams.get('scope') ?? ''; return json(res, 204, {}); }
    if (url.pathname === '/oauth2/token') {
      seen.grants.push(Object.fromEntries(form));
      if (form.get('grant_type') === 'authorization_code') {
        const challenge = crypto.createHash('sha256').update(form.get('code_verifier')).digest('base64url');
        if (challenge !== seen.challenge || form.get('code') !== 'code-1') return json(res, 400, { error: 'invalid_grant' });
        const scope = seen.grantedScope ?? seen.scope, relay = seen.scope.includes('account-api-tokens.write');
        return json(res, 200, { access_token: relay ? 'access-token-2' : 'access-token-1', ...(scope.split(' ').includes('offline_access') ? { refresh_token: relay ? 'test-relay-refresh' : REFRESH } : {}), expires_in: 3600, scope });
      }
      if (seen.rotate) {
        if (form.get('refresh_token') !== (seen.currentRefresh ?? REFRESH)) return json(res, 400, { error: 'invalid_grant' });
        seen.currentRefresh = `test-rotated-${seen.grants.length}`;
        return json(res, 200, { access_token:'access-token-2', refresh_token:seen.currentRefresh, expires_in:3600 });
      }
      return json(res, 200, { access_token: 'access-token-2', expires_in: 3600 });
    }
    if (url.pathname.startsWith('/client/v4/')) {
      const api = url.pathname.slice('/client/v4'.length);
      if (!/^Bearer access-token-[12]$/.test(request.headers.authorization ?? '')) return json(res, 401, { success: false, errors: [{ message: 'Authentication error' }] });
      seen.order.push(`${request.method} ${api}`);
      if (api === '/accounts') return seen.failCandidate && request.headers.authorization === 'Bearer access-token-2'
        ? unavailable(res, 'Cannot read the account') : json(res, 200, { success: true, result: [{ id: 'acc1', name: 'Studio account' }] });
      if (api === '/accounts/acc1/secrets_store/stores' && request.method === 'GET') return json(res, 200, { success: true, result: [] });
      if (api === '/accounts/acc1/secrets_store/stores') return json(res, 200, { success: true, result: { id: 'store1', name: 'default_secrets_store' } });
      if (api === '/accounts/acc1/secrets_store/stores/store1' && request.method === 'GET') return seen.missingStore
        ? json(res, 404, { success: false, errors: [{ code: 7003, message: 'Fixture store missing' }] })
        : found(res, { id: 'store1' });
      if (request.method === 'GET' && /^\/accounts\/acc1\/ai-gateway\/gateways\/[^/]+$/.test(api)) return found(res, { id: api.split('/').at(-1) });
      if (api === '/accounts/acc1/ai-gateway/gateways') { seen.gatewayStore = request.body.store_id; return json(res, 200, { success: true, result: { id: request.body.id } }); }
      if (request.method === 'DELETE' && (seen.failDelete === true || seen.failDelete === api.split('/').at(-1))) return json(res, 500, { success: false, errors: [{ message: 'delete unavailable' }] });
      if (request.method === 'GET' && (api === secretsPath || api.endsWith('/provider_configs'))) {
        const page = Number(url.searchParams.get('page') ?? 1), isSecrets = api === secretsPath;
        if (isSecrets && seen.waitForSecrets) await seen.waitForSecrets();
        const fail = isSecrets ? seen.secretListFailure : seen.configListFailure;
        if (fail && page === (fail.page ?? 1)) return json(res, fail.status, { success: false, errors: [{ code: fail.code, message: fail.message }] });
        if (seen.failLookup) return unavailable(res, 'metadata unavailable');
        const listed = [...(isSecrets ? seen.secrets : seen.configs).values()], perPage = seen.pageSize ?? 100;
        const result = listed.slice((page - 1) * perPage, page * perPage);
        return json(res, 200, { success: true, errors: [], result, ...(isSecrets ? { result_info: { page, count: result.length, per_page: perPage, total_count: listed.length, total_pages: Math.ceil(listed.length / perPage) } } : {}) });
      }
      if (api === secretsPath && request.method === 'POST') {
        const [{ name, comment, scopes, value }] = request.body;
        // Wrangler lists letters, digits, underscores and dashes. A deliberate bad response can echo a value.
        if (seen.failName || !name || /[^A-Za-z0-9_-]/.test(name)) return json(res, 400, { success: false, errors: [{ code: 'invalid_secret_name', message: `invalid_secret_name: ${seen.failName ? value : 'not allowed'}` }] });
        if ([...seen.secrets.values()].some(secret => secret.name === name)) return json(res, 409, { success: false, errors: [{ message: 'A secret with this name already exists' }] });
        const secret = { id: `secret${++nextSecret}`, name, comment, scopes, status: 'active', created: '2025-12-03T10:52:00Z' };
        seen.secrets.set(secret.id, secret);
        return found(res, [secret]);
      }
      if (api.startsWith(`${secretsPath}/`)) {
        if (seen.failLookup && request.method === 'GET') return unavailable(res, 'secrets store unavailable');
        if (request.method === 'PATCH' && seen.goneOnPatch) seen.secrets.delete(api.slice(secretsPath.length + 1));
        const secret = seen.secrets.get(api.slice(secretsPath.length + 1));
        if (!secret) return json(res, 404, { success: false, errors: [{ code: 10009, message: 'Object unavailable in this container.' }] });
        if (request.method === 'DELETE') seen.secrets.delete(secret.id);
        return found(res, secret);
      }
      // Cloudflare requires a store and an explicit default_config when creating a provider key.
      if (api.endsWith('/provider_configs') && request.method === 'POST') {
        if (seen.gatewayStore !== 'store1') return json(res, 400, { success: false, errors: [{ code: 7001, message: 'Gateway does not have a Secrets Store configured.' }] });
        if (typeof request.body.default_config !== 'boolean') return json(res, 400, { success: false, errors: [{ code: 7001, message: 'Required', path: ['body', 'default_config'] }] });
        if (seen.failConfig) return unavailable(res, 'gateway unavailable');
        const { provider_slug, alias, secret_id, default_config } = request.body;
        const gateway = api.split('/').at(-2), requiredName = `${gateway}_${provider_slug}_${alias}`;
        if (seen.secrets.get(secret_id)?.name !== requiredName) return missing(res, `Secret ${requiredName} was not found. Create the secret in Secrets Store with name ${requiredName} before creating this provider config.`);
        if ([...seen.configs.values()].some(config => config.provider_slug === provider_slug && config.alias === alias)) return json(res, 409, { success: false, errors: [{ message: 'Provider key already exists' }] });
        const config = { id: `config${++nextConfig}`, provider_slug, alias, secret_id, default_config };
        seen.configs.set(config.id, config);
        return found(res, config);
      }
      const configId = /\/provider_configs\/([^/]+)$/.exec(api)?.[1];
      if (configId) {
        if (seen.failLookup && request.method === 'GET') return unavailable(res, 'gateway unavailable');
        const config = seen.configs.get(configId);
        if (!config) return missing(res, 'Provider key not found');
        if (request.method === 'DELETE') seen.configs.delete(config.id);
        return found(res, config);
      }
      return json(res, 200, { success: true, result: {} });
    }
    if (url.pathname.startsWith('/v1/acc1/')) return gatewayHits(request, res, seen);
    json(res, 404, {});
  });
  server.seen = seen;
  return server;
}

async function setup(t, endpointOverrides = {}, timeoutMs = 5000, now = Date.now) {
  const workspace = await tempFolder(t, 'agents-cf');
  const provider = await openAiServer(), anthropic = await anthropicServer(), credentials = fakeCredentials();
  const gatewayCalls = [];
  const cloudflare = await cloudflareServer((request, res, { configs, secrets }) => {
    gatewayCalls.push(request);
    if (!/^Bearer access-token-[12]$/.test(request.headers['cf-aig-authorization'] ?? '') || request.headers.authorization) return json(res, 401, { error: 'bad gateway auth' });
    const provider = new URL(request.path, 'http://x').pathname.split('/')[4], alias = request.headers['cf-aig-byok-alias'];
    const config = [...configs.values()].find(record => record.provider_slug === provider && (alias ? record.alias === alias : record.default_config));
    if (!config || !secrets.has(config.secret_id)) return json(res, 404, { errors: [{ message: 'Provider API key not found' }] });
    if (request.path.endsWith('/chat/completions')) return json(res, 200, { id: 'chatcmpl-1', object: 'chat.completion', model: 'gpt-4o-mini', choices: [{ index: 0, message: { role: 'assistant', content: 'Hello' }, finish_reason: 'stop' }], usage: { prompt_tokens: 11, completion_tokens: 2, total_tokens: 13 } });
    return json(res, 200, { object: 'list', data: [{ id: 'gpt-4o-mini' }] });
  });
  // The typed key is tested against the provider directly, so the provider's real address is steered to its stand-in.
  const fetchImpl = async (url, init) => {
    if (cloudflare.seen.lookupNetwork && init?.method === 'GET' && new URL(url).pathname === `/client/v4${secretsPath}`) throw cloudflare.seen.lookupNetwork;
    return String(url).startsWith('https://api.openai.com') ? fetch(`${provider.origin}${new URL(url).pathname}`, init)
      : String(url).startsWith('https://api.anthropic.com') ? fetch(`${anthropic.origin}${new URL(url).pathname}`, init) : fetch(url, init);
  };
  const endpoints = { issuer: cloudflare.origin, apiBase: `${cloudflare.origin}/client/v4`, gatewayBase: `${cloudflare.origin}/v1`, callbackPort: '0', clientId: 'client-xrb', ...endpointOverrides };
  const service = await createAgents({ workspace, credentials, fetch: fetchImpl, timeoutMs, endpoints, now });
  t.after(async () => { await service.close(); await provider.close(); await anthropic.close(); await cloudflare.close(); await fs.rm(workspace, { recursive: true, force: true }); });
  const call = (action, body, method = 'POST') => method === 'GET' ? service.request('state/cloudflare', method) : service.request(action, method, { storage: 'cloudflare', ...body });
  await call('provider/add', { id: 'openai' });
  return { service, call, cloudflare, provider, credentials, gatewayCalls, workspace, fetchImpl, endpoints };
}

// Wait for the loopback result to become visible in the Cloudflare view.
async function signIn({ call }, code = 'code-1', action = 'storage/sign-in') {
  const started = await call(action, {});
  const extra = action === 'relay/authorize';
  assert.equal(started.storage.state, extra ? 'ready' : 'signing-in');
  if (extra) assert.equal(started.relay.authorizing, true);
  const url = new URL(extra ? started.relay.authorizationUrl : started.storage.signInUrl);
  await fetch(url);
  const redirect = new URL(url.searchParams.get('redirect_uri'));
  redirect.searchParams.set('code', code); redirect.searchParams.set('state', url.searchParams.get('state'));
  return { url, redirect, finish: async () => { await fetch(redirect); for (let i = 0; i < 100; i++) { const now = await call('state', undefined, 'GET'); if (now.storage.state !== 'signing-in' && !now.relay.authorizing) return now; await new Promise(r => setTimeout(r, 20)); } throw new Error('sign-in never finished'); } };
}

// Intent: sign-in works with no client id typed by anyone. Cloudflare knows XR Build by this id, so the request must carry
// exactly it when nothing stands in for it.
test('with no stand-in client, sign-in sends the OAuth client id registered for XR Build', async t => {
  const context = await setup(t, { clientId: undefined });
  const { url } = await signIn(context);
  assert.equal(url.searchParams.get('client_id'), 'e0c4faea6df07ddd4a4623cbf54c92ec');
});

test('Sign in builds a PKCE S256 authorization request and exchanges the code with the verifier', async t => {
  const context = await setup(t);
  const { url, finish } = await signIn(context);
  assert.equal(url.origin, context.cloudflare.origin);
  assert.equal(url.pathname, '/oauth2/auth');
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(url.searchParams.get('client_id'), 'client-xrb');
  assert.match(url.searchParams.get('redirect_uri'), /^http:\/\/127\.0\.0\.1:\d+\/callback$/);
  context.cloudflare.seen.challenge = url.searchParams.get('code_challenge');
  const done = await finish();
  assert.equal(done.storage.state, 'ready');
  assert.equal(done.storage.account, 'Studio account');
  const exchange = context.cloudflare.seen.grants[0];
  assert.equal(exchange.grant_type, 'authorization_code');
  assert.equal(exchange.redirect_uri, url.searchParams.get('redirect_uri'));
  assert.equal(exchange.client_secret, undefined);
});

test('a callback with the wrong state is refused and the sign-in stays pending', async t => {
  const context = await setup(t);
  const { url } = await signIn(context);
  const redirect = new URL(url.searchParams.get('redirect_uri'));
  redirect.searchParams.set('code', 'code-1'); redirect.searchParams.set('state', 'forged');
  assert.equal((await fetch(redirect)).status, 400);
  assert.equal((await context.call('state', undefined, 'GET')).storage.state, 'signing-in');
  await context.call('storage/sign-out', {});
});

// Cloudflare issues a refresh token only for an offline_access request; without one the sign-in lapses within the hour and at every restart.
test('the authorization request asks for offline_access, so a refresh token is kept', async t => {
  const context = await setup(t);
  const { url, finish } = await signIn(context);
  assert.ok(url.searchParams.get('scope').split(' ').includes('offline_access'));
  context.cloudflare.seen.challenge = url.searchParams.get('code_challenge');
  await finish();
  assert.equal(context.credentials.map.get('xr-build/agents/cloudflare-refresh-token'), REFRESH);
});

test('a refusal from Cloudflare at sign-in says why', async t => {
  const context = await setup(t);
  const started = await context.call('storage/sign-in', {});
  const url = new URL(started.storage.signInUrl);
  const redirect = new URL(url.searchParams.get('redirect_uri'));
  redirect.searchParams.set('error', 'invalid_scope'); redirect.searchParams.set('error_description', "The OAuth 2.0 Client is not allowed to request scope 'x'."); redirect.searchParams.set('state', url.searchParams.get('state'));
  const result = await fetch(redirect);
  const page = await result.text();
  assert.match(page, /<h1>Sign-in failed<\/h1>/);
  assert.doesNotMatch(page, /invalid_scope|not allowed to request scope/);
  const now = await context.call('state', undefined, 'GET');
  assert.equal(now.storage.state, 'signed-out');
  assert.match(now.storage.problem, /did not complete the sign-in: The OAuth 2\.0 Client is not allowed to request scope 'x'\./);
});

test('the refresh token goes only to Credential Manager, never to settings files or answers', async t => {
  const context = await setup(t);
  const { url, finish } = await signIn(context);
  context.cloudflare.seen.challenge = url.searchParams.get('code_challenge');
  const done = await finish();
  assert.equal(context.credentials.map.get('xr-build/agents/cloudflare-refresh-token'), REFRESH);
  const files = [];
  for (const entry of await fs.readdir(context.workspace, { recursive: true, withFileTypes: true })) if (entry.isFile()) files.push(await fs.readFile(path.join(entry.parentPath, entry.name), 'utf8'));
  assert.ok(!(JSON.stringify(done) + files.join('')).includes(REFRESH));
  assert.ok(!(JSON.stringify(done) + files.join('')).includes('access-token-1'));
});

test('sign-in makes the secrets store and a gateway once; a key reaches Secrets Store only after the provider accepts it', async t => {
  const context = await setup(t);
  const { url, finish } = await signIn(context);
  context.cloudflare.seen.challenge = url.searchParams.get('code_challenge');
  await finish();
  const { order } = context.cloudflare.seen;
  assert.deepEqual(order.slice(0, 4), ['GET /accounts', 'GET /accounts/acc1/secrets_store/stores', 'POST /accounts/acc1/secrets_store/stores', 'POST /accounts/acc1/ai-gateway/gateways']);

  const rejected = await context.call('key/save', { id: 'openai', key: BAD_KEY });
  assert.equal(rejected.result.ok, false);
  assert.equal(order.filter(entry => entry.endsWith('/secrets')).length, 0, 'a rejected key must not reach Secrets Store');

  const keyId = (await context.call('key/save', { id: 'openai', key: GOOD_KEY })).providers[0].keys[0].id;
  const secrets = context.cloudflare.requests.filter(request => request.path.endsWith('/secrets') && request.method === 'POST');
  assert.equal(secrets.length, 1);
  assert.equal(secrets[0].body[0].name, `${await gatewayIdOf(context)}_openai_${keyId}`, 'an unnamed key is named after the gateway, provider and its alias');
  assert.deepEqual(secrets[0].body[0].scopes, ['ai_gateway']);
  assert.equal(secrets[0].body[0].comment, 'XR Build');
  const config = context.cloudflare.requests.find(request => request.path.endsWith('/provider_configs'));
  assert.deepEqual(config.body, { provider_slug: 'openai', alias: keyId, secret_id: 'secret1', default_config: true });
});

test('with Cloudflare the saved key is never read back: calls and tests go through the gateway with the gateway token only', async t => {
  const context = await setup(t);
  const { url, finish } = await signIn(context);
  context.cloudflare.seen.challenge = url.searchParams.get('code_challenge');
  await finish();
  const keyId = (await context.call('key/save', { id: 'openai', key: GOOD_KEY })).providers[0].keys[0].id;
  const tested = await context.call('key/test', { id: 'openai' });
  assert.equal(tested.result.ok, true);
  const request = context.gatewayCalls.at(-1);
  assert.match(request.path, /^\/v1\/acc1\/agents-[0-9a-f]{6}\/openai\/models$/);
  assert.equal(request.headers['cf-aig-authorization'], 'Bearer access-token-1');
  assert.equal(request.headers['cf-aig-byok-alias'], keyId);
  assert.equal(request.headers.authorization, undefined);
  assert.deepEqual(onThisPc(context), []);
});

test('Add key stays off until Cloudflare is signed in', async t => {
  const context = await setup(t);
  assert.deepEqual((await context.call('key/save', { id: 'openai', key: GOOD_KEY })).result, { ok: false, status: 409, problem: 'Sign in to Cloudflare first.' });
  assert.equal((await context.call('state', undefined, 'GET')).storage.state, 'signed-out');
});

const signedInContext = async (t, timeoutMs, now) => {
  const context = await setup(t, {}, timeoutMs, now);
  const { url, finish } = await signIn(context);
  context.cloudflare.seen.challenge = url.searchParams.get('code_challenge');
  await finish();
  return context;
};

// Intent: deleting a Cloudflare secret removes Saved and Ready on refresh, but keeps the provider and lets Add key work.
test('a secret deleted in Cloudflare disappears on refresh and saving again creates a fresh secret', async t => {
  const context = await signedInContext(t);
  await context.call('provider/add', { id: 'anthropic' });
  const original = await context.call('key/save', { id: 'anthropic', key: GOOD_KEY, name: 'FIXTURE_ANTHROPIC' });
  assert.equal(original.providers.find(provider => provider.id === 'anthropic').keys.length, 1, 'this is a saved v2 key before the deletion');
  const { secrets, configs, grants, order } = context.cloudflare.seen;
  secrets.delete('secret1');
  await context.service.close();
  const reopened = await createAgents({ workspace: context.workspace, credentials: context.credentials, fetch: context.fetchImpl, endpoints: context.endpoints });
  t.after(() => reopened.close());

  const refreshed = await reopened.request('state/cloudflare', 'GET');
  const anthropic = refreshed.providers.find(provider => provider.id === 'anthropic');
  assert.deepEqual([anthropic.keys, anthropic.ready, anthropic.defaultModel], [[], false, '']);
  assert.deepEqual((await reopened.agents.availability('cloudflare')).providers, []);
  assert.ok(order.includes(`GET ${secretsPath}`), 'first load proves absence from the complete empty store');
  assert.equal(order.some(item => /^GET .*\/secrets\/secret1$/.test(item)), false, 'a one-off item response is not the source of truth');
  assert.equal(configs.size, 0, 'only the dangling provider config owned by the missing secret is cleaned');
  assert.equal(grants.filter(grant => grant.grant_type === 'refresh_token').length, 1, 'the two metadata checks share one refresh after reopening');

  const saved = await reopened.request('key/save', 'POST', { id: 'anthropic', key: OTHER_KEY, name: 'FIXTURE_ANTHROPIC', storage: 'cloudflare' });
  assert.equal(saved.providers.find(provider => provider.id === 'anthropic').ready, true);
  assert.deepEqual([...secrets.keys()], ['secret2']);
  assert.deepEqual([...configs.values()].map(({ secret_id }) => secret_id), ['secret2']);
});

// Intent: Replace checks Cloudflare again if the secret was deleted after the last Settings read.
test('replacing a key checks that the original secret still exists before updating it', async t => {
  const context = await signedInContext(t);
  const keyId = (await context.call('key/save', { id: 'openai', key: GOOD_KEY })).providers[0].keys[0].id;
  assert.equal((await context.call('state', undefined, 'GET')).providers[0].ready, true);
  const { secrets, order } = context.cloudflare.seen;
  secrets.delete('secret1');

  const replaced = await context.call('key/save', { id: 'openai', key: OTHER_KEY, keyId });
  assert.deepEqual(replaced.result, { ok: false, status: 404, problem: 'This key was deleted. Add it again.' });
  assert.deepEqual(replaced.providers[0].keys, []);
  assert.equal(secrets.size, 0);
  assert.equal(order.some(request => /^PATCH .*\/secrets\/secret1$/.test(request)), false);
  assert.equal((await context.call('key/remove', { id: 'openai', keyId })).providers[0].keys.length, 0, 'Delete already gone succeeds');
});

test('a secret deleted between the Replace lookup and PATCH is never recreated', async t => {
  const context = await signedInContext(t), { secrets, configs } = context.cloudflare.seen;
  const keyId = (await context.call('key/save', { id: 'openai', key: GOOD_KEY })).providers[0].keys[0].id;
  context.cloudflare.seen.goneOnPatch = true;
  const result = await context.call('key/save', { id: 'openai', key: OTHER_KEY, keyId });
  assert.equal(result.result.problem, 'This key was deleted. Add it again.');
  assert.deepEqual([result.providers[0].keys.length, secrets.size, configs.size], [0, 0, 0]);
});

test('Cloudflare opening checks are coalesced and throttled, and ambiguous lookups cannot delete a key', async t => {
  let time = Date.now();
  const context = await signedInContext(t, undefined, () => time);
  const keyId = (await context.call('key/save', { id: 'openai', key: GOOD_KEY })).providers[0].keys[0].id;
  const { seen } = context.cloudflare;
  const gets = () => seen.order.filter(item => item === `GET ${secretsPath}`).length;
  const deletes = () => seen.order.filter(item => item.startsWith('DELETE '));
  await Promise.all([context.service.agents.reconcileCloudflareOffers(), context.call('state', undefined, 'GET'), context.call('state', undefined, 'GET')]);
  assert.equal(gets(), 1);
  seen.secrets.delete('secret1');
  // The missing secret is not inferred from a failed router, expired grant or temporary account outage.
  for (const [status, message] of [[401, 'Secret not found'], [403, 'Secret not found'], [404, 'Route not found'], [404, 'Secrets Store not found'], [408, 'Timed out'], [429, 'Throttled'], [503, 'Secret not found']]) {
    time += 10_000; seen.secretListFailure = { status, code: 9109, message };
    assert.equal((await context.call('state', undefined, 'GET')).providers[0].keys[0].id, keyId);
    assert.deepEqual(deletes(), []);
  }
  seen.secretListFailure = null;
  for (const error of [new TypeError('Fixture offline'), new DOMException('Fixture timeout', 'TimeoutError')]) {
    time += 10_000; seen.lookupNetwork = error;
    assert.equal((await context.call('state', undefined, 'GET')).providers[0].keys[0].id, keyId);
    assert.deepEqual(deletes(), []);
  }
  seen.lookupNetwork = null;
  assert.equal((await context.call('state', undefined, 'GET')).providers[0].keys.length, 1, 'no same-window recheck');
  // Only an exact missing result for our secret triggers cleanup. A separately managed config remains untouched.
  seen.configs.set('outside', { id: 'outside', secret_id: 'outside', provider_slug: 'openai', alias: 'outside' });
  seen.failDelete = 'config1'; time += 10_000;
  assert.equal((await context.call('state', undefined, 'GET')).providers[0].keys.length, 0);
  assert.equal((await context.service.agents.availability('cloudflare')).available, false);
  assert.deepEqual([...seen.configs.keys()], ['config1', 'outside']);
  seen.failDelete = false; time += 10_000;
  await context.call('state', undefined, 'GET');
  assert.deepEqual([...seen.configs.keys()], ['outside']);
  assert.ok(deletes().length && deletes().every(item => item.endsWith('/provider_configs/config1')));
});

test('documented deleted status removes the owned key; pending status is not a deletion', async t => {
  let time = Date.now();
  const { call, cloudflare: { seen } } = await signedInContext(t, undefined, () => time);
  const warnings = t.mock.method(console, 'warn', () => {});
  await call('key/save', { id: 'openai', key: GOOD_KEY });
  seen.secrets.get('secret1').status = 'pending';
  assert.equal((await call('state', undefined, 'GET')).providers[0].keys.length, 1);
  assert.deepEqual(warnings.mock.calls.map(call => call.arguments[0]), ['[AI] Cloudflare key check inconclusive: resource=secret http=200 code=- status=pending.']);
  seen.secrets.get('secret1').status = 'deleted'; time += 10_000;
  assert.equal((await call('state', undefined, 'GET')).providers[0].keys.length, 0);
  assert.equal(seen.configs.size, 0);
  assert.equal(seen.secrets.get('secret1').status, 'deleted', 'no attempt to delete the tombstone again');
});

test('parent and every inventory page must be confirmed before pruning; diagnostics are numeric and key-free', async t => {
  let time = Date.now();
  const { call, cloudflare: { seen } } = await signedInContext(t, undefined, () => time);
  const warnings = t.mock.method(console, 'warn', () => {});
  const key = (await call('key/save', { id: 'openai', key: GOOD_KEY, name: 'PRIVATE_FIXTURE_NAME' })).providers[0].keys[0];
  seen.secrets.delete('secret1');
  seen.pageSize = 1;
  for (const id of ['unowned1', 'unowned2']) seen.secrets.set(id, { id, status: 'active' });
  for (const [kind, field, page, status] of [
    ['secrets', 'secretListFailure', 1, 403], ['secrets', 'secretListFailure', 1, 429], ['secrets', 'secretListFailure', 2, 503],
    ['provider-configs', 'configListFailure', 1, 404], ['provider-configs', 'configListFailure', 2, 502],
  ]) {
    time += 10_000;
    seen[field] = { page, status, code: 7654, message: `Never log acc1 store1 secret1 PRIVATE_FIXTURE_NAME ${GOOD_KEY}` };
    const view = await call('state', undefined, 'GET');
    assert.equal(view.providers[0].keys[0].id, key.id, `${kind} HTTP ${status}, page ${page}`);
    assert.equal(seen.configs.size, 1);
    assert.equal(warnings.mock.calls.at(-1).arguments[0], `[AI] Cloudflare key check inconclusive: resource=${kind} http=${status} code=7654 status=-.`);
    seen[field] = undefined;
  }
  assert.equal(warnings.mock.calls.length, 5);
  seen.missingStore = true; time += 10_000;
  const missing = await call('state', undefined, 'GET');
  assert.equal(missing.providers[0].keys[0].id, key.id);
  assert.match(missing.storage.problem, /Secrets Store could not be found/);
  assert.equal(warnings.mock.calls.at(-1).arguments[0], '[AI] Cloudflare key check inconclusive: resource=secrets-store http=404 code=7003 status=-.');
  seen.missingStore = false; time += 10_000;
  const complete = await call('state', undefined, 'GET');
  assert.equal(complete.storage.problem, undefined);
  assert.equal(complete.providers[0].keys.length, 0);
  assert.deepEqual([...seen.secrets.keys()], ['unowned1', 'unowned2']);
});

test('automatic reads remove a missing gateway config without touching its secret or sending a paid request', async t => {
  const { call, service, cloudflare: { seen }, gatewayCalls } = await signedInContext(t);
  const saved = await call('key/save', { id: 'openai', key: GOOD_KEY, name: 'STUDIO_KEY' });
  seen.configs.clear();
  assert.equal((await call('state', undefined, 'GET')).providers[0].keys.length, 0);
  assert.deepEqual((await service.agents.availability('cloudflare')).providers, []);
  assert.deepEqual([...seen.secrets.keys()], ['secret1']);
  assert.equal(seen.order.some(item => item.startsWith('DELETE ')), false);
  const added = await call('key/save', { id: 'openai', key: OTHER_KEY, name: 'STUDIO_KEY' });
  assert.notEqual(added.providers[0].keys[0].id, saved.providers[0].keys[0].id);
  assert.deepEqual(gatewayCalls, []);
});

test('manual Keys refresh bypasses the cooldown, joins an in-flight check and reports uncertainty', async t => {
  const { call, cloudflare: { seen } } = await signedInContext(t, undefined, () => 1_000_000);
  await call('key/save', { id: 'openai', key: GOOD_KEY });
  const reads = () => seen.order.filter(item => item === `GET ${secretsPath}`).length;
  await call('state', undefined, 'GET'); await call('state', undefined, 'GET');
  assert.equal(reads(), 1, 'automatic reads share the ten-second window');
  seen.secretListFailure = { status: 429, code: 7654 };
  const unclear = await call('key/refresh', {});
  assert.equal(reads(), 2, 'the explicit check bypassed that window');
  assert.equal(unclear.refreshProblem, 'Cloudflare could not be reached. Try again later.');
  assert.equal(unclear.providers[0].keys.length, 1);
  seen.secretListFailure = null;
  const entered = Promise.withResolvers(), release = Promise.withResolvers();
  seen.waitForSecrets = () => { entered.resolve(); return release.promise; };
  seen.secrets.clear();
  const first = call('key/refresh', {});
  await entered.promise;
  const second = call('key/refresh', {}), automatic = call('state', undefined, 'GET');
  try { await new Promise(resolve => setImmediate(resolve)); assert.equal(reads(), 3); }
  finally { release.resolve(); }
  const answers = await Promise.all([first, second, automatic]);
  assert.equal(reads(), 3, 'all requests joined one complete inventory check');
  for (const answer of answers) assert.deepEqual([answer.providers[0].keys.length, answer.refreshProblem], [0, undefined]);
});

test('Use, app calls and relay setup refuse an externally deleted key without borrowing a paid route', async t => {
  const context = await signedInContext(t), { seen } = context.cloudflare;
  const add = async () => (await context.call('key/save', { id: 'openai', key: GOOD_KEY })).providers[0].keys[0].id;
  let keyId = await add(); seen.secrets.clear();
  const use = await context.call('key/update', { id: 'openai', keyId, enabled: false });
  assert.equal(use.providers[0].keys.length, 0);
  keyId = await add(); seen.secrets.clear();
  await assert.rejects(() => context.service.agents.relay.syncApp('sample', { provider: 'openai', key: keyId }), /no longer has a usable Cloudflare key/);
  assert.equal((await context.service.agents.availability('cloudflare')).available, false);
  await assert.rejects(() => context.service.agents.chat({ storage: 'cloudflare', provider: 'openai', usageApp: 'sample', key: keyId, maxTokens: 32, messages: [{ role: 'user', content: 'Fixture' }] },
    { signal: new AbortController().signal }), /no longer saved/);
  assert.deepEqual(context.gatewayCalls, []);
});

test('a gateway failure confirms a missing config without changing its surviving secret', async t => {
  const context = await signedInContext(t);
  const keyId = (await context.call('key/save', { id: 'openai', key: GOOD_KEY, name: 'FIXTURE_KEY' })).providers[0].keys[0].id;
  await context.call('state', undefined, 'GET'); // A later refusal bypasses this automatic check's throttle.
  const { secrets, configs, order } = context.cloudflare.seen;
  configs.delete('config1');

  await assert.rejects(context.service.agents.chat({ storage: 'cloudflare', provider: 'openai', model: 'gpt-4o-mini', usageApp: 'showroom', maxTokens: 32, messages: [{ role: 'user', content: 'Name this display' }] },
    { signal: new AbortController().signal }), /Provider API key not found/);
  assert.deepEqual((await context.service.agents.availability('cloudflare')).providers, [], 'a failed gateway call updates availability without a Settings visit');
  assert.equal(context.gatewayCalls.length, 1, 'a failed call is not replayed');

  const saved = await context.call('key/save', { id: 'openai', key: OTHER_KEY, name: 'FIXTURE_KEY' });
  assert.equal(saved.providers[0].keys.length, 1);
  assert.notEqual(saved.providers[0].keys[0].id, keyId, 'a new key does not revive an excluded alias in already-built apps');
  assert.deepEqual([...secrets.keys()], ['secret1', 'secret2']);
  assert.deepEqual([...configs.keys()], ['config2']);
  assert.ok(!order.some(item => /^(?:DELETE|PATCH) .*\/secrets\/secret1$/.test(item)), 'the remaining cloud secret is untouched');
});

// Intent: an inconclusive cloud read is not proof of deletion, and deleting the key in Agents still removes it remotely.
test('an unavailable cloud lookup retains the saved key until Agents confirms its deletion', async t => {
  const context = await signedInContext(t);
  const keyId = (await context.call('key/save', { id: 'openai', key: GOOD_KEY })).providers[0].keys[0].id;
  const account = context.cloudflare.seen;
  account.failLookup = true;
  const refreshed = await context.call('state', undefined, 'GET');
  assert.equal(refreshed.providers[0].keys.length, 1);
  account.failLookup = false;

  const removed = await context.call('key/remove', { id: 'openai', keyId });
  assert.deepEqual(removed.providers.map(({ id, keys }) => [id, keys]), [['openai', []]]);
  assert.deepEqual([...account.configs.keys(), ...account.secrets.keys()], []);
});

test('signing out only stops using the keys: they stay saved and work again after the next sign-in', async t => {
  const context = await signedInContext(t);
  await context.call('key/save', { id: 'openai', key: GOOD_KEY });
  const out = await context.call('storage/sign-out', {});
  assert.equal(out.storage.state, 'signed-out');
  assert.equal(context.credentials.map.has('xr-build/agents/cloudflare-refresh-token'), false);
  assert.equal(out.providers[0].keys.length, 1);
  assert.equal(out.providers[0].ready, false);
  assert.equal(context.cloudflare.requests.filter(request => request.method === 'DELETE').length, 0, 'nothing was deleted in the account');
  const again = await signIn(context, 'code-1');
  context.cloudflare.seen.challenge = again.url.searchParams.get('code_challenge');
  const back = await again.finish();
  assert.equal(back.providers[0].ready, true);
});

test('cancelling a pending sign-in keeps the saved keys', async t => {
  const context = await signedInContext(t);
  await context.call('key/save', { id: 'openai', key: GOOD_KEY });
  await context.call('storage/sign-out', {});
  const flow = await signIn(context);
  const cancelled = await context.call('storage/cancel-sign-in', {});
  await assert.rejects(fetch(flow.redirect));
  assert.equal(cancelled.storage.state, 'signed-out');
  assert.equal(cancelled.providers[0].keys.length, 1);
});

test('one provider can have independent keys, defaults, usage and switches in both stores', async t => {
  const context = await signedInContext(t), { call, service } = context;
  await call('provider/add', { id: 'openai', storage: 'this-pc' });
  const pc = (await call('key/save', { id: 'openai', key: GOOD_KEY, name: 'SHOWROOM_AI', storage: 'this-pc' })).providers[0].keys[0];
  const cf = (await call('key/save', { id: 'openai', key: OTHER_KEY, name: 'SHOWROOM_AI' })).providers[0].keys[0];
  assert.notEqual(pc.id, cf.id);
  await call('provider/update', { id: 'openai', defaultModel: 'gpt-4o', storage: 'this-pc' });
  assert.notEqual((await service.agents.availability('cloudflare')).providers[0].defaultModel, 'gpt-4o');
  const chat = (storage, key) => service.agents.chat({ storage, provider: 'openai', key, model: 'gpt-4o-mini', usageApp: 'showroom', maxTokens: 32, messages: [{ role: 'user', content: 'Name this display' }] }, { signal: new AbortController().signal });
  await chat(undefined, pc.id); // Caller that names no storage or real app defaults to This PC.
  const pcView = await service.request('state', 'GET');
  assert.ok(pcView.providers[0].keys[0].tokensMonth > 0);
  assert.equal(pcView.storage.options.find(store => store.id === 'cloudflare').state, 'ready');
  assert.equal((await call('state', null, 'GET')).providers[0].keys[0].tokensMonth, 0);
  await chat('cloudflare', cf.id);
  await assert.rejects(chat('this-pc', cf.id), /no longer saved/);
  await assert.rejects(chat('cloudflare', pc.id), /no longer saved/);
  await call('key/update', { id: 'openai', keyId: cf.id, enabled: false });
  assert.equal((await service.agents.availability()).available, true);
  assert.equal((await service.agents.availability('cloudflare')).available, false);
  await call('storage/sign-out', {});
  assert.equal((await service.request('state', 'GET')).storage.options.find(store => store.id === 'cloudflare').state, 'signed-out');
  await chat('this-pc', pc.id);
  assert.equal(onThisPc(context).length, 1);
  assert.deepEqual(deletes(context), []);
});

test('refusing or abandoning extra relay permissions in Cloudflare retains the existing sign-in and keys', async t => {
  const context = await signedInContext(t), { call, credentials, cloudflare } = context;
  const stored = await call('key/save', { id: 'openai', key: GOOD_KEY, name: 'SAVED_KEY' });
  const id = stored.providers[0].keys[0].id;
  for (const cancelled of [false, true]) {
    const flow = await signIn(context, 'invalid-code', 'relay/authorize');
    cloudflare.seen.challenge = flow.url.searchParams.get('code_challenge');
    if (cancelled) { flow.redirect.searchParams.delete('code'); flow.redirect.searchParams.set('error', 'access_denied'); }
    const answer = await flow.finish();
    assert.equal(answer.storage.state, 'ready');
    assert.deepEqual(answer.providers[0].keys.map(key => key.id), [id]);
    assert.equal(answer.relay.state, 'not-set-up');
    assert.equal(answer.relay.permissions, false);
    assert.equal(credentials.map.get('xr-build/agents/cloudflare-refresh-token'), REFRESH);
  }
  assert.deepEqual(deletes(context), []);
});

test('extra relay authorization leaves the account, key and calls active; Cancel is not Sign out', async t => {
  const context = await signedInContext(t), { call, credentials, service } = context;
  const target = 'xr-build/agents/cloudflare-refresh-token';
  const stored = await call('key/save', { id: 'openai', key: GOOD_KEY, name: 'SAVED_KEY' });
  const key = stored.providers[0].keys[0].id;
  const flow = await signIn(context, 'code-1', 'relay/authorize');
  const pending = await call('state', null, 'GET');
  assert.equal(pending.storage.account, stored.storage.account);
  assert.deepEqual(pending.providers, stored.providers);
  assert.equal(pending.relay.authorizing, true);
  await service.agents.chat({ storage:'cloudflare', provider:'openai', key, model:'gpt-4o-mini', usageApp:'test', maxTokens:32,
    messages:[{role:'user',content:'Hello'}] }, { signal: new AbortController().signal });
  assert.equal(context.gatewayCalls.at(-1).headers['cf-aig-authorization'], 'Bearer access-token-1');
  const cancelled = await call('relay/cancel-authorize', {});
  assert.equal(cancelled.storage.state, 'ready');
  assert.equal(cancelled.relay.authorizing, undefined);
  assert.equal(cancelled.relay.permissions, false);
  assert.equal(credentials.map.get(target), REFRESH);
  await assert.rejects(fetch(flow.redirect));
  const another = await signIn(context, 'code-1', 'relay/authorize');
  const out = await call('storage/sign-out', {});
  assert.equal(out.storage.state, 'signed-out');
  assert.equal(out.relay.authorizing, undefined);
  assert.equal(credentials.map.has(target), false);
  await assert.rejects(fetch(another.redirect));
  assert.deepEqual(deletes(context), []);
});

test('partial grants, a failed account check and failed persistence cannot replace the existing OAuth token', async t => {
  const context = await signedInContext(t), { call, credentials, cloudflare, workspace } = context;
  const target = 'xr-build/agents/cloudflare-refresh-token';
  await call('key/save', { id: 'openai', key: GOOD_KEY, name: 'SAVED_KEY' });
  const file = path.join(workspace, 'config', 'plugins', 'agents', 'state.json');
  for (const failure of ['scope', 'provision', 'persist', 'credential']) {
    const flow = await signIn(context, 'code-1', 'relay/authorize');
    cloudflare.seen.challenge = flow.url.searchParams.get('code_challenge');
    if (failure === 'scope') cloudflare.seen.grantedScope = cloudflare.seen.scope.replace('account-api-tokens.write', '');
    if (failure === 'provision') cloudflare.seen.failCandidate = true;
    if (failure === 'persist') { await fs.rename(file, `${file}.test`); await fs.mkdir(file); }
    const set = credentials.set;
    if (failure === 'credential') credentials.set = async (name, value) => {
      await set(name,value); if (value === 'test-relay-refresh') throw Error('Credential service interrupted');
    };
    try {
      const answer = await flow.finish();
      assert.equal(answer.storage.state, 'ready', failure);
      assert.equal(answer.providers[0].ready, true, failure);
      assert.equal(answer.relay.permissions, false, failure);
      assert.equal(credentials.map.get(target), REFRESH, failure);
    } finally {
      delete cloudflare.seen.grantedScope;
      cloudflare.seen.failCandidate = false;
      credentials.set = set;
      if (failure === 'persist') { await fs.rmdir(file); await fs.rename(`${file}.test`, file); }
    }
  }
  const success = await signIn(context, 'code-1', 'relay/authorize');
  cloudflare.seen.challenge = success.url.searchParams.get('code_challenge');
  assert.equal((await success.finish()).relay.permissions, true);
  assert.equal(credentials.map.get(target), 'test-relay-refresh');
});

test('closing an authorization tab lets it time out; restarting abandons the pending grant', async t => {
  const context = await signedInContext(t, 400), { call, credentials, service, workspace, fetchImpl, endpoints } = context;
  const target = 'xr-build/agents/cloudflare-refresh-token';
  await call('key/save', { id: 'openai', key: GOOD_KEY, name: 'SAVED_KEY' });
  const left = await signIn(context, 'code-1', 'relay/authorize');
  await new Promise(resolve => setTimeout(resolve, 450));
  assert.equal((await call('state', null, 'GET')).relay.authorizing, undefined);
  await assert.rejects(fetch(left.redirect));
  const pending = await signIn(context, 'code-1', 'relay/authorize');
  await service.close();
  await assert.rejects(fetch(pending.redirect));
  const next = await createAgents({ workspace, credentials, fetch: fetchImpl, endpoints });
  t.after(() => next.close());
  const answer = await next.request('state/cloudflare', 'GET');
  assert.equal(answer.storage.state, 'ready');
  assert.equal(answer.providers[0].ready, true);
  assert.equal(answer.relay.permissions, false);
  assert.equal(answer.relay.authorizing, undefined);
  assert.equal(credentials.map.get(target), REFRESH);
});

test('a transient Credential Manager read after restart is unavailable, not signed out, and recovers', async t => {
  const context = await signedInContext(t), { credentials, service, workspace, fetchImpl, endpoints, cloudflare } = context;
  await context.call('key/save', { id:'openai', key:GOOD_KEY });
  cloudflare.seen.rotate = true;
  await service.close();
  const get = credentials.get;
  const diagnostics = t.mock.method(console, 'warn', () => {});
  let first = true;
  credentials.get = async name => {
    if (first && name.endsWith('cloudflare-refresh-token')) { first = false; throw Error('Credential Manager temporarily unavailable: ' + REFRESH); }
    return get(name);
  };
  const next = await createAgents({ workspace, credentials, fetch: fetchImpl, endpoints });
  t.after(() => next.close());
  const unavailable = await next.request('state/cloudflare', 'GET');
  assert.equal(unavailable.storage.state, 'unavailable');
  assert.equal(unavailable.storage.retryable, true);
  assert.deepEqual(diagnostics.mock.calls.map(call => call.arguments), [['[AI] Cloudflare storage unavailable: saved sign-in read failed.']]);
  assert.equal(unavailable.providers[0].keys.length, 1);
  const ready = await next.request('state/cloudflare', 'GET');
  assert.equal(ready.storage.state, 'ready');
  assert.equal(ready.providers[0].ready, true);
  assert.notEqual(cloudflare.seen.currentRefresh, undefined);
});

test('an overlapping replacement uses the newer credential when its predecessor rotated the old one', async t => {
  let clock = Date.now();
  const context = await setup(t, {}, 5000, () => clock), { workspace, credentials, fetchImpl, endpoints, cloudflare } = context;
  const login = await signIn(context);
  cloudflare.seen.challenge = login.url.searchParams.get('code_challenge');
  await login.finish();
  await context.call('key/save', { id:'openai', key:GOOD_KEY });
  cloudflare.seen.rotate = true;
  const replacement = await createAgents({ workspace, credentials, fetch: fetchImpl, endpoints });
  t.after(() => replacement.close());
  await replacement.request('state/this-pc', 'GET'); // Read the original credential, but don't use it yet.
  clock += 3600_000;
  assert.equal((await context.call('state', null, 'GET')).providers[0].ready, true);
  const current = cloudflare.seen.currentRefresh;
  await context.service.close();
  assert.equal((await replacement.request('state/cloudflare', 'GET')).providers[0].ready, true);
  assert.notEqual(cloudflare.seen.currentRefresh, current);
  assert.equal(credentials.map.get('xr-build/agents/cloudflare-refresh-token'), cloudflare.seen.currentRefresh);
  const grants = cloudflare.seen.grants.filter(g => g.grant_type === 'refresh_token');
  assert.equal(grants.length, 3, 'one rotation, one invalidated value, one retry with the newer credential');
});

test('a replacement recovers even if the retiring process persists its rotation after the rejection', async t => {
  let clock = Date.now();
  const context = await setup(t, {}, 5000, () => clock), { workspace, credentials, fetchImpl, endpoints, cloudflare } = context;
  const login = await signIn(context);
  cloudflare.seen.challenge = login.url.searchParams.get('code_challenge');
  await login.finish();
  await context.call('key/save', { id:'openai', key:GOOD_KEY });
  const diagnostics = t.mock.method(console, 'warn', () => {});
  const replacement = await createAgents({ workspace, credentials, fetch: fetchImpl, endpoints, now: () => clock });
  t.after(() => replacement.close());
  await replacement.request('state/this-pc', 'GET');
  cloudflare.seen.rotate = true;
  clock += 3600_000;
  const set = credentials.set;
  const { promise: written, resolve: writing } = Promise.withResolvers();
  const { promise: gate, resolve: release } = Promise.withResolvers();
  t.after(release);
  credentials.set = async (target, value) => { writing(); await gate; return set(target, value); };
  const oldRead = context.call('state', null, 'GET');
  await written;
  try {
    assert.equal((await replacement.request('state/cloudflare', 'GET')).storage.state, 'signed-out');
    const grants = cloudflare.seen.grants.length;
    await replacement.request('state/cloudflare', 'GET');
    assert.equal(cloudflare.seen.grants.length, grants, 'never submits the same rejected credential again');
  } finally { release(); }
  await oldRead;
  await context.service.close();
  clock += 1_001;
  assert.equal((await replacement.request('state/cloudflare', 'GET')).providers[0].ready, true);
  assert.equal((await replacement.request('storage/sign-out', 'POST', { storage:'cloudflare' })).storage.state, 'signed-out');
  assert.deepEqual(diagnostics.mock.calls.map(call => call.arguments), [
    ['[AI] Cloudflare storage signed out: refresh rejected.'],
    ['[AI] Cloudflare key check inconclusive: resource=authorization http=- code=- status=-.'],
    ['[AI] Cloudflare storage signed out: person signed out.'],
  ]);
});

test('new panel shutdown and same-panel Agents retirement both drain a rotating refresh', async t => {
  const { PanelExtensions } = await import('../../../../packages/control-panel/src/panel-extensions.ts');
  const { resolvePluginCatalog } = await import('../../../../packages/control-panel/src/extension-catalog.ts');
  const core = path.resolve(import.meta.dirname, '../../../..');
  const context = await signedInContext(t), { workspace, credentials, fetchImpl, endpoints, cloudflare } = context;
  await context.call('key/save', { id:'openai', key:GOOD_KEY });
  await context.service.close();
  cloudflare.seen.rotate = true;
  const diagnostics = t.mock.method(console, 'warn', () => {});
  const testing = Symbol.for('app.agents.testing');
  globalThis[testing] = { credentials, service: { fetch: fetchImpl, endpoints } };
  t.after(() => { delete globalThis[testing]; });
  const catalog = await resolvePluginCatalog(workspace, core);
  const withoutAgents = { ...catalog, selected: catalog.selected.filter(owner => owner.key !== 'bundled:agents') };
  const makeHost = () => { const host = new PanelExtensions(core, workspace); t.after(() => host.close()); return host; };
  let host = makeHost();
  const server = await serve(async (_, req, res) => {
    try { await host.handle(req, res, { reconcile: false }); }
    catch (error) { json(res, error.status ?? 500, {}); }
  });
  t.after(() => server.close());
  const state = () => fetch(`${server.origin}/api/panel-extensions/bundled%3Aagents/state/cloudflare`).then(res => res.json());
  await host.refresh(catalog);
  const set = credentials.set;
  for (const samePanel of [false, true]) {
    // The host extension obtains a fresh access token on its first Cloudflare read. Pause after rotation but before
    // Credential Manager has saved the result, then exercise the actual extension host's retirement path.
    const { promise: waiting, resolve: writing } = Promise.withResolvers();
    const { promise: gate, resolve: release } = Promise.withResolvers();
    credentials.set = async (target, value) => { writing(); await gate; return set(target, value); };
    let retired = false;
    const old = host, previous = host.agents(), outstanding = state();
    await waiting;
    const stop = (samePanel ? host.refresh(withoutAgents) : host.close()).then(() => { retired = true; });
    try {
      await new Promise(resolve => setImmediate(resolve));
      assert.equal(retired, false, 'retirement waits for the rotating credential to be saved');
      assert.equal(host.has('bundled:agents'), false);
    } finally { release(); }
    await Promise.all([stop, outstanding]);
    credentials.set = set;
    assert.equal(credentials.map.get('xr-build/agents/cloudflare-refresh-token'), cloudflare.seen.currentRefresh);
    if (!samePanel) host = makeHost();
    assert.equal(host === old, samePanel);
    await host.refresh(catalog);
    assert.ok(host.agents());
    assert.notEqual(host.agents(), previous);
    // Verify the reloaded extension's real service route without consuming a refresh needed by the next iteration.
    assert.equal((await host.agents().availability('cloudflare')).available, true);
  }
  assert.equal((await state()).storage.state, 'ready');
  assert.deepEqual(diagnostics.mock.calls, [], 'clean replacement never reports a sign-out');
});

test('a gateway failure after the secret is made still records the secret, and a retry reuses it', async t => {
  const context = await signedInContext(t);
  const warnings = t.mock.method(console, 'warn', () => {});
  context.cloudflare.seen.failConfig = true;
  const failed = await context.call('key/save', { id: 'openai', key: GOOD_KEY, name: 'xr-build_tests' });
  assert.deepEqual(failed.result, { ok: false, status: 503, problem: 'The key works, but Cloudflare could not save it. Try again.' });
  assert.match(warnings.mock.calls[0].arguments[0], /gateway unavailable/);
  const saved = JSON.parse(await fs.readFile(path.join(context.workspace, 'config', 'plugins', 'agents', 'state.json'), 'utf8'));
  assert.equal(recordFor(saved.storage.cloudflare.secrets, 'openai').secretId, 'secret1');
  context.cloudflare.seen.failConfig = false;
  const repaired = await context.call('key/save', { id: 'openai', key: GOOD_KEY, name: 'xr-build_tests' });
  assert.equal(repaired.providers[0].keys[0].name, 'xr-build_tests');
  const created = context.cloudflare.requests.filter(request => request.path.endsWith('/secrets') && request.method === 'POST');
  assert.equal(created.length, 1, 'the second attempt updates the recorded secret instead of making another');
  assert.ok(context.cloudflare.requests.some(request => request.method === 'PATCH' && request.path.endsWith('/secrets/secret1')));
});

const stateFileOf = context => path.join(context.workspace, 'config', 'plugins', 'agents', 'state.json');
async function reopenCloud(t, context, update) {
  await context.service.close();
  const file = stateFileOf(context), state = JSON.parse(await fs.readFile(file, 'utf8'));
  update(state); await fs.writeFile(file, JSON.stringify(state));
  const service = await createAgents({ workspace: context.workspace, credentials: context.credentials, fetch: context.fetchImpl, endpoints: context.endpoints });
  t.after(() => service.close());
  return (action, body, method = 'POST') => service.request(method === 'GET' ? 'state/cloudflare' : action, method, { storage: 'cloudflare', ...body });
}
const recordFor = (records, provider) => Object.entries(records).find(([name]) => name.startsWith(`${provider}:`))?.[1];
const recorded = async context => JSON.parse(await fs.readFile(stateFileOf(context), 'utf8')).storage.cloudflare.secrets ?? {};
const deletes = context => context.cloudflare.requests.filter(request => request.method === 'DELETE').map(request => request.path.replace('/client/v4/accounts/acc1/', ''));
for (const failCleanup of [false, true]) test(`retry repairs a misnamed half-save${failCleanup ? ' even if cleanup must wait' : ''}`, async t => {
  const context = await signedInContext(t), { cloudflare } = context;
  const warnings = t.mock.method(console, 'warn', () => {});
  await context.call('provider/add', { id: 'anthropic' });
  const unrelated = await context.call('key/save', { id: 'openai', key: GOOD_KEY, name: 'other_key' });
  const label = 'xr_build_test', alias = 'kdeeb6a978cb9', address = `anthropic:${alias}`;
  const legacy = { id: 'old-recorded-id', name: label }, external = { id: 'not-ours', name: 'other_secret' };
  cloudflare.seen.secrets.set(legacy.id, legacy); cloudflare.seen.secrets.set(external.id, external);
  const call = await reopenCloud(t, context, state => { state.storage.cloudflare.secrets[address] = { secretId: legacy.id, configId: null, name: label }; });
  const name = `${await gatewayIdOf(context)}_anthropic_${alias}`;
  // The retired id must survive a failed config create and cannot be deleted until a working pair is recorded.
  cloudflare.seen.failConfig = true;
  const save = () => call('key/save', { id: 'anthropic', key: OTHER_KEY, name: label });
  assert.equal((await save()).result.ok, false);
  assert.equal(cloudflare.seen.secrets.has(legacy.id), true);
  let record = (await recorded(context))[address];
  assert.deepEqual([record.name, record.secretName, record.secretId, record.configId, record.retiredSecretIds], [label, name, 'secret2', null, [legacy.id]]);
  assert.deepEqual(deletes(context), []);
  cloudflare.seen.failConfig = false;
  if (failCleanup) cloudflare.seen.failDelete = legacy.id;
  const saved = await save();
  assert.equal(saved.result.ok, true);
  assert.deepEqual(saved.providers.find(entry => entry.id === 'anthropic').keys.map(({ id, name }) => [id, name]), [[alias, label]]);
  const gateway = await gatewayIdOf(context);
  const writes = cloudflare.seen.order.filter(entry => !entry.startsWith('GET '));
  assert.deepEqual(writes.slice(-3), ['PATCH /accounts/acc1/secrets_store/stores/store1/secrets/secret2',
    `POST /accounts/acc1/ai-gateway/gateways/${gateway}/provider_configs`, `DELETE /accounts/acc1/secrets_store/stores/store1/secrets/${legacy.id}`]);
  const config = cloudflare.seen.configs.get('config2');
  assert.deepEqual([config.provider_slug, config.alias, config.secret_id, config.default_config], ['anthropic', alias, 'secret2', true]);
  assert.deepEqual([cloudflare.seen.secrets.get('secret2').name, cloudflare.seen.secrets.get('secret2').comment], [name, `XR Build: ${label}`]);
  assert.equal(cloudflare.seen.secrets.has(legacy.id), failCleanup);
  record = (await recorded(context))[address];
  assert.equal(record.configId, 'config2');
  assert.deepEqual(record.retiredSecretIds, failCleanup ? [legacy.id] : undefined);
  if (failCleanup) assert.match(warnings.mock.calls.at(-1).arguments[0], /still recorded/);
  const refresh = await call('state', null, 'GET');
  assert.equal(refresh.providers.find(entry => entry.id === 'anthropic').keys[0].name, label);
  assert.equal(refresh.providers.find(entry => entry.id === 'openai').keys[0].id, unrelated.providers[0].keys[0].id);
  cloudflare.seen.failDelete = false;
  await call('key/remove', { id: 'anthropic', keyId: alias });
  assert.deepEqual([...cloudflare.seen.secrets.keys()], ['secret1', external.id], 'only recorded Anthropic ids were removed');
  assert.deepEqual([...cloudflare.seen.configs.keys()], ['config1']);
  assert.equal((await recorded(context))[address], undefined);
});

test('removing a key or a provider while signed out is refused and the account keeps its record', async t => {
  // Intent: the captain's brief - keys stay in Secrets Store until the account confirms the delete.
  const context = await signedInContext(t);
  const keyId = (await context.call('key/save', { id: 'openai', key: GOOD_KEY })).providers[0].keys[0].id;
  await context.call('storage/sign-out', {});
  await assert.rejects(context.call('key/remove', { id: 'openai', keyId }), /Sign in to Cloudflare first/);
  await assert.rejects(context.call('provider/remove', { id: 'openai' }), /Sign in to Cloudflare first/);
  const shown = await context.call('state', undefined, 'GET');
  assert.equal(shown.providers[0].keys.length, 1);
  assert.equal((await recorded(context))[`openai:${keyId}`].secretId, 'secret1');
  assert.deepEqual(deletes(context), []);
});

test('a delete the account refuses keeps the record and the key, and a retry removes both', async t => {
  const context = await signedInContext(t);
  const keyId = (await context.call('key/save', { id: 'openai', key: GOOD_KEY })).providers[0].keys[0].id;
  context.cloudflare.seen.failDelete = true;
  await assert.rejects(context.call('key/remove', { id: 'openai', keyId }), /Cloudflare refused/);
  assert.equal((await context.call('state', undefined, 'GET')).providers[0].keys.length, 1);
  assert.ok((await recorded(context))[`openai:${keyId}`], 'the record is kept so the secret can still be found');
  context.cloudflare.seen.failDelete = false;
  const removed = await context.call('key/remove', { id: 'openai', keyId });
  assert.deepEqual(removed.providers[0].keys, []);
  assert.deepEqual(await recorded(context), {});
});

test('removing a provider that has no key does not touch Credential Manager', async t => {
  const context = await setup(t);
  await context.call('provider/add', { id: 'openai', storage: 'this-pc' });
  const calls = [];
  const remove = context.credentials.delete;
  context.credentials.delete = async target => { calls.push(target); return remove(target); };
  const removed = await context.call('provider/remove', { id: 'openai', storage: 'this-pc' });
  assert.deepEqual(removed.providers, []);
  assert.deepEqual(calls, []);
});

test('a half-saved record with no gateway config is not restored as a working key on switch-back', async t => {
  const context = await signedInContext(t);
  t.mock.method(console, 'warn', () => {});
  context.cloudflare.seen.failConfig = true;
  assert.equal((await context.call('key/save', { id: 'openai', key: GOOD_KEY })).result.ok, false);
  await context.call('storage/sign-out', {});
  await context.call('storage/select', { id: 'this-pc' });
  const back = await context.call('storage/select', { id: 'cloudflare' });
  assert.deepEqual(back.providers[0].keys, []);
});

test('Cloudflare internal name errors are dialog-level and raw details are redacted in logs only', async t => {
  const context = await signedInContext(t), { call, cloudflare } = context;
  const warnings = t.mock.method(console, 'warn', () => {});
  const max = 'xr-build_tests'.padEnd(100, '-');
  const added = await call('key/save', { id: 'openai', key: GOOD_KEY, name: max });
  assert.equal(added.providers[0].keys[0].name, max);
  const { name, comment } = cloudflare.seen.secrets.get('secret1');
  assert.equal(name, `${await gatewayIdOf(context)}_openai_${added.providers[0].keys[0].id}`);
  assert.equal(comment, `XR Build: ${max}`);
  const refused = await call('key/save', { id: 'openai', key: GOOD_KEY, name: 'xr-build tests' });
  assert.deepEqual(refused.result, { ok: false, status: 400, field: 'name', problem: 'Use letters A–Z, numbers, - and _.' });
  const known = await call('key/save', { id: 'openai', key: GOOD_KEY, name: max.toUpperCase() });
  assert.deepEqual(known.result, { ok: false, status: 409, field: 'name', problem: 'Another saved key has this name.' });
  cloudflare.seen.secrets.set('external', { name: 'already_used' });
  assert.equal((await call('key/save', { id: 'openai', key: GOOD_KEY, name: 'already_used' })).result.ok, true, 'a foreign secret matching the display name is irrelevant');
  assert.equal(cloudflare.seen.secrets.get('external').name, 'already_used');
  cloudflare.seen.failName = true;
  const invalid = await call('key/save', { id: 'openai', key: GOOD_KEY, name: 'safe' });
  assert.deepEqual(invalid.result, { ok: false, status: 503, problem: 'The key works, but Cloudflare could not save it. Try again.' });
  const detail = warnings.mock.calls.at(-1).arguments[0];
  assert.equal(detail.includes(GOOD_KEY), false);
  assert.match(detail, /invalid_secret_name.*\[key\]/);
  assert.equal(JSON.stringify(invalid).includes('invalid_secret_name'), false);
});

test('a legacy Cloudflare name with a space still loads, replaces and deletes without a rename', async t => {
  const context = await signedInContext(t), { cloudflare } = context;
  const added = await context.call('key/save', { id: 'openai', key: GOOD_KEY, name: 'old_name' });
  const keyId = added.providers[0].keys[0].id;
  cloudflare.seen.secrets.get('secret1').name = 'old name'; // Existing config, not a create subject to today's rule.
  const call = await reopenCloud(t, context, state => { state.storage.cloudflare.secrets[`openai:${keyId}`].name = 'old name'; });
  const shown = await call('state', null, 'GET');
  assert.equal(shown.providers[0].keys[0].name, 'old name');
  const replaced = await call('key/save', { id: 'openai', key: OTHER_KEY, keyId });
  assert.equal(replaced.result.ok, true);
  assert.equal(replaced.providers[0].keys[0].name, 'old name');
  assert.equal(cloudflare.seen.secrets.get('secret1').name, 'old name');
  const patch = cloudflare.requests.find(request => request.method === 'PATCH' && request.path.endsWith('/secrets/secret1'));
  assert.ok(patch && !Object.hasOwn(patch.body, 'name'));
  const removed = await call('key/remove', { id: 'openai', keyId });
  assert.deepEqual(removed.providers[0].keys, []);
  assert.equal(cloudflare.seen.secrets.size, 0);
});

test('the standalone callback uses exact design-system icons and colors for all results', async t => {
  const context = await setup(t);
  const design = new URL('../../../../packages/control-panel/ui/design-system/', import.meta.url);
  const icons = await fs.readFile(new URL('enhancers/icons.js', design), 'utf8');
  const css = await fs.readFile(new URL('design-system.css', design), 'utf8');
  async function check(response, icon, tone, title, copy) {
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
    const html = await response.text();
    assert.equal(html.match(/<svg[\s\S]*?<\/svg>/)?.[0], icons.match(new RegExp(`'${icon}':'([^']+)'`))?.[1]);
    const token = css.match(new RegExp(`--ds-${tone}: var\\(--ds-(palette-[a-z]+-300)\\)`))?.[1];
    assert.ok(token, 'dark semantic color is defined');
    const color = css.match(new RegExp(`--ds-${token}: (#[a-f0-9]+)`))?.[1];
    const markStyles = html.match(tone === 'success' ? /\[data-ok\] svg \{([^}]+)\}/ : /\nsvg \{([^}]+)\}/)?.[1];
    assert.ok(color && markStyles?.includes(`color: ${color}`));
    assert.doesNotMatch(markStyles, /background/);
    assert.doesNotMatch(html, /<(link|script|img)\b|url\(|XR Build/i);
    assert.ok(html.includes(`<title>${title}</title>`));
    assert.ok(html.includes(`<h1>${title}</h1>`));
    assert.ok(html.includes(`<p>${copy}</p>`));
  }
  const rejected = await signIn(context, 'expired-code');
  context.cloudflare.seen.challenge = rejected.url.searchParams.get('code_challenge');
  const failure = await fetch(rejected.redirect);
  await check(failure, 'error-circle', 'error', 'Sign-in failed', 'You can close this tab and try again.');
  assert.equal((await context.call('state', undefined, 'GET')).storage.state, 'signed-out');

  const declined = await signIn(context);
  declined.redirect.searchParams.delete('code');
  declined.redirect.searchParams.set('error', 'access_denied');
  const cancelled = await fetch(declined.redirect);
  await check(cancelled, 'error-circle', 'error', 'Sign-in cancelled', 'You can close this tab and return.');
  assert.equal((await context.call('state', undefined, 'GET')).storage.state, 'signed-out');

  const accepted = await signIn(context);
  context.cloudflare.seen.challenge = accepted.url.searchParams.get('code_challenge');
  const success = await fetch(accepted.redirect);
  await check(success, 'check-circle', 'success', 'Signed in', 'You can close this tab and return.');
  assert.equal((await context.call('state', undefined, 'GET')).storage.state, 'ready');
});

// Saved keys show the local display name and the remote creation date, even after refresh and replacement.
test('Cloudflare keeps the display name separate from the gateway secret name', async t => {
  const context = await setup(t);
  const { call, cloudflare } = context;
  const { url, finish } = await signIn(context);
  cloudflare.seen.challenge = url.searchParams.get('code_challenge');
  await finish();
  const saved = await call('key/save', { id: 'openai', key: GOOD_KEY, name: 'SHOWROOM_AI' });
  const required = `${await gatewayIdOf(context)}_openai_${saved.providers[0].keys[0].id}`;
  assert.equal([...cloudflare.seen.secrets.values()][0].name, required);
  assert.equal(saved.providers[0].keys[0].name, 'SHOWROOM_AI');
  assert.equal(saved.providers[0].keys[0].createdAt, '2025-12-03T10:52:00Z');
  const record = [...cloudflare.seen.secrets.values()][0];
  record.name = 'SHOWROOM_RELEASE';
  const refreshed = await call('state', undefined, 'GET');
  assert.equal(refreshed.providers[0].keys[0].name, 'SHOWROOM_AI');
  await call('key/save', { id: 'openai', key: OTHER_KEY, keyId: saved.providers[0].keys[0].id });
  assert.equal(cloudflare.seen.secrets.size, 1);
  assert.equal([...cloudflare.seen.secrets.values()][0].name, 'SHOWROOM_RELEASE');
  assert.deepEqual((await context.service.agents.availability('cloudflare')).providers[0].keys, [{ id: saved.providers[0].keys[0].id, name: 'SHOWROOM_AI', models: ['gpt-4o', 'gpt-4o-mini'], defaultModel: 'gpt-4o-mini' }]);
  assert.doesNotMatch(JSON.stringify(refreshed), new RegExp(GOOD_KEY));
});

test('two keys for one provider get two secrets and two provider configs, each test reaching its own key by alias', async t => {
  const context = await signedInContext(t);
  await context.call('key/save', { id: 'openai', key: GOOD_KEY, name: 'SHOWROOM_AI' });
  const both = await context.call('key/save', { id: 'openai', key: OTHER_KEY, name: 'LOBBY_AI' });
  const [showroom, lobby] = both.providers[0].keys;
  assert.deepEqual([showroom.name, lobby.name], ['SHOWROOM_AI', 'LOBBY_AI']);
  const { secrets, configs } = context.cloudflare.seen;
  const gateway = await gatewayIdOf(context);
  assert.deepEqual([...secrets.values()].map(({ name, comment }) => [name, comment]), [[`${gateway}_openai_${showroom.id}`, 'XR Build: SHOWROOM_AI'], [`${gateway}_openai_${lobby.id}`, 'XR Build: LOBBY_AI']]);
  assert.deepEqual([...configs.values()].map(({ provider_slug, alias, secret_id, default_config }) => ({ provider_slug, alias, secret_id, default_config })), [
    { provider_slug: 'openai', alias: showroom.id, secret_id: 'secret1', default_config: true },
    { provider_slug: 'openai', alias: lobby.id, secret_id: 'secret2', default_config: false },
  ], 'only the first key is the provider\'s default configuration');

  const tested = await context.call('key/test', { id: 'openai', keyId: lobby.id });
  assert.equal(tested.result.ok, true);
  assert.equal(context.gatewayCalls.at(-1).headers['cf-aig-byok-alias'], lobby.id);
});

test('deleting one of two keys deletes only its secret and provider config', async t => {
  const context = await signedInContext(t);
  await context.call('key/save', { id: 'openai', key: GOOD_KEY, name: 'SHOWROOM_AI' });
  const both = await context.call('key/save', { id: 'openai', key: OTHER_KEY, name: 'LOBBY_AI' });
  const [showroom, lobby] = both.providers[0].keys;
  const left = await context.call('key/remove', { id: 'openai', keyId: showroom.id });
  assert.deepEqual(left.providers[0].keys.map(key => key.id), [lobby.id]);
  assert.deepEqual(deletes(context).sort(), [`ai-gateway/gateways/${await gatewayIdOf(context)}/provider_configs/config1`, 'secrets_store/stores/store1/secrets/secret1'].sort());
  assert.deepEqual(Object.keys(await recorded(context)), [`openai:${lobby.id}`]);
  assert.equal(left.providers[0].ready, true);
});

// Intent: "the key saved today becomes each provider's default key, with no change in the Cloudflare account".
test('a key saved in Cloudflare by the single-key version reads as the default key without any write to the account', async t => {
  const context = await signedInContext(t);
  await context.call('key/save', { id: 'openai', key: GOOD_KEY, name: 'SHOWROOM_AI' });
  await context.service.close();
  // Rewrites the state file into the single-key version's shape: one `key` per provider and one record per provider.
  const file = stateFileOf(context), state = JSON.parse(await fs.readFile(file, 'utf8'));
  const [[, record]] = Object.entries(state.storage.cloudflare.secrets);
  const provider = state.stores.cloudflare.providers[0], [{ testedAt, name }] = provider.keys;
  state.version = 1; state.storage.selected = 'cloudflare';
  state.storage.cloudflare.secrets = { openai: record };
  state.providers = [{ ...provider, keys: undefined, key: { state: 'saved', testedAt, name } }];
  delete state.stores;
  await fs.writeFile(file, JSON.stringify(state));
  for (const config of context.cloudflare.seen.configs.values()) config.alias = 'default';
  const accountWrites = () => context.cloudflare.requests.filter(request => request.method !== 'GET' && request.path.startsWith('/client/v4/')).length;
  const writesBefore = accountWrites();

  const reopened = await createAgents({ workspace: context.workspace, credentials: context.credentials, fetch: context.fetchImpl, endpoints: context.endpoints });
  t.after(() => reopened.close());
  const shown = await reopened.request('state/cloudflare', 'GET');
  assert.deepEqual(shown.providers[0].keys.map(({ id, name }) => [id, name]), [['default', 'SHOWROOM_AI']]);
  assert.equal(shown.providers[0].ready, true);
  await reopened.request('key/test', 'POST', { id: 'openai', storage: 'cloudflare' });
  assert.equal(context.gatewayCalls.at(-1).headers['cf-aig-byok-alias'], 'default', 'calls name the alias the single-key version registered');
  assert.equal(accountWrites(), writesBefore, 'nothing in the account was written');
});

test('a chat that names a key sends that key\'s alias to the gateway, and one naming a deleted key is refused before any request', async t => {
  const context = await signedInContext(t);
  await context.call('key/save', { id: 'openai', key: GOOD_KEY, name: 'SHOWROOM_AI' });
  const [showroom, lobby] = (await context.call('key/save', { id: 'openai', key: OTHER_KEY, name: 'LOBBY_AI' })).providers[0].keys;
  const chat = key => context.service.agents.chat({ storage: 'cloudflare', provider: 'openai', key, model: 'gpt-4o-mini', usageApp: 'showroom', maxTokens: 32, messages: [{ role: 'user', content: 'Name this display' }] }, { signal: new AbortController().signal });
  assert.equal((await chat(lobby.id)).text, 'Hello');
  assert.equal(context.gatewayCalls.at(-1).headers['cf-aig-byok-alias'], lobby.id);
  await chat(undefined);
  assert.equal(context.gatewayCalls.at(-1).headers['cf-aig-byok-alias'], showroom.id, 'a call that names no key uses the provider\'s default key');

  await context.call('key/remove', { id: 'openai', keyId: lobby.id });
  const sent = context.gatewayCalls.length;
  await assert.rejects(chat(lobby.id), error => error.status === 409 && error.message === 'The chosen OpenAI key is no longer saved.');
  assert.equal(context.gatewayCalls.length, sent, 'nothing reached the gateway, so no other key was spent');
});
