import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createPublisher, createConfigChoices } from '../src/service.mjs';
import { installPlan } from '../src/install.mjs';
import { createManagement, allowsBlobWrite, parseAccountId } from '../src/management.mjs';
import { createAccount } from '../src/account.mjs';
import { recordedCli, fakeAzure, memoryStorage, signedInAnswers, SUB, ACCOUNT_ID, WEB } from './fakes.mjs';

const manifest = JSON.parse(await fs.readFile(new URL('../xrb-plugin.json', import.meta.url), 'utf8'));
const pkg = JSON.parse(await fs.readFile(new URL('../package.json', import.meta.url), 'utf8'));
const context = (values = {}) => ({ config: { values: { subscription: '', storageAccount: '', publicOrigin: '', routePrefix: 'apps', verifyTimeoutMs: 5000, ...values } } });
const chosen = { subscription: SUB, storageAccount: ACCOUNT_ID };
const fakeInstaller = (cli) => { const runs = []; return { runs, installPlan: () => ({ plan: { file: 'winget.exe', args: ['install'], name: 'Windows Package Manager' } }), runInstall: async (plan, { log }) => { runs.push(plan); log('Successfully installed'); cli.state.installed = true; } }; };

test('the plugin starts off, the publisher follows its switch, ships no destination and declares its choices', () => {
  // No separate switch: enabling the plugin enables the publisher, disabling it disables the publisher.
  assert.deepEqual(pkg.xrBuild.publishers, [{ module: './src/service.mjs' }]);
  assert.equal(manifest.settings, undefined);
  assert.equal(manifest.enabledByDefault, false, 'the plugin, and with it the publisher, starts off');
  // Asked for (captain): the description is one short sentence, without the publish-is-public notice.
  assert.doesNotMatch(manifest.description, /Everything published is public/);
  const field = (key) => manifest.config.find((f) => f.key === key);
  assert.equal(field('subscription').type, 'choice');
  assert.deepEqual(field('storageAccount').dependsOn, ['subscription']);
  for (const f of manifest.config) { assert.equal(f.shownWhen, undefined); if (f.type === 'choice' || f.key === 'publicOrigin') assert.equal(f.default, ''); }
});

test('without the tool, setup is required, nothing is installed until Install, and Install succeeds only when the tool is found', async () => {
  const cli = recordedCli(signedInAnswers, { installed: false });
  const installer = fakeInstaller(cli);
  const publisher = await createPublisher(context(chosen), { cli, ...installer, fetch: fakeAzure().fetch });
  assert.equal(publisher.configured, false);
  const setup = await publisher.setupStatus();
  assert.equal(setup.state, 'setup-required');
  assert.match(setup.reason, /Windows Package Manager/);
  assert.equal(setup.action, undefined, 'the button says Install');
  assert.equal((await publisher.account.status()).state, 'unavailable');
  assert.deepEqual(installer.runs, [], 'nothing installs on discovery or status');
  assert.deepEqual(cli.calls, [], 'the tool is not asked while it is missing');
  const lines = [];
  await publisher.setup({ log: (l) => lines.push(l), signal: new AbortController().signal });
  assert.equal(installer.runs.length, 1);
  assert.equal((await publisher.setupStatus()).state, 'ready');
  assert.equal((await publisher.account.status()).state, 'signedIn');

  const stillMissing = recordedCli(signedInAnswers, { installed: false });
  const broken = await createPublisher(context(), { cli: stillMissing, installPlan: installer.installPlan, runInstall: async () => {} });
  await assert.rejects(broken.setup({ log: () => {}, signal: new AbortController().signal }), /not found after installing/);
});

test('the package manager plan is fixed; without one setup is blocked with the reason', async () => {
  const win = installPlan({ platform: 'win32', env: { LOCALAPPDATA: 'C:\\Users\\u\\AppData\\Local' }, exists: () => true });
  assert.equal(win.plan.file, path.win32.join('C:\\Users\\u\\AppData\\Local', 'Microsoft', 'WindowsApps', 'winget.exe'));
  assert.deepEqual(win.plan.args, ['install', '--exact', '--id', 'Microsoft.AzureCLI', '--source', 'winget', '--silent', '--accept-package-agreements', '--accept-source-agreements', '--disable-interactivity']);
  assert.equal(installPlan({ platform: 'win32', env: { LOCALAPPDATA: 'C:\\x' }, exists: () => false }).plan, null);
  assert.deepEqual(installPlan({ platform: 'darwin', env: {}, exists: (f) => f === '/opt/homebrew/bin/brew' }).plan.args, ['install', 'azure-cli']);
  assert.equal(installPlan({ platform: 'linux', env: {}, exists: () => true }).plan, null);
  const cli = recordedCli(signedInAnswers, { installed: false });
  const publisher = await createPublisher(context(), { cli, installPlan: () => ({ plan: null, reason: 'winget is not available' }) });
  assert.deepEqual(await publisher.setupStatus(), { state: 'blocked', reason: 'winget is not available' });
  await assert.rejects(publisher.setup({ log: () => {}, signal: new AbortController().signal }), /winget is not available/);
});

