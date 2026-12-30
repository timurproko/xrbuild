// Intent: the brief - the relay is set up from Settings > Agents with the Cloudflare sign-in, only after consent naming the
// price, waits while Key storage is This PC, keeps no token in the settings file, and every relay setting and device is
// reachable from the page. Cloudflare is a local stand-in; no account is touched.
// And the captain's ask for a provider key per app: a relay set up by an earlier version is updated in place, keeping its
// tokens and devices, and is told which keys are saved; until it is updated, an app that chose a named key is not synced to it.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createAgents } from '../src/service.mjs';
import { startLocalRelay } from '../relay/local.mjs';
import { RELAY_VERSION } from '../relay/core.mjs';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { standInDevice } from './relay-device.mjs';
import { fakeCredentials, json, serve, tempFolder } from './standin.mjs';

const GATEWAY_TOKEN = 'gateway-token-DISTINCT-77c1';

async function fakeCloudflare({ uploadRefused = false } = {}) {
  const seen = { order: [], upload: null, uploads: [], uploadContentTypes: [], deleted: [], challenge: null, grants: 0, healthReads: 0, failures: new Map(), keySecrets: new Map(), keyConfigs: new Map() };
  const server = await serve(async (request, _req, res) => {
    const url = new URL(request.path, 'http://x'), form = request.headers['content-type']?.includes('x-www-form') ? new URLSearchParams(request.raw) : null;
    if (url.pathname === '/.well-known/openid-configuration') return json(res, 200, { authorization_endpoint: `${server.origin}/oauth2/auth`, token_endpoint: `${server.origin}/oauth2/token` });
    if (url.pathname === '/oauth2/auth') { seen.grants++; seen.scope = url.searchParams.get('scope'); return json(res, 204, {}); }
    if (url.pathname === '/oauth2/token') {
      if (seen.invalidScope && form.get('grant_type') === 'authorization_code') return json(res,400,{error:'invalid_scope',error_description:'private diagnostic access-token-1'});
      return json(res, 200, form.get('grant_type') === 'authorization_code' ? { access_token: 'access-token-1', refresh_token: 'refresh-1', expires_in: 3600, ...(seen.tokenScope ? { scope: seen.tokenScope } : {}) } : { access_token: 'access-token-2', expires_in: 3600 });
    }
    if (url.pathname === '/admin/state') {
      seen.healthReads++;
      if (seen.holdHealthRead) await seen.holdHealthRead();
      if (seen.healthReads <= (seen.healthDelay ?? 0)) return json(res,404,{error:'No Worker answers yet'});
      if (seen.healthFailure) return json(res,seen.healthFailure,{error:'Relay check refused'});
      return json(res,200,{ version:RELAY_VERSION, devices:seen.devices ?? [], settings:{deviceCap:10,deviceTokenBudget:200000,appTokenBudget:2000000,windowMs:0}, keys:{} });
    }
    const api = url.pathname.replace('/client/v4', '');
    seen.order.push(`${request.method} ${api}`);
    const ok = result => json(res, 200, { success: true, result });
    const failure = seen.failures.get(`${request.method} ${api}`);
    if (failure) return json(res, failure.status, { success:false, errors:[{ code:failure.code, message:failure.message }] });
    if (api === '/accounts') return ok([{ id: 'acc1', name: 'Studio account' }]);
    if (api.endsWith('/secrets_store/stores')) return ok(request.method === 'GET' ? [] : { id: 'store1' });
    if (api.endsWith('/ai-gateway/gateways')) return ok({ id: request.body.id });
    const page = Number(url.searchParams.get('page') ?? 1);
    if (request.method === 'GET' && /\/(?:secrets_store\/stores|ai-gateway\/gateways)\/[^/]+$/.test(api)) return ok({ id: api.split('/').at(-1) });
    if (request.method === 'GET' && /\/secrets_store\/stores\/[^/]+\/secrets$/.test(api)) return ok(page === 1 ? [...seen.keySecrets.values()] : []);
    if (request.method === 'GET' && api.endsWith('/provider_configs')) return ok(page === 1 ? [...seen.keyConfigs.values()] : []);
    const config = /\/provider_configs\/([^/]+)$/.exec(api)?.[1];
    if (config && request.method === 'DELETE') seen.keyConfigs.delete(config);
    if (api === '/accounts/acc1/workers/subdomain') return ok(seen.missingSubdomain ? {} : { subdomain: 'studio' });
    if (api === '/accounts/acc1/workers/scripts/app-relay' && request.method === 'GET') return seen.existingWorker ? ok({}) : json(res,404,{success:false,errors:[{code:10007,message:'Worker not found'}]});
    if (api === '/accounts/acc1/tokens/permission_groups') return ok([{ id: 'pg1', name: 'AI Gateway Run' }]);
    if (api === '/accounts/acc1/tokens' && request.method === 'POST') { seen.tokenPolicy = request.body; return ok({ id: 'tok1', value: GATEWAY_TOKEN }); }
    if (api.endsWith('/workers/scripts/app-relay/secrets') && request.method === 'PUT') { seen.binding = request.body; return ok({}); }
    if (api.startsWith('/accounts/acc1/workers/scripts/') && request.method === 'PUT') {
      seen.uploads.push(request.raw);
      seen.uploadContentTypes.push(request.headers['content-type']);
      if (uploadRefused) return json(res, 400, { success: false, errors: [{ message: 'Script upload refused' }] });
      seen.upload = request.raw; return ok({});
    }
    if (request.method === 'POST' && api.endsWith('/workers/scripts/app-relay/subdomain')) {
      seen.subdomainSettings = request.body;
      if (seen.failActivation) return json(res,503,{success:false,errors:[{message:'Could not activate Worker'}]});
      return ok(request.body);
    }
    if (request.method === 'DELETE') { seen.deleted.push(api); return ok({}); }
    return ok({});
  });
  server.seen = seen;
  return server;
}

