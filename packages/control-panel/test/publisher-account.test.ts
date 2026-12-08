import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { REPO } from '../src/env.ts';
import { EventHub } from '../src/http.ts';
import { Panel } from '../src/panel.ts';
import { discoverPublishers, normalizeAccountStatus, normalizeSetupStatus, publisherUnconfigured } from '../src/publishers.ts';

async function workspace(t: TestContext) {
  await fs.mkdir(path.join(REPO, '.artifacts'), { recursive: true });
  const root = await fs.mkdtemp(path.join(REPO, '.artifacts/publisher-account-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.mkdir(path.join(root, 'projects'), { recursive: true });
  return root;
}
/** One workspace publisher plugin; `body` is the rest of the publisher object literal. Shared fake state lives on globalThis. */
async function plugin(root: string, name: string, body: string) {
  const dir = path.join(root, 'plugins', name);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'xrb-plugin.json'), JSON.stringify({ title: name, type: 'publisher', version: '0.1.0' }));
  await fs.writeFile(path.join(dir, 'package.json'), JSON.stringify({ name, xrBuild: { publisher: './p.mjs' } }));
  await fs.writeFile(path.join(dir, 'p.mjs'), `const fake = globalThis.__publisherFake ??= {};
export const publisher = { name: '${name}', label: '${name}', origin: 'https://site.example', validate() { return []; }, async status() { return { state: 'unpublished', selectedUrl: '' }; },
  async publish() { return {}; }, async unpublish() { return {}; }, ${body} };`);
}
const fake = () => (globalThis as unknown as { __publisherFake: Record<string, unknown> }).__publisherFake ??= {};
const ACCOUNT = `account: { async status() { return fake.account ?? { state: 'signedOut' }; },
  async signIn({ log, signal }) { log('waiting for the browser'); if (fake.signInHangs) await new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted')))); fake.account = { state: 'signedIn', name: 'you@company.example' }; },
  async signOut() { fake.account = { state: 'signedOut' }; } }`;
const SETUP = `async setupStatus() { fake.statusCalls = (fake.statusCalls ?? 0) + 1; return fake.setup ?? { state: 'setup-required', reason: 'Install the tool' }; },
  async setup({ log }) { log('installing'); fake.setupCalls = (fake.setupCalls ?? 0) + 1; if (fake.installWorks) fake.setup = { state: 'ready' }; }`;