test('signed out, or nothing chosen yet, the destination is not configured and says what to do', async () => {
  // A signed-out tool answers account show with SignInNeeded.
  const { SignInNeeded } = await import('../src/cli.mjs');
  const out = recordedCli({ 'account show': new SignInNeeded('Sign in to Azure in Settings to publish here.') });
  const a = await createPublisher(context(chosen), { cli: out, fetch: fakeAzure().fetch });
  assert.equal(a.configured, false);
  assert.match(a.configurationProblem, /Sign in to Azure/);
  assert.deepEqual(await a.account.status(), { state: 'signedOut' });
  const b = await createPublisher(context(), { cli: recordedCli(signedInAnswers), fetch: fakeAzure().fetch });
  assert.match(b.configurationProblem, /Choose a subscription and a storage account/);
});

test('a chosen account with hosting on and write access is configured at its website endpoint, or the public address', async () => {
  const azure = fakeAzure();
  const publisher = await createPublisher(context(chosen), { cli: recordedCli(signedInAnswers), fetch: azure.fetch, storage: memoryStorage() });
  assert.notEqual(publisher.configured, false);
  assert.equal(publisher.origin, WEB);
  assert.equal(publisher.name, 'azure');
  assert.equal(typeof publisher.releases.activate, 'function');
  assert.ok(!azure.requests.some((r) => r.startsWith('PUT')), 'nothing is changed on discovery');
  const custom = await createPublisher(context({ ...chosen, publicOrigin: 'https://apps.example' }), { cli: recordedCli(signedInAnswers), fetch: azure.fetch, storage: memoryStorage() });
  assert.equal(custom.origin, 'https://apps.example');
  const bad = await createPublisher(context({ ...chosen, publicOrigin: 'http://apps.example/x' }), { cli: recordedCli(signedInAnswers), fetch: azure.fetch });
  assert.match(bad.configurationProblem, /plain HTTPS address/);
});

test('hosting off is a named setup step that enables it only when chosen; a missing data role names the role', async () => {
  const azure = fakeAzure({ website: false });
  const publisher = await createPublisher(context(chosen), { cli: recordedCli(signedInAnswers), fetch: azure.fetch, storage: memoryStorage() });
  assert.equal(publisher.configured, false);
  assert.deepEqual(await publisher.setupStatus(), { state: 'setup-required', reason: 'Static website hosting is off for xrdemoapps. Enable it to publish here; everything published is public.', action: 'Enable website hosting' });
  assert.equal(azure.state.website, false);
  await publisher.setup({ log: () => {}, signal: new AbortController().signal });
  assert.equal(azure.state.website, true);
  assert.equal((await publisher.setupStatus()).state, 'ready');

  const noRole = await createPublisher(context(chosen), { cli: recordedCli(signedInAnswers), fetch: fakeAzure({ dataActions: [] }).fetch });
  assert.match(noRole.configurationProblem, /Storage Blob Data Contributor/);
  assert.equal((await noRole.setupStatus()).state, 'ready', 'a role is requested from an administrator, not installed');
  assert.equal(allowsBlobWrite({ value: [{ dataActions: ['*'], notDataActions: ['Microsoft.Storage/storageAccounts/blobServices/containers/blobs/write'] }] }), false);
  assert.equal(allowsBlobWrite({ value: [{ dataActions: ['Microsoft.Storage/storageAccounts/blobServices/containers/blobs/write'] }] }), true);
  const expired = await createPublisher(context(chosen), { cli: recordedCli(signedInAnswers), fetch: fakeAzure({ expired: true }).fetch });
  assert.match(expired.configurationProblem, /sign-in expired/);
});

test('choices list enabled subscriptions, then the static-website-capable accounts of the chosen one', async () => {
  const choices = createConfigChoices({ cli: recordedCli(signedInAnswers), fetch: fakeAzure().fetch });
  assert.deepEqual(await choices({}, 'subscription', {}), { options: [{ value: SUB, label: 'XR Demo', detail: SUB }] });
  assert.deepEqual(await choices({}, 'storageAccount', { subscription: SUB }), { options: [{ value: ACCOUNT_ID, label: 'xrdemoapps', detail: 'westeurope · xr-apps' }] });
  assert.deepEqual(await choices({}, 'storageAccount', {}), { options: [], problem: 'Choose a subscription first.' });
  assert.deepEqual(await choices({}, 'publicOrigin', {}), { options: [] });
  const { SignInNeeded } = await import('../src/cli.mjs');
  const signedOut = createConfigChoices({ cli: recordedCli({ 'account show': new SignInNeeded('x') }) });
  assert.match((await signedOut({}, 'subscription', {})).problem, /Sign in to Azure above/);
  const missing = createConfigChoices({ cli: recordedCli({}, { installed: false }) });
  assert.match((await missing({}, 'subscription', {})).problem, /Install the Azure command-line tool/);
  assert.equal(parseAccountId('/subscriptions/x/resourceGroups/a/providers/Microsoft.Storage/storageAccounts/b'), null);
  await assert.rejects(createManagement(createAccount(recordedCli(signedInAnswers)), { fetch: fakeAzure().fetch }).storageAccounts('../x'), /subscription/);
});