/** `prepare` writes what an earlier run left, the settings file and Credential Manager, before the plugin starts. */
async function setup(t, { signedIn = true, link, uploadRefused, prepare, relayScope, timeoutMs = 5000, relayFirstAnswerMs = 500, now = Date.now } = {}) {
  const workspace = await tempFolder(t, 'agents-relay');
  const cloudflare = await fakeCloudflare({ uploadRefused }), credentials = fakeCredentials();
  const endpoints = { issuer: cloudflare.origin, apiBase: `${cloudflare.origin}/client/v4`, gatewayBase: `${cloudflare.origin}/v1`, callbackPort: '0', clientId: 'client-xrb', ...(relayScope ? { relayScope } : {}) };
  await prepare?.({ cloudflare, credentials, file: path.join(workspace, 'config', 'plugins', 'agents', 'state.json') });
  const fetchImpl = (address, init) => {
    const url = new URL(address);
    if (url.hostname === 'app-relay.studio.workers.dev') {
      if (url.pathname === '/admin/state' && cloudflare.seen.healthFetchError) throw cloudflare.seen.healthFetchError;
      return fetch(`${cloudflare.origin}${url.pathname}`, init);
    }
    if (url.hostname !== '127.0.0.1') throw Error('Test routes must stay on loopback');
    return fetch(address, init);
  };
  const reopen = () => createAgents({ workspace, credentials, fetch: fetchImpl, now, timeoutMs, endpoints, relayLink: link, relayFirstAnswerMs, relayFirstPollMs:10 });
  const service = await reopen();
  t.after(async () => { await service.close(); await cloudflare.close(); await fs.rm(workspace, { recursive: true, force: true }); });
  const call = (action, body, method = 'POST') => method === 'GET' ? service.request('state/cloudflare', method) : service.request(action, method, { storage: 'cloudflare', ...body });
  if (signedIn) {
    const started = await call('storage/sign-in', {}), url = new URL(started.storage.signInUrl);
    await fetch(url);
    const redirect = new URL(url.searchParams.get('redirect_uri'));
    redirect.searchParams.set('code', 'code-1'); redirect.searchParams.set('state', url.searchParams.get('state'));
    await fetch(redirect);
    for (let i = 0; i < 100; i++) { if ((await call('state', undefined, 'GET')).storage.state === 'ready') break; await new Promise(r => setTimeout(r, 20)); }
  }
  return { service, call, cloudflare, credentials, workspace, reopen };
}

async function extraAuthorization(call, consent) {
  const started = await call('relay/authorize', { consent });
  const url = new URL(started.relay.authorizationUrl);
  await fetch(url);
  const callback = new URL(url.searchParams.get('redirect_uri'));
  callback.searchParams.set('code','code-1'); callback.searchParams.set('state',url.searchParams.get('state'));
  return callback;
}

async function until(test) {
  for (let i=0;i<100;i++) { const value=await test(); if (value) return value; await new Promise(resolve=>setTimeout(resolve,20)); }
  assert.fail('Timed out waiting for relay setup');
}

test('one consent starts exactly one deployment from the successful callback without a page poll', async t => {
  const { call, cloudflare } = await setup(t);
  const callback = await extraAuthorization(call, true);
  assert.equal(cloudflare.seen.uploads.length,0);
  const answer = await fetch(callback);
  assert.match(await answer.text(), /Signed in/);
  await until(() => cloudflare.seen.uploads.length === 1);
  const done = await until(async () => { const view=await call('state',null,'GET'); return !view.relay.settingUp && view.relay.state === 'ready' && view; });
  assert.equal(done.relay.permissions,true);
  await assert.rejects(() => call('relay/setup',{consent:true}),/already set up/);
  assert.equal(cloudflare.seen.uploads.length,1);
});

test('a grant with no setup consent, cancelled or abandoned grants never deploy', async t => {
  const { call, cloudflare, service } = await setup(t,{timeoutMs:800});
  await fetch(await extraAuthorization(call, false));
  assert.equal((await call('state',null,'GET')).relay.permissions,true);
  const cancelled = await extraAuthorization(call, true);
  await call('relay/cancel-authorize',{});
  await assert.rejects(fetch(cancelled));
  const denied = await extraAuthorization(call, true);
  denied.searchParams.delete('code'); denied.searchParams.set('error','access_denied');
  await fetch(denied);
  const timedOut = await extraAuthorization(call,true);
  await until(async()=>!(await call('state',null,'GET')).relay.authorizing);
  await assert.rejects(fetch(timedOut));
  const signOut = await extraAuthorization(call,true);
  await call('storage/sign-out',{});
  await assert.rejects(fetch(signOut));
  assert.equal(cloudflare.seen.uploads.length,0);
  await service.close();
  const restart = await setup(t);
  const pending = await extraAuthorization(restart.call,true);
  await restart.service.close();
  await assert.rejects(fetch(pending));
  assert.equal(restart.cloudflare.seen.uploads.length,0);
});

