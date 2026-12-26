// Intent: the captain's brief - Sign in to Cloudflare uses OAuth with PKCE, the refresh token lives only in Credential
// Manager, a key goes to Secrets Store as a gateway provider key only once the provider accepts it, and calls go through
// the gateway. Everything runs against a local stand-in; no Cloudflare resource is touched.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createAgents } from '../src/service.mjs';
import { anthropicServer, fakeCredentials, GOOD_KEY, json, openAiServer, OTHER_KEY, serve, tempFolder } from './standin.mjs';

const BAD_KEY = 'sk-test-WRONG-0123456789abcdef';
const REFRESH = 'refresh-token-DISTINCT-9d41';

/** Records the authorize URL's challenge so the token step can verify the verifier against it. */
async function cloudflareServer(gatewayHits) {
  const seen = { challenge: null, scope: '', grants: [], order: [], failConfig: false, failSecretsFor: '', failDelete: false, failLookup: false, secrets: new Map(), configs: new Map() };
  let nextSecret = 0, nextConfig = 0;
  const secretsPath = '/accounts/acc1/secrets_store/stores/store1/secrets';
  const found = (res, result) => json(res, 200, { success: true, result });
  const missing = (res, message) => json(res, 404, { success: false, errors: [{ message }] });
  const unavailable = (res, message) => json(res, 503, { success: false, errors: [{ message }] });
  const server = await serve((request, _req, res) => {
    const url = new URL(request.path, 'http://x'), form = request.headers['content-type']?.includes('x-www-form') ? new URLSearchParams(request.raw) : null;
    if (url.pathname === '/.well-known/openid-configuration') return json(res, 200, { authorization_endpoint: `${server.origin}/oauth2/auth`, token_endpoint: `${server.origin}/oauth2/token` });
    if (url.pathname === '/oauth2/auth') { seen.scope = url.searchParams.get('scope') ?? ''; return json(res, 204, {}); }
    if (url.pathname === '/oauth2/token') {
      seen.grants.push(Object.fromEntries(form));
      if (form.get('grant_type') === 'authorization_code') {
        const challenge = crypto.createHash('sha256').update(form.get('code_verifier')).digest('base64url');
        if (challenge !== seen.challenge || form.get('code') !== 'code-1') return json(res, 400, { error: 'invalid_grant' });
        return json(res, 200, { access_token: 'access-token-1', ...(seen.scope.split(' ').includes('offline_access') ? { refresh_token: REFRESH } : {}), expires_in: 3600 });
      }
      return json(res, 200, { access_token: 'access-token-2', expires_in: 3600 });
    }
    if (url.pathname.startsWith('/client/v4/')) {
      const api = url.pathname.slice('/client/v4'.length);
      if (!/^Bearer access-token-[12]$/.test(request.headers.authorization ?? '')) return json(res, 401, { success: false, errors: [{ message: 'Authentication error' }] });
      seen.order.push(`${request.method} ${api}`);
      if (api === '/accounts') return json(res, 200, { success: true, result: [{ id: 'acc1', name: 'Studio account' }] });
      if (api === '/accounts/acc1/secrets_store/stores' && request.method === 'GET') return json(res, 200, { success: true, result: [] });
      if (api === '/accounts/acc1/secrets_store/stores') return json(res, 200, { success: true, result: { id: 'store1', name: 'default_secrets_store' } });
      if (api === '/accounts/acc1/ai-gateway/gateways') { seen.gatewayStore = request.body.store_id; return json(res, 200, { success: true, result: { id: request.body.id } }); }
      if (request.method === 'DELETE' && seen.failDelete) return json(res, 500, { success: false, errors: [{ message: 'delete unavailable' }] });
      if (api === secretsPath && request.method === 'POST') {
        const [{ name, scopes }] = request.body;
        if (seen.failSecretsFor && name.includes(`_${seen.failSecretsFor}_`)) return unavailable(res, 'secrets store unavailable');
        if ([...seen.secrets.values()].some(secret => secret.name === name)) return json(res, 409, { success: false, errors: [{ message: 'A secret with this name already exists' }] });
        const secret = { id: `secret${++nextSecret}`, name, scopes, status: 'active', created: '2025-12-03T10:52:00Z' };
        seen.secrets.set(secret.id, secret);
        return found(res, [secret]);
      }
      if (api.startsWith(`${secretsPath}/`)) {
        if (seen.failLookup && request.method === 'GET') return unavailable(res, 'secrets store unavailable');
        const secret = seen.secrets.get(api.slice(secretsPath.length + 1));
        if (!secret) return missing(res, 'Secret not found');
        if (request.method === 'DELETE') seen.secrets.delete(secret.id);
        return found(res, secret);
      }
      // Cloudflare requires a store and an explicit default_config when creating a provider key.
      if (api.endsWith('/provider_configs') && request.method === 'POST') {
        if (seen.gatewayStore !== 'store1') return json(res, 400, { success: false, errors: [{ code: 7001, message: 'Gateway does not have a Secrets Store configured.' }] });
        if (typeof request.body.default_config !== 'boolean') return json(res, 400, { success: false, errors: [{ code: 7001, message: 'Required', path: ['body', 'default_config'] }] });
        if (seen.failConfig) return unavailable(res, 'gateway unavailable');
        const { provider_slug, alias, secret_id, default_config } = request.body;
        if (!seen.secrets.has(secret_id)) return missing(res, 'Secret not found');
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

async function setup(t, endpointOverrides = {}) {
  const workspace = await tempFolder(t, 'agents-cf');
  const provider = await openAiServer(), anthropic = await anthropicServer(), credentials = fakeCredentials();
  const gatewayCalls = [];
  const cloudflare = await cloudflareServer((request, res, { configs, secrets }) => {
    gatewayCalls.push(request);
    if (!/^Bearer access-token-[12]$/.test(request.headers['cf-aig-authorization'] ?? '') || request.headers.authorization) return json(res, 401, { error: 'bad gateway auth' });
    const provider = new URL(request.path, 'http://x').pathname.split('/')[4];
    const config = [...configs.values()].find(record => record.provider_slug === provider && record.default_config);
    if (!config || !secrets.has(config.secret_id)) return json(res, 404, { errors: [{ message: 'Provider API key not found' }] });
    return json(res, 200, { object: 'list', data: [{ id: 'gpt-4o-mini' }] });
  });
  // The typed key is tested against the provider directly, so the provider's real address is steered to its stand-in.
  const fetchImpl = (url, init) => String(url).startsWith('https://api.openai.com') ? fetch(`${provider.origin}${new URL(url).pathname}`, init)
    : String(url).startsWith('https://api.anthropic.com') ? fetch(`${anthropic.origin}${new URL(url).pathname}`, init) : fetch(url, init);
  const endpoints = { issuer: cloudflare.origin, apiBase: `${cloudflare.origin}/client/v4`, gatewayBase: `${cloudflare.origin}/v1`, callbackPort: '0', clientId: 'client-xrb', ...endpointOverrides };
  const service = await createAgents({ workspace, credentials, fetch: fetchImpl, timeoutMs: 5000, endpoints });
  t.after(async () => { await service.close(); await provider.close(); await anthropic.close(); await cloudflare.close(); await fs.rm(workspace, { recursive: true, force: true }); });
  const call = (action, body, method = 'POST') => service.request(action, method, body);
  await call('storage/select', { id: 'cloudflare' });
  await call('provider/add', { id: 'openai' });
  return { service, call, cloudflare, provider, credentials, gatewayCalls, workspace, fetchImpl, endpoints };
}

// The sign-in is over before the key move that follows it, so a finished sign-in also waits for the move to end.
async function signIn({ call }, code = 'code-1') {
  const started = await call('storage/sign-in', {});
  assert.equal(started.storage.state, 'signing-in');
  const url = new URL(started.storage.signInUrl);
  await fetch(url);
  const redirect = new URL(url.searchParams.get('redirect_uri'));
  redirect.searchParams.set('code', code); redirect.searchParams.set('state', url.searchParams.get('state'));
  return { url, redirect, finish: async () => { await fetch(redirect); for (let i = 0; i < 100; i++) { const now = await call('state', undefined, 'GET'); if (now.storage.state !== 'signing-in' && !now.storage.moving && !/move to Cloudflare once you sign in/.test(now.storage.notice ?? '')) return now; await new Promise(r => setTimeout(r, 20)); } throw new Error('sign-in never finished'); } };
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

  await context.call('key/save', { id: 'openai', key: GOOD_KEY });
  const secrets = context.cloudflare.requests.filter(request => request.path.endsWith('/secrets') && request.method === 'POST');
  assert.equal(secrets.length, 1);
  assert.match(secrets[0].body[0].name, /^agents-[0-9a-f]{6}_openai_default$/);
  assert.deepEqual(secrets[0].body[0].scopes, ['ai_gateway']);
  assert.equal(secrets[0].body[0].comment, 'XR Build');
  const config = context.cloudflare.requests.find(request => request.path.endsWith('/provider_configs'));
  assert.deepEqual(config.body, { provider_slug: 'openai', alias: 'default', secret_id: 'secret1', default_config: true });
});

test('with Cloudflare the saved key is never read back: calls and tests go through the gateway with the gateway token only', async t => {
  const context = await setup(t);
  const { url, finish } = await signIn(context);
  context.cloudflare.seen.challenge = url.searchParams.get('code_challenge');
  await finish();
  await context.call('key/save', { id: 'openai', key: GOOD_KEY });
  const tested = await context.call('key/test', { id: 'openai' });
  assert.equal(tested.result.ok, true);
  const request = context.gatewayCalls.at(-1);
  assert.match(request.path, /^\/v1\/acc1\/agents-[0-9a-f]{6}\/openai\/models$/);
  assert.equal(request.headers['cf-aig-authorization'], 'Bearer access-token-1');
  assert.equal(request.headers.authorization, undefined);
  assert.equal(context.credentials.map.has('xr-build/agents/key/openai'), false);
});

test('Add key stays off until Cloudflare is signed in', async t => {
  const context = await setup(t);
  await assert.rejects(context.call('key/save', { id: 'openai', key: GOOD_KEY }), /Sign in to Cloudflare first/);
  assert.equal((await context.call('state', undefined, 'GET')).storage.state, 'signed-out');
});

const signedInContext = async t => {
  const context = await setup(t);
  const { url, finish } = await signIn(context);
  context.cloudflare.seen.challenge = url.searchParams.get('code_challenge');
  await finish();
  return context;
};

// Intent: deleting a Cloudflare secret removes Saved and Ready on refresh, but keeps the provider and lets Add key work.
test('a secret deleted in Cloudflare disappears on refresh and saving again creates a fresh secret', async t => {
  const context = await signedInContext(t);
  await context.call('key/save', { id: 'openai', key: GOOD_KEY });
  await context.call('provider/update', { id: 'openai', defaultModel: 'gpt-4o' });
  const { secrets, configs, grants } = context.cloudflare.seen;
  secrets.delete('secret1');
  await context.service.close();
  const reopened = await createAgents({ workspace: context.workspace, credentials: context.credentials, fetch: context.fetchImpl, endpoints: context.endpoints });
  t.after(() => reopened.close());

  const refreshed = await reopened.request('state', 'GET');
  assert.deepEqual(refreshed.providers.map(({ id, key, ready, defaultModel }) => ({ id, key: key.state, ready, defaultModel })), [
    { id: 'openai', key: 'none', ready: false, defaultModel: 'gpt-4o' },
  ]);
  assert.equal(configs.size, 1, 'a settings refresh does not delete the surviving resource');
  assert.equal(grants.filter(grant => grant.grant_type === 'refresh_token').length, 1, 'the two metadata checks share one refresh after reopening');

  const saved = await reopened.request('key/save', 'POST', { id: 'openai', key: OTHER_KEY });
  assert.equal(saved.providers[0].ready, true);
  assert.deepEqual([...secrets.keys()], ['secret2']);
  assert.deepEqual([...configs.values()].map(({ secret_id }) => secret_id), ['secret2']);
});

// Intent: Replace checks Cloudflare again if the secret was deleted after the last Settings read.
test('replacing a key checks that the original secret still exists before updating it', async t => {
  const context = await signedInContext(t);
  await context.call('key/save', { id: 'openai', key: GOOD_KEY });
  assert.equal((await context.call('state', undefined, 'GET')).providers[0].ready, true);
  const { secrets, order } = context.cloudflare.seen;
  secrets.delete('secret1');

  const replaced = await context.call('key/save', { id: 'openai', key: OTHER_KEY });
  assert.equal(replaced.providers[0].ready, true);
  assert.deepEqual([...secrets.keys()], ['secret2']);
  assert.equal(order.some(request => /^PATCH .*\/secrets\/secret1$/.test(request)), false);
});

// Intent: when the config is deleted in Cloudflare, a failed app call clears readiness before the next Settings refresh.
test('a gateway failure finds a missing provider config and the next save reuses the surviving secret', async t => {
  const context = await signedInContext(t);
  await context.call('key/save', { id: 'openai', key: GOOD_KEY });
  const { secrets, configs } = context.cloudflare.seen;
  configs.delete('config1');

  await assert.rejects(context.service.agents.chat({ provider: 'openai', model: 'gpt-4o-mini', usageApp: 'showroom', maxTokens: 32, messages: [{ role: 'user', content: 'Name this display' }] },
    { signal: new AbortController().signal }), /Provider API key not found/);
  assert.deepEqual((await context.service.agents.availability()).providers, [], 'a failed gateway call updates availability without a Settings visit');
  assert.equal(context.gatewayCalls.length, 1, 'a failed call is not replayed');

  const saved = await context.call('key/save', { id: 'openai', key: OTHER_KEY });
  assert.equal(saved.providers[0].key.state, 'saved');
  assert.deepEqual([...secrets.keys()], ['secret1']);
  assert.deepEqual([...configs.keys()], ['config2']);
});

// Intent: an inconclusive cloud read is not proof of deletion, and deleting the key in Agents still removes it remotely.
test('an unavailable cloud lookup retains the saved key until Agents confirms its deletion', async t => {
  const context = await signedInContext(t);
  await context.call('key/save', { id: 'openai', key: GOOD_KEY });
  const account = context.cloudflare.seen;
  account.failLookup = true;
  const refreshed = await context.call('state', undefined, 'GET');
  assert.equal(refreshed.providers[0].key.state, 'saved');
  account.failLookup = false;

  const removed = await context.call('key/remove', { id: 'openai' });
  assert.deepEqual(removed.providers.map(({ id, key }) => [id, key.state]), [['openai', 'none']]);
  assert.deepEqual([...account.configs.keys(), ...account.secrets.keys()], []);
});

test('signing out only stops using the keys: they stay saved and work again after the next sign-in', async t => {
  const context = await signedInContext(t);
  await context.call('key/save', { id: 'openai', key: GOOD_KEY });
  const out = await context.call('storage/sign-out', {});
  assert.equal(out.storage.state, 'signed-out');
  assert.equal(context.credentials.map.has('xr-build/agents/cloudflare-refresh-token'), false);
  assert.equal(out.providers[0].key.state, 'saved');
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
  await signIn(context);
  const cancelled = await context.call('storage/sign-out', {});
  assert.equal(cancelled.storage.state, 'signed-out');
  assert.equal(cancelled.providers[0].key.state, 'saved');
});

test('keys saved on This PC move into Cloudflare at sign-in and are removed from this PC', async t => {
  const context = await setup(t);
  await context.call('storage/select', { id: 'this-pc' });
  await context.call('key/save', { id: 'openai', key: GOOD_KEY });
  assert.equal(context.credentials.map.get('xr-build/agents/key/openai'), GOOD_KEY);
  await context.call('storage/select', { id: 'cloudflare' });
  const { url, finish } = await signIn(context);
  context.cloudflare.seen.challenge = url.searchParams.get('code_challenge');
  const done = await finish();
  const secrets = context.cloudflare.requests.filter(request => request.path.endsWith('/secrets') && request.method === 'POST');
  assert.equal(secrets.length, 1);
  assert.equal(secrets[0].body[0].value, GOOD_KEY);
  assert.equal(context.credentials.map.has('xr-build/agents/key/openai'), false);
  assert.equal(done.storage.notice, 'Keys moved to Cloudflare and removed from this PC.');
  assert.equal(done.providers[0].key.state, 'saved');
  assert.equal(done.providers[0].ready, true);
});

test('a gateway failure after the secret is made still records the secret, and a retry reuses it', async t => {
  const context = await signedInContext(t);
  context.cloudflare.seen.failConfig = true;
  await assert.rejects(context.call('key/save', { id: 'openai', key: GOOD_KEY }), /gateway unavailable/);
  const saved = JSON.parse(await fs.readFile(path.join(context.workspace, 'config', 'plugins', 'agents', 'state.json'), 'utf8'));
  assert.equal(saved.storage.cloudflare.secrets.openai.secretId, 'secret1');
  context.cloudflare.seen.failConfig = false;
  await context.call('key/save', { id: 'openai', key: GOOD_KEY });
  const created = context.cloudflare.requests.filter(request => request.path.endsWith('/secrets') && request.method === 'POST');
  assert.equal(created.length, 1, 'the second attempt updates the recorded secret instead of making another');
  assert.ok(context.cloudflare.requests.some(request => request.method === 'PATCH' && request.path.endsWith('/secrets/secret1')));
});

const stateFileOf = context => path.join(context.workspace, 'config', 'plugins', 'agents', 'state.json');
const recorded = async context => JSON.parse(await fs.readFile(stateFileOf(context), 'utf8')).storage.cloudflare.secrets ?? {};
const gatewayIdOf = async context => JSON.parse(await fs.readFile(stateFileOf(context), 'utf8')).storage.cloudflare.gatewayId;
const deletes = context => context.cloudflare.requests.filter(request => request.method === 'DELETE').map(request => request.path.replace('/client/v4/accounts/acc1/', ''));
const secretPosts = (context, provider) => context.cloudflare.requests.filter(request => request.method === 'POST' && request.path.endsWith('/secrets') && request.body[0].name.includes(`_${provider}_`));
const signInAgain = async context => { const again = await signIn(context); context.cloudflare.seen.challenge = again.url.searchParams.get('code_challenge'); return again.finish(); };
const savedOnThisPc = async context => {
  await context.call('provider/add', { id: 'anthropic' });
  await context.call('storage/select', { id: 'this-pc' });
  await context.call('key/save', { id: 'openai', key: GOOD_KEY });
  await context.call('key/save', { id: 'anthropic', key: GOOD_KEY });
  await context.call('storage/select', { id: 'cloudflare' });
};

test('a move that stops partway keeps the unmoved key, and the retry does not send the moved one again', async t => {
  // Intent: the captain's brief - keys move from This PC to Cloudflare at sign-in; a failure must not lose or duplicate a key.
  const context = await setup(t);
  await savedOnThisPc(context);
  context.cloudflare.seen.failSecretsFor = 'anthropic';
  const { url, finish } = await signIn(context);
  context.cloudflare.seen.challenge = url.searchParams.get('code_challenge');
  const stopped = await finish();
  assert.match(stopped.storage.notice, /could not be moved/);
  assert.deepEqual(stopped.providers.map(entry => entry.key.state), ['saved', 'saved'], 'a key that did not move is never marked missing');
  assert.equal(context.credentials.map.has('xr-build/agents/key/openai'), false, 'the moved key left this PC');
  assert.equal(context.credentials.map.get('xr-build/agents/key/anthropic'), GOOD_KEY, 'the unmoved key is still on this PC');

  context.cloudflare.seen.failSecretsFor = '';
  await context.call('storage/sign-out', {});
  const done = await signInAgain(context);
  assert.equal(done.storage.notice, 'Keys moved to Cloudflare and removed from this PC.');
  assert.equal(secretPosts(context, 'openai').length, 1, 'the key Cloudflare already held is not sent again');
  assert.equal(secretPosts(context, 'anthropic').length, 2, 'the failed one was tried again');
  assert.equal(context.credentials.map.has('xr-build/agents/key/anthropic'), false);
  assert.deepEqual(done.providers.map(entry => entry.ready), [true, true]);
});

test('a failed read of a key on This PC counts as a failed move, not as a missing key', async t => {
  const context = await setup(t);
  await savedOnThisPc(context);
  const read = context.credentials.get; let broken = true;
  context.credentials.get = async target => { if (broken && target === 'xr-build/agents/key/openai') throw new Error('Credential Manager is busy'); return read(target); };
  const { url, finish } = await signIn(context);
  context.cloudflare.seen.challenge = url.searchParams.get('code_challenge');
  const stopped = await finish();
  assert.match(stopped.storage.notice, /could not be moved/);
  assert.equal(stopped.providers[0].key.state, 'saved');
  assert.equal(context.credentials.map.get('xr-build/agents/key/openai'), GOOD_KEY);
  assert.equal(secretPosts(context, 'openai').length, 0);
  broken = false;
  await context.call('storage/sign-out', {});
  const done = await signInAgain(context);
  assert.equal(done.providers[0].key.state, 'saved');
  assert.equal(secretPosts(context, 'openai').length, 1);
  assert.equal(context.credentials.map.has('xr-build/agents/key/openai'), false);
});

test('removing a key or a provider while signed out is refused and the account keeps its record', async t => {
  // Intent: the captain's brief - keys stay in Secrets Store until the account confirms the delete.
  const context = await signedInContext(t);
  await context.call('key/save', { id: 'openai', key: GOOD_KEY });
  await context.call('storage/sign-out', {});
  await assert.rejects(context.call('key/remove', { id: 'openai' }), /Sign in to Cloudflare first/);
  await assert.rejects(context.call('provider/remove', { id: 'openai' }), /Sign in to Cloudflare first/);
  const shown = await context.call('state', undefined, 'GET');
  assert.equal(shown.providers[0].key.state, 'saved');
  assert.equal((await recorded(context)).openai.secretId, 'secret1');
  assert.deepEqual(deletes(context), []);
});

test('a delete the account refuses keeps the record and the key, and a retry removes both', async t => {
  const context = await signedInContext(t);
  await context.call('key/save', { id: 'openai', key: GOOD_KEY });
  context.cloudflare.seen.failDelete = true;
  await assert.rejects(context.call('key/remove', { id: 'openai' }), /Cloudflare refused/);
  assert.equal((await context.call('state', undefined, 'GET')).providers[0].key.state, 'saved');
  assert.ok((await recorded(context)).openai, 'the record is kept so the secret can still be found');
  context.cloudflare.seen.failDelete = false;
  const removed = await context.call('key/remove', { id: 'openai' });
  assert.equal(removed.providers[0].key.state, 'none');
  assert.deepEqual(await recorded(context), {});
});

test('leaving a signed-in Cloudflare deletes the secret and the gateway config, and the key reads as none', async t => {
  // Intent: the captain's brief - a key kept in Cloudflare cannot be read back, so leaving removes it from the account.
  const context = await signedInContext(t);
  await context.call('key/save', { id: 'openai', key: GOOD_KEY });
  const before = await context.call('state', undefined, 'GET');
  assert.equal(before.storage.leaving.removesKeys, true);
  assert.match(before.storage.leaving.message, /removes your saved keys from your Cloudflare account/);
  const left = await context.call('storage/select', { id: 'this-pc' });
  assert.deepEqual(deletes(context).sort(), [`ai-gateway/gateways/${await gatewayIdOf(context)}/provider_configs/config1`, 'secrets_store/stores/store1/secrets/secret1'].sort());
  assert.equal(left.providers[0].key.state, 'none');
  assert.match(left.storage.notice, /were removed/);
  assert.deepEqual(await recorded(context), {});
});

test('leaving a signed-out Cloudflare removes nothing: the keys stay in the account and come back at the next sign-in', async t => {
  const context = await signedInContext(t);
  await context.call('key/save', { id: 'openai', key: GOOD_KEY });
  const out = await context.call('storage/sign-out', {});
  assert.equal(out.storage.leaving.removesKeys, false);
  assert.match(out.storage.leaving.message, /stay in your Cloudflare account/);
  const left = await context.call('storage/select', { id: 'this-pc' });
  assert.deepEqual(deletes(context), []);
  assert.equal(left.providers[0].key.state, 'none');
  assert.match(left.storage.notice, /stay in your Cloudflare account/);
  assert.ok((await recorded(context)).openai, 'the record of the secret in the account is kept');
  const back = await context.call('storage/select', { id: 'cloudflare' });
  assert.equal(back.providers[0].key.state, 'saved');
  const done = await signInAgain(context);
  assert.equal(done.providers[0].ready, true);
});

test('with no keys in Cloudflare, leaving says nothing is removed', async t => {
  const context = await signedInContext(t);
  const shown = await context.call('state', undefined, 'GET');
  assert.equal(shown.storage.leaving.removesKeys, false);
  assert.match(shown.storage.leaving.message, /nothing is removed/);
});

test('leaving Cloudflare mid-move reads each key from where it is, and coming back sends only what is still on This PC', async t => {
  // Intent: the captain's brief - keys are never lost or orphaned when the store changes during a move.
  const context = await setup(t);
  await savedOnThisPc(context);
  context.cloudflare.seen.failSecretsFor = 'anthropic';
  const { url, finish } = await signIn(context);
  context.cloudflare.seen.challenge = url.searchParams.get('code_challenge');
  await finish();
  context.cloudflare.seen.failSecretsFor = '';

  const left = await context.call('storage/select', { id: 'this-pc' });
  assert.deepEqual(left.providers.map(entry => entry.key.state), ['none', 'saved'], 'the moved key left with Cloudflare; the unmoved one is still on this PC');
  assert.ok(deletes(context).some(path => path.includes('/secrets/')), 'the moved key was deleted in the account');
  assert.equal(context.credentials.map.get('xr-build/agents/key/anthropic'), GOOD_KEY);

  await context.call('key/save', { id: 'anthropic', key: OTHER_KEY });
  const back = await context.call('storage/select', { id: 'cloudflare' });
  assert.equal(back.storage.state, 'ready');
  assert.equal(secretPosts(context, 'anthropic').at(-1).body[0].value, OTHER_KEY, 'the replaced key is the one sent');
  assert.equal(context.credentials.map.has('xr-build/agents/key/anthropic'), false);
});

test('keys left in the account while signed out are restored when switching back, even with another key waiting on This PC', async t => {
  const context = await setup(t);
  await savedOnThisPc(context);
  context.cloudflare.seen.failSecretsFor = 'anthropic';
  const { url, finish } = await signIn(context);
  context.cloudflare.seen.challenge = url.searchParams.get('code_challenge');
  await finish();
  context.cloudflare.seen.failSecretsFor = '';
  await context.call('storage/sign-out', {});

  const left = await context.call('storage/select', { id: 'this-pc' });
  assert.deepEqual(left.providers.map(entry => entry.key.state), ['none', 'saved']);
  assert.deepEqual(deletes(context), [], 'signed out, nothing can be deleted in the account');
  const back = await context.call('storage/select', { id: 'cloudflare' });
  assert.deepEqual(back.providers.map(entry => entry.key.state), ['saved', 'saved'], 'the account key works again');
  const done = await signInAgain(context);
  assert.equal(done.storage.notice, 'Keys moved to Cloudflare and removed from this PC.');
  assert.equal(secretPosts(context, 'openai').length, 1, 'the account key was not sent again');
  assert.deepEqual(done.providers.map(entry => entry.ready), [true, true]);
});

test('removing a provider that has no key does not touch Credential Manager', async t => {
  const context = await setup(t);
  await context.call('storage/select', { id: 'this-pc' });
  const calls = [];
  const remove = context.credentials.delete;
  context.credentials.delete = async target => { calls.push(target); return remove(target); };
  const removed = await context.call('provider/remove', { id: 'openai' });
  assert.deepEqual(removed.providers, []);
  assert.deepEqual(calls, []);
});

test('the storage state says keys are moving only while the move runs', async t => {
  const context = await setup(t);
  await savedOnThisPc(context);
  const waiting = await context.call('state', undefined, 'GET');
  assert.equal(waiting.storage.moving, undefined, 'signed out: nothing is moving yet');
  const read = context.credentials.get; const during = [];
  context.credentials.get = async target => { during.push((await context.call('state', undefined, 'GET')).storage.moving); return read(target); };
  const { url, finish } = await signIn(context);
  context.cloudflare.seen.challenge = url.searchParams.get('code_challenge');
  const done = await finish();
  assert.ok(during.length > 0 && during.every(value => value === true), 'moving while keys were being read');
  assert.equal(done.storage.moving, undefined);
});

test('a half-saved record with no gateway config is not restored as a working key on switch-back', async t => {
  const context = await signedInContext(t);
  context.cloudflare.seen.failConfig = true;
  await assert.rejects(context.call('key/save', { id: 'openai', key: GOOD_KEY }), /gateway unavailable/);
  await context.call('storage/sign-out', {});
  await context.call('storage/select', { id: 'this-pc' });
  const back = await context.call('storage/select', { id: 'cloudflare' });
  assert.equal(back.providers[0].key.state, 'none');
});

test('a move interrupted by a restart resumes at load, and a stopped move does not read as moving', async t => {
  const context = await setup(t);
  await savedOnThisPc(context);
  context.cloudflare.seen.failSecretsFor = 'anthropic';
  const { url, finish } = await signIn(context);
  context.cloudflare.seen.challenge = url.searchParams.get('code_challenge');
  await finish();
  let stopped;
  for (let i = 0; i < 100; i++) { stopped = await context.call('state', undefined, 'GET'); if (!stopped.storage.moving) break; await new Promise(resolve => setTimeout(resolve, 20)); }
  assert.equal(stopped.storage.moving, undefined, 'nothing runs once the move has stopped');
  await context.service.close();

  context.cloudflare.seen.failSecretsFor = '';
  const again = await createAgents({ workspace: context.workspace, credentials: context.credentials, fetch: context.fetchImpl, timeoutMs: 5000, endpoints: context.endpoints });
  t.after(() => again.close());
  let shown;
  for (let i = 0; i < 100; i++) {
    shown = await again.request('state', 'GET');
    if (shown.storage.notice === 'Keys moved to Cloudflare and removed from this PC.') break;
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  assert.equal(shown.storage.notice, 'Keys moved to Cloudflare and removed from this PC.');
  assert.equal(shown.storage.moving, undefined);
  assert.equal(context.credentials.map.has('xr-build/agents/key/anthropic'), false);
  assert.equal(secretPosts(context, 'openai').length, 1);
});

// Intent: the approved sign-in result reflects the completed exchange, not just receipt of a code.
test('the standalone callback distinguishes completed, rejected and cancelled sign-in', async t => {
  const context = await setup(t);
  const rejected = await signIn(context, 'expired-code');
  context.cloudflare.seen.challenge = rejected.url.searchParams.get('code_challenge');
  const failure = await fetch(rejected.redirect);
  assert.match(await failure.text(), /<h1>Sign-in failed<\/h1>/);
  assert.equal((await context.call('state', undefined, 'GET')).storage.state, 'signed-out');

  const declined = await signIn(context);
  declined.redirect.searchParams.delete('code');
  declined.redirect.searchParams.set('error', 'access_denied');
  const cancelled = await fetch(declined.redirect);
  assert.match(await cancelled.text(), /<h1>Sign-in cancelled<\/h1>/);
  assert.equal((await context.call('state', undefined, 'GET')).storage.state, 'signed-out');

  const accepted = await signIn(context);
  context.cloudflare.seen.challenge = accepted.url.searchParams.get('code_challenge');
  const success = await fetch(accepted.redirect);
  assert.equal(success.headers.get('cache-control'), 'no-store');
  assert.match(await success.text(), /<h1>Signed in<\/h1>[\s\S]*You can close this tab and return to XR Build/);
  assert.equal((await context.call('state', undefined, 'GET')).storage.state, 'ready');
});

// Intent: Saved keys shows Cloudflare's name and creation date, including after replacement.
test('Cloudflare lists the exact secret name and creation date without exposing the key', async t => {
  const context = await setup(t);
  const { call, cloudflare } = context;
  const { url, finish } = await signIn(context);
  cloudflare.seen.challenge = url.searchParams.get('code_challenge');
  await finish();
  const saved = await call('key/save', { id: 'openai', key: GOOD_KEY, name: 'SHOWROOM_AI' });
  assert.equal([...cloudflare.seen.secrets.values()][0].name, 'SHOWROOM_AI');
  assert.equal(saved.providers[0].key.name, 'SHOWROOM_AI');
  assert.equal(saved.providers[0].key.createdAt, '2025-12-03T10:52:00Z');
  const record = [...cloudflare.seen.secrets.values()][0];
  record.name = 'SHOWROOM_RELEASE';
  const refreshed = await call('state', undefined, 'GET');
  assert.equal(refreshed.providers[0].key.name, 'SHOWROOM_RELEASE');
  await call('key/save', { id: 'openai', key: OTHER_KEY });
  assert.equal(cloudflare.seen.secrets.size, 1);
  assert.equal([...cloudflare.seen.secrets.values()][0].name, 'SHOWROOM_RELEASE');
  assert.equal((await context.service.agents.availability()).providers[0].keyName, 'SHOWROOM_RELEASE');
  assert.doesNotMatch(JSON.stringify(refreshed), new RegExp(GOOD_KEY));
});