const named = (panel: Panel, name: string) => panel.publishers.found.find(item => item.publisher.name === name);
async function settled(panel: Panel, id: number) {
  for (let i = 0; i < 400; i++) {
    const job = panel.jobs.get(id)!;
    if (['done', 'failed', 'cancelled'].includes(job.state)) return job;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  throw new Error('job did not end');
}

test('account and setup status are reduced to bounded documented fields', () => {
  assert.deepEqual(normalizeAccountStatus({ state: 'signedIn', name: 'you@company.example', token: 'secret' }), { state: 'signedIn', name: 'you@company.example' });
  assert.equal(normalizeAccountStatus({ state: 'signedIn' }).state, 'unavailable', 'signed in needs a name');
  assert.equal(normalizeAccountStatus({ state: 'elsewhere' }).state, 'unavailable');
  assert.equal(normalizeAccountStatus({ state: 'signedOut', problem: 'a\nb' }).problem, undefined, 'control characters are dropped');
  assert.deepEqual(normalizeSetupStatus({ state: 'blocked', reason: 'No package manager' }), { state: 'blocked', reason: 'No package manager' });
  assert.equal(normalizeSetupStatus(null).state, 'blocked');
  assert.deepEqual(normalizeSetupStatus({ state: 'setup-required', reason: 'Website hosting is off.', action: 'Enable website hosting' }), { state: 'setup-required', reason: 'Website hosting is off.', action: 'Enable website hosting' });
  assert.equal(normalizeSetupStatus({ state: 'ready', action: 'Enable' }).action, undefined, 'an action only while setup is required');
});

test('discovery accepts a complete account, rejects an incomplete one and leaves publishers without one unchanged', async t => {
  const root = await workspace(t);
  fake().account = { state: 'signedIn', name: 'you@company.example' };
  await plugin(root, 'complete', ACCOUNT);
  await plugin(root, 'nosignout', `account: { async status() { return { state: 'signedOut' }; }, async signIn() {} }`);
  await plugin(root, 'halfsetup', `async setupStatus() { return { state: 'ready' }; }`);
  await plugin(root, 'plain', '');
  const found = await discoverPublishers(root);
  assert.deepEqual(found.found.map(item => item.publisher.name).sort(), ['complete', 'plain']);
  assert.ok(found.problems.some(problem => /nosignout: account capability is incomplete: missing signOut/.test(problem)), found.problems.join('\n'));
  assert.ok(found.problems.some(problem => /halfsetup: setup needs both setupStatus and setup/.test(problem)));
  const complete = found.found.find(item => item.publisher.name === 'complete')!, plain = found.found.find(item => item.publisher.name === 'plain')!;
  assert.deepEqual(complete.account, { state: 'signedIn', name: 'you@company.example' });
  assert.equal(publisherUnconfigured(complete.publisher), null);
  assert.equal(plain.account, undefined);
  assert.equal(plain.setup, undefined);
  assert.equal(publisherUnconfigured(plain.publisher), null);
});

test('a signed-out publisher or a missing prerequisite is not configured, with what to do', async t => {
  const root = await workspace(t);
  Object.assign(fake(), { account: { state: 'signedOut' }, setup: undefined, statusCalls: 0 });
  await plugin(root, 'signedout', ACCOUNT);
  await plugin(root, 'missingtool', `${SETUP}, ${ACCOUNT.replace('fake.account ??', 'fake.toolAccount ??')}`);
  const found = (await discoverPublishers(root)).found;
  const signedOut = found.find(item => item.publisher.name === 'signedout')!, missing = found.find(item => item.publisher.name === 'missingtool')!;
  assert.equal(publisherUnconfigured(signedOut.publisher), 'Sign in to signedout in Settings to publish here.');
  assert.equal(publisherUnconfigured(missing.publisher), 'Install the tool');
  assert.deepEqual(missing.setup, { state: 'setup-required', reason: 'Install the tool' });
  assert.equal(missing.account?.state, 'signedOut', 'the account is read too; Settings shows Install first');
  // The readiness wrapper keeps the plugin's own methods working.
  assert.equal((await signedOut.publisher.status({ id: 'x', slug: 'x' })).state, 'unpublished');
});

test('Install runs as a job, succeeds only when the prerequisite then reports ready, and re-reads the publisher', async t => {
  const root = await workspace(t);
  Object.assign(fake(), { setup: undefined, installWorks: false, setupCalls: 0, account: { state: 'signedOut' } });
  await plugin(root, 'tool', `${SETUP}, ${ACCOUNT}`);
  const panel = new Panel(REPO, root, new EventHub());
  await panel.loadPublishers();
  const key = named(panel, 'tool')!.plugin!.key;
  // The installer "succeeds" but the tool is still missing: the job fails and Install stays available.
  const failed = await settled(panel, (await panel.publisherSetup(key, 'tool')).id);
  assert.equal(failed.state, 'failed');
  assert.match(failed.error ?? '', /Install the tool/);
  assert.ok(failed.lines.some(line => /installing/.test(line)), 'the log is kept');
  assert.equal(fake().setupCalls, 1);
  fake().installWorks = true;
  const done = await settled(panel, (await panel.publisherSetup(key, 'tool')).id);
  assert.equal(done.state, 'done');
  for (let i = 0; i < 200 && named(panel, 'tool')?.setup?.state !== 'ready'; i++) await new Promise(resolve => setTimeout(resolve, 10));
  assert.deepEqual(named(panel, 'tool')!.setup, { state: 'ready' }, 'publishers are discovered again after the job');
  assert.deepEqual(named(panel, 'tool')!.account, { state: 'signedOut' }, 'and the account row now offers Sign in');
  await assert.rejects(panel.publisherSetup(key, 'tool'), /already installed/);
});

test('Sign in and Sign out run as jobs; a cancelled sign-in leaves the publisher signed out', async t => {
  const root = await workspace(t);
  Object.assign(fake(), { account: { state: 'signedOut' }, signInHangs: true });
  await plugin(root, 'cloud', ACCOUNT);
  const panel = new Panel(REPO, root, new EventHub());
  await panel.loadPublishers();
  const key = named(panel, 'cloud')!.plugin!.key;
  assert.equal(publisherUnconfigured(named(panel, 'cloud')!.publisher), 'Sign in to cloud in Settings to publish here.');
  const hanging = await panel.publisherAccountAction(key, 'cloud', 'sign-in');
  await new Promise(resolve => setTimeout(resolve, 30));
  panel.jobs.cancel(hanging.id);
  assert.equal((await settled(panel, hanging.id)).state, 'cancelled');
  assert.deepEqual(fake().account, { state: 'signedOut' });
  fake().signInHangs = false;
  const signIn = await settled(panel, (await panel.publisherAccountAction(key, 'cloud', 'sign-in')).id);
  assert.equal(signIn.state, 'done', signIn.error ?? '');
  for (let i = 0; i < 200 && named(panel, 'cloud')?.account?.state !== 'signedIn'; i++) await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(publisherUnconfigured(named(panel, 'cloud')!.publisher), null, 'signed in: configured without a restart');
  const plugins = await panel.managedPlugins();
  const row = (plugins.find(item => item.key === key) as { destinationStatus: Record<string, unknown> }).destinationStatus[''];
  assert.deepEqual(row, { configured: true, origin: 'https://site.example', publisher: 'cloud', account: { state: 'signedIn', name: 'you@company.example' } });
  const signOut = await settled(panel, (await panel.publisherAccountAction(key, 'cloud', 'sign-out')).id);
  assert.equal(signOut.state, 'done');
  await assert.rejects(panel.publisherAccountAction(key, 'missing', 'sign-in'), /no available publisher missing/);
});

test('Sign out works while a later setup step is pending; Sign in still waits for setup', async t => {
  const root = await workspace(t);
  Object.assign(fake(), { account: { state: 'signedIn', name: 'you@company.example' }, setup: { state: 'setup-required', reason: 'Website hosting is off.', action: 'Enable website hosting' }, signInHangs: false });
  t.after(() => { delete fake().setup; });
  await plugin(root, 'hosting', `${ACCOUNT}, ${SETUP}`);
  const panel = new Panel(REPO, root, new EventHub());
  await panel.loadPublishers();
  const key = named(panel, 'hosting')!.plugin!.key;
  assert.equal(named(panel, 'hosting')!.setup?.action, 'Enable website hosting');
  const signOut = await settled(panel, (await panel.publisherAccountAction(key, 'hosting', 'sign-out')).id);
  assert.equal(signOut.state, 'done', signOut.error ?? '');
  assert.deepEqual(fake().account, { state: 'signedOut' });
  await assert.rejects(panel.publisherAccountAction(key, 'hosting', 'sign-in'), /Website hosting is off/);
});