test('failed Relay activation removes the uploaded Worker and the token, and leaves the switch off', async t => {
  const { call, cloudflare, credentials } = await setup(t);
  cloudflare.seen.failActivation = true;
  await fetch(await extraAuthorization(call,true));
  const failed = await until(async () => {const view=await call('state',null,'GET'); return !view.relay.settingUp && view.relay.setupProblem && view;});
  assert.equal(failed.relay.state,'not-set-up');
  assert.equal(failed.relay.permissions,true);
  assert.equal(failed.relay.setupProblem,'Could not turn on the relay address (HTTP 503): Could not activate Worker.');
  assert.deepEqual(cloudflare.seen.deleted,['/accounts/acc1/workers/scripts/app-relay','/accounts/acc1/tokens/tok1']);
  assert.equal(credentials.map.has('xr-build/agents/relay-admin-token'),false);
});

test('relay setup waits for the first valid answer and retries without another grant', async t => {
  const { call, cloudflare, credentials } = await setup(t, { relayFirstAnswerMs:120 });
  const warnings = t.mock.method(console,'warn',()=>{});
  cloudflare.seen.healthDelay = Infinity;
  await fetch(await extraAuthorization(call,true));
  const rejected = await until(async()=>{ const state=(await call('state',null,'GET')).relay; return !state.settingUp && state.setupProblem && state; });
  assert.equal(rejected.setupProblem, 'Could not verify the new relay. Try again.');
  assert.equal(rejected.state,'not-set-up'); assert.equal(rejected.address,undefined); assert.equal(rejected.permissions,true);
  assert.ok(cloudflare.seen.healthReads>=2);
  assert.equal(credentials.map.has('xr-build/agents/relay-admin-token'),false);
  const grants = cloudflare.seen.grants, reads = cloudflare.seen.healthReads;
  cloudflare.seen.healthDelay = reads + 2;
  const result = await call('relay/authorize',{consent:true}); // Even an older page requesting Allow retries directly now.
  assert.equal(result.relay.state,'ready');
  assert.equal(result.relay.authorizationUrl,undefined);
  assert.equal(cloudflare.seen.grants,grants);
  assert.ok(cloudflare.seen.healthReads>=reads+3);
  assert.deepEqual(warnings.mock.calls.map(c=>c.arguments),[['[AI] Relay setup failed: step=read the relay for the first time status=404 code=-']]);
});

test('relay setup reports each refused step without echoing credentials or account IDs', async t => {
  const cases = [
    ['GET /workers/subdomain', 'read the workers.dev name'],
    ['GET /tokens/permission_groups', 'read relay permissions'],
    ['POST /tokens', 'create the gateway token'],
    ['PUT /workers/scripts/app-relay/secrets', 'bind the gateway token'],
    ['POST /workers/scripts/app-relay/subdomain', 'turn on the relay address'],
  ];
  for (const [request, label] of cases) await t.test(label, async t => {
    const { call, cloudflare, credentials } = await setup(t);
    const warnings = t.mock.method(console,'warn',()=>{});
    const [method,route]=request.split(' ');
    cloudflare.seen.failures.set(`${method} /accounts/acc1${route}`,{status:403,code:9109,message:`Access denied to acc1 using access-token-1 ${route.endsWith('/secrets') ? GATEWAY_TOKEN : ''}`});
    await fetch(await extraAuthorization(call,true));
    const view = await until(async()=>{const r=(await call('state',null,'GET')).relay;return !r.settingUp && r.setupProblem && r;});
    assert.match(view.setupProblem,/HTTP 403, code 9109/);
    assert.ok(view.setupProblem.includes(label) && view.setupProblem.includes('Access denied'));
    assert.doesNotMatch(view.setupProblem,/acc1|access-token|gateway-token/);
    assert.deepEqual(warnings.mock.calls.map(c=>c.arguments),[[`[AI] Relay setup failed: step=${label} status=403 code=9109`]]);
    assert.equal(view.state,'not-set-up');
    assert.equal(credentials.map.has('xr-build/agents/relay-admin-token'),false);
  });
});

test('upload 403 shows safe instructions, logs scopes, and retries without minting a token', async t => {
  const { call, cloudflare } = await setup(t);
  const logs = t.mock.method(console,'info',()=>{}), warnings = t.mock.method(console,'warn',()=>{});
  cloudflare.seen.failures.set('PUT /accounts/acc1/workers/scripts/app-relay',{status:403,message:'No access to the specified resource. acc1 access-token-1'});
  const callback = await extraAuthorization(call,true);
  cloudflare.seen.tokenScope = cloudflare.seen.scope;
  await fetch(callback);
  const message = 'Cloudflare did not allow creating the relay. The sign-in is missing a Workers permission.';
  const view = await until(async()=>{const r=(await call('state',null,'GET')).relay; return !r.settingUp && r.setupProblem && r;});
  assert.equal(view.setupProblem,message);
  const grants = cloudflare.seen.grants;
  await assert.rejects(call('relay/setup',{consent:true}), {message});
  assert.equal(cloudflare.seen.grants,grants);
  assert.equal(cloudflare.seen.order.filter(line=>line==='PUT /accounts/acc1/workers/scripts/app-relay').length,2);
  assert.ok(!cloudflare.seen.order.some(line=>line==='POST /accounts/acc1/tokens'));
  assert.deepEqual(cloudflare.seen.deleted,[]);
  assert.equal(logs.mock.calls.length,1);
  assert.match(logs.mock.calls[0].arguments[0],/requested=.*workers-scripts\.admin; granted=.*workers-scripts\.admin$/);
  assert.equal(warnings.mock.calls.length,2);
  for (const {arguments:[line]} of warnings.mock.calls) {
    assert.match(line,/step=upload the relay status=403 code=-; requested=.*workers-scripts\.admin; granted=.*workers-scripts\.admin; message="No access to the specified resource\./);
    assert.doesNotMatch(line,/acc1|access-token-1|refresh-1/);
  }
});

test('upload validation failure shows plain copy and sends only the redacted diagnosis to the panel log', async t => {
  const { call, cloudflare } = await setup(t);
  await fetch(await extraAuthorization(call,false));
  const warnings=t.mock.method(console,'warn',()=>{});
  cloudflare.seen.failures.set('PUT /accounts/acc1/workers/scripts/app-relay', {status:400,code:10021,message:'Uncaught Error: No such module src/providers/openai-compatible.mjs for acc1 using access-token-1'});
  const message='Could not set up the relay. XR Build’s upload was incomplete.';
  await assert.rejects(call('relay/setup',{consent:true}), {message});
  assert.equal((await call('state',null,'GET')).relay.setupProblem,message);
  assert.ok(!cloudflare.seen.order.includes('POST /accounts/acc1/tokens'));
  assert.equal(warnings.mock.calls.length,1);
  const [line]=warnings.mock.calls[0].arguments;
  assert.match(line,/status=400 code=10021; message="Uncaught Error: No such module src\/providers\/openai-compatible\.mjs/);
  assert.doesNotMatch(line,/acc1|access-token-1/);
});

test('changing the requested scope requires one new grant without dropping the saved Cloudflare sign-in', async t => {
  const old = await setup(t,{relayScope:'workers-scripts.edit account-api-tokens.write'});
  await fetch(await extraAuthorization(old.call,false));
  assert.equal((await old.call('state',null,'GET')).relay.permissions,true);
  const saved = await fs.readFile(path.join(old.workspace,'config','plugins','agents','state.json'));
  const next = await setup(t,{signedIn:false,prepare:async ({file,credentials})=>{
    await fs.mkdir(path.dirname(file),{recursive:true}); await fs.writeFile(file,saved);
    for (const [target,value] of old.credentials.map) await credentials.set(target,value);
  }});
  const before = await next.call('state',null,'GET');
  assert.equal(before.storage.state,'ready'); assert.equal(before.relay.permissions,false);
  await assert.rejects(next.call('relay/setup',{consent:true}),/Allow the current Cloudflare relay permissions/);
  assert.ok(!next.cloudflare.seen.order.some(line=>line.includes('/workers/scripts/')));
  await fetch(await extraAuthorization(next.call,true));
  const done = await until(async()=>{const r=(await next.call('state',null,'GET')).relay; return r.state==='ready' && r;});
  assert.equal(done.permissions,true);
  assert.match(next.cloudflare.seen.scope,/workers-scripts\.admin/);
  assert.doesNotMatch(next.cloudflare.seen.scope,/workers-scripts\.edit/);
  assert.equal(next.cloudflare.seen.grants,1);
});

test('invalid relay scope at either OAuth stage leaves the saved sign-in and clears the pending grant', async t => {
  for (const stage of ['redirect','token']) await t.test(stage, async t => {
    const { call, credentials, cloudflare } = await setup(t);
    const saved = [...credentials.map];
    const warnings = t.mock.method(console,'warn',()=>{});
    const callback = await extraAuthorization(call,true);
    assert.match(cloudflare.seen.scope,/workers-scripts\.admin/);
    if(stage==='redirect') {
      callback.searchParams.delete('code'); callback.searchParams.set('error','invalid_scope');
      callback.searchParams.set('error_description','private diagnostic access-token-1');
    } else cloudflare.seen.invalidScope=true;
    assert.match(await fetch(callback).then(r=>r.text()),/Sign-in failed/);
    const state = await call('state',null,'GET');
    assert.equal(state.storage.state,'ready');
    assert.equal(state.storage.problem,undefined);
    assert.equal(state.relay.setupProblem,'Cloudflare does not know a permission XR Build asked for.');
    assert.equal(state.relay.permissions,false); assert.equal(state.relay.authorizing,undefined);
    assert.equal(state.relay.settingUp,undefined);
    assert.deepEqual([...credentials.map],saved);
    assert.equal(cloudflare.seen.uploads.length,0);
    assert.equal(warnings.mock.calls.length,1);
    assert.match(warnings.mock.calls[0].arguments[0],/error=invalid_scope; requested=.*workers-scripts\.admin$/);
    assert.doesNotMatch(warnings.mock.calls[0].arguments[0],/private diagnostic|access-token/);
    cloudflare.seen.invalidScope=false;
    const retry=await extraAuthorization(call,false);
    assert.equal((await call('state',null,'GET')).relay.setupProblem,undefined);
    await fetch(retry);
    assert.equal((await call('state',null,'GET')).relay.permissions,true);
    assert.equal(cloudflare.seen.grants,3, 'ordinary sign-in, rejected relay grant, one explicit retry');
  });
});

test('missing workers.dev, an unowned Worker and a local save failure give actionable reasons', async t => {
  const { call, cloudflare, credentials } = await setup(t);
  const warnings = t.mock.method(console,'warn',()=>{});
  const read = async () => (await call('state',null,'GET')).relay;
  await fetch(await extraAuthorization(call,false));
  cloudflare.seen.missingSubdomain = true;
  await assert.rejects(call('relay/setup',{consent:true}),/no workers.dev name/);
  assert.equal((await read()).setupHelp,'workers-dashboard');
  cloudflare.seen.missingSubdomain = false; cloudflare.seen.existingWorker = true;
  await assert.rejects(call('relay/setup',{consent:true}),/Worker named app-relay already exists/);
  assert.deepEqual(cloudflare.seen.deleted,[], 'an unknown Worker is not adopted, overwritten or removed');
  cloudflare.seen.existingWorker = false;
  const set = credentials.set;
  credentials.set = (target,value) => target.endsWith('relay-admin-token') ? Promise.reject(new Error(`untrusted storage failure ${value}`)) : set(target,value);
  await assert.rejects(call('relay/setup',{consent:true}),/Could not save the relay admin token/);
  assert.equal((await read()).setupProblem,'Could not save the relay admin token. Try again.');
  assert.deepEqual(cloudflare.seen.deleted,['/accounts/acc1/workers/scripts/app-relay','/accounts/acc1/tokens/tok1']);
  assert.equal(warnings.mock.calls.length,3);
});

// Node links the exact multipart graph Cloudflare would receive. Only its built-in Worker module is substituted.
async function loadUploadedWorker(t, seen, index) {
  const form = await new Response(seen.uploads[index], { headers: { 'content-type': seen.uploadContentTypes[index] } }).formData();
  const meta = JSON.parse(await form.get('metadata').text()), dir = await tempFolder(t, 'uploaded-worker');
  form.delete('metadata');
  const uploaded = new Set(), walked = new Set(), stub = 'data:text/javascript,export class DurableObject {}';
  for (const [name, file] of form) {
    assert.match(name, /^(?:relay|src)\/(?:[a-z-]+\/)*[a-z-]+\.mjs$/);
    assert.equal(file.type, 'application/javascript+module');
    const bytes = Buffer.from(await file.arrayBuffer());
    assert.deepEqual(bytes, await fs.readFile(new URL(`../${name}`, import.meta.url)), 'the uploaded module is in the packaged plugin tree');
    await fs.mkdir(path.dirname(path.join(dir,name)), { recursive: true });
    await fs.writeFile(path.join(dir,name),bytes);
    assert.ok(!uploaded.has(name),'unique module names');
    uploaded.add(name);
  }
  const entry = pathToFileURL(path.join(dir,meta.main_module)), root = pathToFileURL(dir + path.sep).href;
  const hook = registerHooks({ resolve(specifier, context, next) {
    if (context.parentURL?.startsWith(root)) {
      if (specifier === 'cloudflare:workers') return { url: stub, format: 'module', shortCircuit: true };
      assert.match(specifier, /^\.{1,2}\//, 'Worker dependencies must be local modules or cloudflare:workers');
    }
    const result = next(specifier,context);
    if (result.url.startsWith(root)) walked.add(path.relative(dir,fileURLToPath(result.url)).split(path.sep).join('/'));
    return result;
  } });
  let worker;
  try { worker = await import(entry.href); } finally { hook.deregister(); }
  assert.deepEqual([...walked].sort(), [...uploaded].sort(), 'exact static import closure, no missing or extra parts');
  assert.equal(meta.main_module, 'relay/worker.mjs');
  assert.equal(typeof meta.compatibility_date, 'string');
  assert.deepEqual(meta.bindings.find(binding=>binding.name==='RELAY'), { type:'durable_object_namespace', name:'RELAY', class_name:'RelayState' });
  assert.equal(typeof worker.RelayState,'function');
  return { worker, meta };
}

test('setup needs consent, then deploys the worker with the gateway token only as a secret binding', async t => {
  const { call, cloudflare, credentials, workspace } = await setup(t);
  const before = await call('state', undefined, 'GET');
  assert.equal(before.relay.state, 'not-set-up');
  assert.match(before.relay.price, /\$5 a month/);
  await assert.rejects(() => call('relay/setup', {}), /Confirm the price/);
  assert.equal(cloudflare.seen.upload, null);
  await fetch(await extraAuthorization(call,false));

  const done = await call('relay/setup', { consent: true });
  assert.equal(done.relay.address, 'https://app-relay.studio.workers.dev');
  const upload = cloudflare.seen.upload;
  assert.ok(!upload.includes(GATEWAY_TOKEN));
  assert.deepEqual(cloudflare.seen.binding, {type:'secret_text', name:'GATEWAY_TOKEN', text:GATEWAY_TOKEN});
  assert.deepEqual(cloudflare.seen.subdomainSettings, {enabled:true,previews_enabled:false});
  assert.deepEqual(cloudflare.seen.tokenPolicy.policies,[{effect:'allow',resources:{'com.cloudflare.api.account.acc1':'*'},permission_groups:[{id:'pg1'}]}]);
  assert.deepEqual(cloudflare.seen.order.filter(line=>/^(PUT .*\/workers\/scripts|POST .*\/tokens$|POST .*\/subdomain$)/.test(line)), [
    'PUT /accounts/acc1/workers/scripts/app-relay', 'POST /accounts/acc1/tokens', 'PUT /accounts/acc1/workers/scripts/app-relay/secrets', 'POST /accounts/acc1/workers/scripts/app-relay/subdomain',
  ]);
  assert.match(upload, /"new_sqlite_classes":\["RelayState"\]/);
  const { worker, meta } = await loadUploadedWorker(t,cloudflare.seen,0);
  assert.deepEqual(meta.migrations,{new_tag:'v1',new_sqlite_classes:['RelayState']});
  const admin = credentials.map.get('xr-build/agents/relay-admin-token');
  assert.match(admin, /^[0-9a-f]{64}$/);
  const runtime = Object.fromEntries(meta.bindings.filter(b=>typeof b.text==='string').map(b=>[b.name,b.text]));
  assert.equal(runtime.ADMIN_TOKEN,admin);
  runtime[cloudflare.seen.binding.name] = cloudflare.seen.binding.text;
  const actor = new worker.RelayState({storage:{ get:async()=>undefined,list:async()=>new Map() }},runtime);
  const env = {RELAY:{idFromName:name=>name,get:id=>{assert.equal(id,'relay');return actor;}}};
  const health = await worker.default.fetch(new Request(`${done.relay.address}/admin/state`,{headers:{authorization:`Bearer ${admin}`}}),env);
  assert.equal(health.status,200);
  assert.deepEqual(await health.json(),{version:RELAY_VERSION,settings:{deviceCap:10,deviceTokenBudget:200000,appTokenBudget:2000000,windowMs:0},devices:[],keys:{},apps:{}});
  const saved = await fs.readFile(path.join(workspace, 'config', 'plugins', 'agents', 'state.json'), 'utf8');
  for (const secret of [admin, GATEWAY_TOKEN]) assert.ok(!saved.includes(secret), 'no token in the settings file');
  assert.ok(!JSON.stringify(done).includes(GATEWAY_TOKEN));
  await assert.rejects(() => call('relay/setup', { consent: true }), /already set up/);
});

test('removing the relay deletes the worker and the gateway token and forgets the admin token', async t => {
  const { call, cloudflare, credentials } = await setup(t);
  await fetch(await extraAuthorization(call,false));
  await call('relay/setup', { consent: true });
  const gone = await call('relay/remove', {});
  assert.deepEqual(cloudflare.seen.deleted, ['/accounts/acc1/workers/scripts/app-relay', '/accounts/acc1/tokens/tok1']);
  assert.equal(credentials.map.has('xr-build/agents/relay-admin-token'), false);
  assert.equal(gone.relay.state, 'not-set-up');
});

test('the relay is offered only in the Cloudflare view, and setup requires sign-in', async t => {
  const { call, service } = await setup(t, { signedIn: false });
  assert.equal((await call('state', undefined, 'GET')).relay.state, 'needs-cloudflare');
  await assert.rejects(() => call('relay/setup', { consent: true }), /Sign in to Cloudflare/);
  assert.equal((await service.request('state', 'GET')).relay, undefined);
  await assert.rejects(() => call('relay/setup', { consent: true, storage: 'this-pc' }), /Open the Cloudflare storage view/);
});

test('settings and devices are read from the relay and changed from the page', async t => {
  const adminToken = crypto.randomBytes(16).toString('hex');
  const relay = await startLocalRelay({ env: { ADMIN_TOKEN: adminToken, GATEWAY_TOKEN, GATEWAY_BASE: 'http://127.0.0.1:9' } });
  t.after(() => relay.close());
  const { call, service } = await setup(t, { link: { address: relay.address, adminToken } });
  await service.agents.relay.syncApp('shop', { enabled: true, provider: 'openai', model: 'gpt-4o-mini', imageModel: '', maxTokens: 512, callsPerMinute: 5 });

  const phone = await standInDevice({ app: 'shop', name: 'Quest 3', platform: 'headset' });
  assert.equal((await phone.register(relay.address)).status, 200);
  let state = await call('state', undefined, 'GET');
  assert.equal(state.relay.state, 'ready');
  assert.deepEqual(state.relay.values, { newDevices: 'accept', deviceCap: '10', deviceTokenBudget: '200000', appTokenBudget: '2000000' });
  assert.deepEqual(state.relay.fields.map(field => field.label), ['New devices', 'Devices per app', 'Tokens per device a month', 'Tokens per app a month']);
  assert.deepEqual(state.relay.fields[0].options, [{ value: 'accept', label: 'Accepting for 24 h more' }, { value: 'stop', label: 'Stop now' }]);
  const [device] = state.relay.devices;
  assert.equal(device.name, 'Quest 3'); assert.equal(device.state, 'approved'); assert.equal(device.tokensMonth, 0);

  state = await call('relay/device', { id: device.id, action: 'revoke' });
  assert.equal(state.relay.devices[0].state, 'revoked');
  state = await call('relay/settings', { values: { newDevices: 'stop' } });
  assert.equal(state.relay.values.newDevices, 'stop');
  assert.deepEqual(state.relay.fields[0].options.map(option => option.label), ['Not accepting', 'Accept for 24 h']);
  state = await call('relay/settings', { values: { deviceCap: '3' } });
  assert.equal(state.relay.values.deviceCap, '3');
  state = await call('relay/settings', { values: { appTokenBudget: '5000' } });
  assert.equal(state.relay.values.appTokenBudget, '5000');
  await assert.rejects(() => call('relay/settings', { values: { deviceCap: '0' } }), /whole number from 1 to 100/);
  await assert.rejects(() => call('relay/settings', { values: { deviceTokenBudget: 'many' } }), /Tokens per device a month must be a whole number/);
  await assert.rejects(() => call('relay/settings', { values: { windowHours: 24 } }), /not accepted/);
  await assert.rejects(() => call('relay/device', { id: 'zz', action: 'allow' }), /Choose a device/);
});

/** A relay set up by the version before key choices: until the current code is uploaded to its Worker, its admin state has
 * no version or key list and it has no key route, as that version's code had none. */
async function olderRelay(t, cloudflare) {
  const adminToken = crypto.randomBytes(16).toString('hex');
  const current = await startLocalRelay({ env: { ADMIN_TOKEN: adminToken, GATEWAY_TOKEN, GATEWAY_BASE: 'http://127.0.0.1:9' } });
  const relay = await serve(async (request, _req, res) => {
    const updated = cloudflare.seen.upload !== null;
    if (updated && cloudflare.seen.propagating && request.path === '/admin/state') return json(res, 404, {});
    if (!updated && request.path === '/admin/keys') return json(res, 404, { error: 'Unknown request.' });
    const answer = await fetch(`${current.address}${request.path}`, { method: request.method,
      headers: { authorization: request.headers.authorization ?? '', ...(request.raw ? { 'content-type': 'application/json' } : {}) }, ...(request.raw ? { body: request.raw } : {}) });
    const body = await answer.json();
    if (!updated) { delete body.version; delete body.keys; }
    json(res, answer.status, body);
  });
  t.after(async () => { await relay.close(); await current.close(); });
  return { relay, adminToken, current };
}

/** The settings file of an earlier run: OpenAI with a default key and SHOWROOM_AI in Cloudflare, and the relay it set up. */
function withOlderRelay(t, holder) {
  return async ({ cloudflare, credentials, file }) => {
    Object.assign(holder, await olderRelay(t, cloudflare));
    for (const [n, alias] of [[1, 'default'], [2, 'k1a2b3c4d']]) {
      cloudflare.seen.keySecrets.set(`sec${n}`, { id: `sec${n}`, status: 'active' });
      cloudflare.seen.keyConfigs.set(`cfg${n}`, { id: `cfg${n}`, alias, secret_id: `sec${n}` });
    }
    await credentials.set('xr-build/agents/relay-admin-token', holder.adminToken);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, JSON.stringify({
      version: 1,
      storage: { selected: 'cloudflare', values: {}, cloudflare: { secrets: {
        'openai:default': { secretId: 'sec1', configId: 'cfg1', name: 'XRBUILD_OPENAI', createdAt: '2026-12-01T10:00:00Z' },
        'openai:k1a2b3c4d': { secretId: 'sec2', configId: 'cfg2', name: 'SHOWROOM_AI', createdAt: '2026-12-02T10:00:00Z' },
      } } },
      providers: [{ id: 'openai', enabled: true, defaultModel: 'gpt-4o-mini', imageModel: '', models: [], values: {}, keys: [{ id: 'default' }, { id: 'k1a2b3c4d' }] }],
      usage: {},
      relay: { address: holder.relay.origin, script: 'app-relay', tokenId: 'tok1' },
    }));
  };
}
const SHOP = { enabled: true, provider: 'openai', model: 'gpt-4o-mini', imageModel: '', maxTokens: 512, callsPerMinute: 5 };

test('a relay set up by an earlier version is updated in place once, keeping its tokens, then told which keys are saved', async t => {
  const older = {};
  const { call, service, cloudflare } = await setup(t, { prepare: withOlderRelay(t, older) });
  await call('state', undefined, 'GET');
  const state = await call('state', undefined, 'GET');

  assert.equal(cloudflare.seen.uploads.length, 1);
  const upload = cloudflare.seen.upload;
  const { meta } = await loadUploadedWorker(t,cloudflare.seen,0);
  assert.deepEqual(meta.keep_bindings,['secret_text']);
  assert.equal(meta.migrations,undefined);
  assert.match(upload, /"keep_bindings":\["secret_text"\]/);
  assert.doesNotMatch(upload, /migrations/, 'the Durable Object class already exists, so no migration is sent');
  assert.doesNotMatch(upload, /"type":"secret_text"/, 'the tokens it holds are kept, not sent again');
  assert.ok(upload.includes(`"text":"${cloudflare.origin}/v1/acc1/`), 'the gateway address is bound again');
  assert.ok(cloudflare.seen.order.includes('PUT /accounts/acc1/workers/scripts/app-relay'));
  assert.equal(state.relay.state, 'ready');
  assert.equal(state.relay.problem, undefined);
  assert.deepEqual(await older.current.storage.get('keys'), { openai: ['default', 'k1a2b3c4d'] });

  await service.agents.relay.syncApp('shop', { ...SHOP, key: 'k1a2b3c4d' });
  assert.equal((await older.current.storage.get('app:shop')).key, 'k1a2b3c4d');
});

test('confirmed external secret deletion updates the relay key policy without replacing the app route', async t => {
  let time = Date.now(); const older = {};
  const { call, service, cloudflare } = await setup(t, { now: () => time, prepare: withOlderRelay(t, older) });
  await call('state', undefined, 'GET');
  await service.agents.relay.syncApp('shop', { ...SHOP, key: 'k1a2b3c4d' });
  cloudflare.seen.keySecrets.delete('sec2'); time += 10_000;
  const state = await call('state', undefined, 'GET');
  assert.deepEqual(state.providers[0].keys.map(key => key.id), ['default']);
  assert.deepEqual(await older.current.storage.get('keys'), { openai: ['default'] });
  assert.equal((await older.current.storage.get('app:shop')).key, 'k1a2b3c4d', 'an already-stamped app is refused, not switched to another key');
  assert.deepEqual([...cloudflare.seen.keyConfigs.keys()], ['cfg1']);
});

test('after good setup a 404 and other transient failures stay calm, including across restart', async t => {
  let time = Date.now();
  const { call, service, cloudflare, workspace, reopen } = await setup(t, { now: () => time });
  const warnings = t.mock.method(console, 'warn', () => {}), seen = cloudflare.seen;
  await fetch(await extraAuthorization(call, true));
  await until(async () => (await call('state', null, 'GET')).relay.state === 'ready');
  const disk = JSON.parse(await fs.readFile(path.join(workspace, 'config/plugins/agents/state.json'), 'utf8'));
  assert.equal(disk.relay.deployedAt, time);
  const read = async () => (await call('state', null, 'GET')).relay;
  seen.healthFailure = 404;
  const first = await read(), count = seen.healthReads;
  assert.equal(first.state, 'starting');
  assert.equal(first.problem, 'Cloudflare is starting the relay. This can take a few minutes.');
  assert.ok(first.address);
  assert.equal((await read()).state, 'starting'); assert.equal(seen.healthReads, count, 'reads share the probe timeout');
  seen.healthFailure = 0; time += first.retryAfterMs;
  assert.equal((await read()).state, 'ready', 'good → 404 → good');
  for (const status of [500, 408, 429, 503]) {
    seen.healthFailure = status; const next = await read();
    assert.equal(next.state, 'starting', String(status)); time += next.retryAfterMs;
  }
  seen.healthFailure = 0;
  for (const error of [new TypeError('Fixture DNS failure'), new DOMException('Fixture timeout', 'TimeoutError')]) {
    seen.healthFetchError = error; const next = await read();
    assert.equal(next.state, 'starting', error.name); time += next.retryAfterMs;
  }
  seen.healthFetchError = null;
  assert.match(warnings.mock.calls.map(call => call.arguments[0]).join('\n'), /HTTP 404/);
  await service.close(); seen.healthFailure = 404;
  const replacement = await reopen(); t.after(() => replacement.close());
  const again = async () => (await replacement.request('state/cloudflare', 'GET')).relay;
  const restarted = await again(); assert.equal(restarted.state, 'starting');
  seen.healthFailure = 0; time += restarted.retryAfterMs;
  assert.equal((await again()).state, 'ready');
  time = disk.relay.deployedAt + 5 * 60_000;
  seen.healthFailure = 404;
  const checking = await again(); assert.deepEqual([checking.state, checking.problem], ['checking', undefined]);
  time += checking.retryAfterMs;
  const failing = await again();
  assert.equal(failing.state, 'unreachable');
  assert.equal(failing.problem, 'The relay does not answer. XR Build keeps trying.');
  assert.ok(failing.retryAfterMs > checking.retryAfterMs);
  time += failing.retryAfterMs; seen.healthFailure = 0;
  assert.deepEqual([(await again()).state, (await again()).problem], ['ready', undefined]);
  seen.healthFailure = 401;
  const refused = await again();
  assert.equal(refused.state, 'unreachable', 'a permissions refusal is immediate');
  assert.match(refused.problem, /refused access/); assert.doesNotMatch(refused.problem, /401|Relay check refused/);
});

test('manual Devices refresh bypasses relay backoff, keeps devices on failure and accepts an empty list', async t => {
  const { call, cloudflare: { seen } } = await setup(t, { now: () => 1_000_000 });
  seen.devices = [{ id: 'fixture-device', name: 'Fixture Quest', state: 'approved' }];
  await fetch(await extraAuthorization(call, true));
  await until(async () => (await call('state', undefined, 'GET')).relay.state === 'ready');
  seen.healthFailure = 503;
  const deferred = await call('state', undefined, 'GET'), count = seen.healthReads;
  assert.equal(deferred.relay.state, 'starting');
  await call('state', undefined, 'GET'); assert.equal(seen.healthReads, count);
  const refused = await call('relay/refresh', {});
  assert.equal(seen.healthReads, count + 1, 'manual request bypassed backoff');
  assert.equal(refused.refreshProblem, 'Cloudflare could not be reached. Try again later.');
  assert.equal(refused.relay.devices[0].id, 'fixture-device');
  seen.healthFailure = 0; seen.devices = [];
  const entered = Promise.withResolvers(), release = Promise.withResolvers();
  seen.holdHealthRead = () => { entered.resolve(); return release.promise; };
  const first = call('relay/refresh', {});
  await entered.promise;
  const second = call('relay/refresh', {});
  try { await new Promise(resolve => setImmediate(resolve)); assert.equal(seen.healthReads, count + 2); }
  finally { release.resolve(); }
  for (const done of await Promise.all([first, second])) {
    assert.equal(done.refreshProblem, undefined);
    assert.deepEqual(done.relay.devices, []);
  }
  assert.equal(seen.healthReads, count + 2, 'overlapping explicit refreshes share one device read');
});

test('a successful update persists its time before checking the address and retries without uploading again', async t => {
  let time = Date.now(); const older = {};
  const { call, cloudflare, workspace } = await setup(t, { now: () => time, prepare: async context => {
    await withOlderRelay(t, older)(context); context.cloudflare.seen.propagating = true;
  } });
  const starting = (await call('state', null, 'GET')).relay;
  assert.equal(starting.state, 'starting');
  assert.equal(cloudflare.seen.uploads.length, 1);
  const { relay } = JSON.parse(await fs.readFile(path.join(workspace, 'config/plugins/agents/state.json'), 'utf8'));
  assert.equal(relay.deployedAt, time);
  time += starting.retryAfterMs; cloudflare.seen.propagating = false;
  assert.equal((await call('state', null, 'GET')).relay.state, 'ready');
  assert.equal(cloudflare.seen.uploads.length, 1);
});

test('when the update fails, Agents says why, an app that chose a named key is refused, and Provider default still syncs', async t => {
  const older = {};
  const { call, service, cloudflare } = await setup(t, { prepare: withOlderRelay(t, older), uploadRefused: true });
  await call('state', undefined, 'GET');
  const state = await call('state', undefined, 'GET');

  assert.equal(cloudflare.seen.uploads.length, 1, 'tried once per run');
  assert.equal(state.relay.state, 'ready');
  assert.match(state.relay.problem, /^The relay could not be updated: Cloudflare refused the request: Script upload refused/);
  assert.equal(await older.current.storage.get('keys'), undefined, 'the older relay has no key list');
  await assert.rejects(() => service.agents.relay.syncApp('shop', { ...SHOP, key: 'k1a2b3c4d' }), /older code that cannot use a chosen key/);
  assert.equal(await older.current.storage.get('app:shop'), undefined);
  await service.agents.relay.syncApp('shop', { ...SHOP, key: '' });
  assert.equal((await older.current.storage.get('app:shop')).model, 'gpt-4o-mini');
});
