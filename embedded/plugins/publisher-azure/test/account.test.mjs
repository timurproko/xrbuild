import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createCli, locateCli, toolError, failure, SignInNeeded } from '../src/cli.mjs';
import { createAccount, accountFromShow, MANAGEMENT_RESOURCE, STORAGE_RESOURCE } from '../src/account.mjs';
import { recordedCli, SUB } from './fakes.mjs';

const recorded = (name) => fs.readFile(new URL(`./recorded/${name}`, import.meta.url), 'utf8');
/** The real cli wrapper over a recorded tool: `run` answers with recorded output or fails with recorded error text. */
function cliOver(answers) {
  const calls = [];
  const run = async (tool, args, options) => {
    calls.push({ tool, args, env: options.env });
    const key = args.filter((a) => !['--output', 'json', 'none'].includes(a)).join(' ');
    const answer = answers[key];
    if (answer === undefined) throw Error(`unrecorded: ${key}`);
    if (answer.stderr) throw failure(answer.stderr, 1);
    return answer.stdout;
  };
  return { cli: createCli({ locate: () => ({ file: 'az', args: [] }), run, env: {} }), calls };
}

test('account status reads the recorded account show: name and subscription, never a token', async () => {
  const { cli, calls } = cliOver({ 'account show': { stdout: await recorded('account-show.json') }, [`account get-access-token --resource ${MANAGEMENT_RESOURCE}`]: { stdout: await recorded('get-access-token.json') } });
  assert.deepEqual(await createAccount(cli).status(), { state: 'signedIn', name: 'you@company.example', detail: 'Azure · XR Demo' });
  assert.deepEqual(calls[0].args, ['account', 'show', '--output', 'json']);
  assert.equal(calls[0].env.AZURE_CORE_OUTPUT, 'json');
  assert.equal(calls[0].env.AZURE_CORE_COLLECT_TELEMETRY, 'false');
  assert.deepEqual(accountFromShow({ user: { name: 'a\u0007b' } }), { state: 'signedIn', name: 'a b' });
  assert.deepEqual(accountFromShow({}), { state: 'signedOut' });
});

test('a recorded not-signed-in or expired answer reads as signed out; a missing tool as unavailable', async () => {
  for (const file of ['not-signed-in.stderr.txt', 'expired.stderr.txt']) {
    const { cli } = cliOver({ 'account show': { stderr: await recorded(file) } });
    assert.deepEqual(await createAccount(cli).status(), { state: 'signedOut' });
  }
  const missing = createAccount(createCli({ locate: () => null }));
  assert.equal((await missing.status()).state, 'unavailable');
  await assert.rejects(missing.token(MANAGEMENT_RESOURCE), /not installed/);
});

test('tokens come from the tool per call, for the two fixed resources only, and errors never carry a token', async () => {
  const { cli, calls } = cliOver({
    [`account get-access-token --resource ${MANAGEMENT_RESOURCE} --subscription ${SUB}`]: { stdout: await recorded('get-access-token.json') },
    [`account get-access-token --resource ${STORAGE_RESOURCE}`]: { stderr: await recorded('expired.stderr.txt') },
  });
  const account = createAccount(cli);
  assert.match(await account.token(MANAGEMENT_RESOURCE, SUB), /^eyJ/);
  await assert.rejects(account.token(STORAGE_RESOURCE), (error) => error instanceof SignInNeeded);
  await assert.rejects(account.token('https://evil.example/'), /Unknown Azure resource/);
  await assert.rejects(account.token(MANAGEMENT_RESOURCE, '--query'), /subscription ID is invalid/);
  assert.equal(calls.length, 2);
  const message = toolError(await recorded('failure.stderr.txt'), 1);
  assert.match(message, /AuthorizationFailed/);
  assert.doesNotMatch(message, /eyJ0eXAi/);
});

test('sign in runs the browser login with Cancel; sign out runs logout', async () => {
  const cli = recordedCli({ login: '[{"cloudName":"AzureCloud"}]\nA web browser has been opened.', logout: '' });
  const lines = [];
  const account = createAccount(cli);
  await account.signIn({ log: (l) => lines.push(l), signal: new AbortController().signal });
  assert.ok(lines.some((l) => /browser/.test(l)));
  assert.ok(!lines.some((l) => l.includes('cloudName')), 'JSON answers are not logged');
  const cancelled = new AbortController(); cancelled.abort();
  await assert.rejects(account.signIn({ log: () => {}, signal: cancelled.signal }), { name: 'AbortError' });
  await account.signOut({ log: (l) => lines.push(l) });
  assert.deepEqual(cli.calls, ['login', 'logout']);
});

test('the tool is located in its supported install location before PATH, and run without a shell', () => {
  const root = 'C:\\Program Files\\Microsoft SDKs\\Azure\\CLI2';
  const present = new Set([path.win32.join(root, 'python.exe'), path.win32.join(root, 'wbin', 'az.cmd')]);
  assert.deepEqual(locateCli({ platform: 'win32', env: { ProgramFiles: 'C:\\Program Files', Path: '' }, exists: (f) => present.has(f) }),
    { file: path.win32.join(root, 'python.exe'), args: ['-IBm', 'azure.cli'] });
  assert.equal(locateCli({ platform: 'win32', env: { ProgramFiles: 'C:\\Program Files', Path: 'C:\\x' }, exists: () => false }), null);
  assert.deepEqual(locateCli({ platform: 'darwin', env: { PATH: '' }, exists: (f) => f === '/opt/homebrew/bin/az' }), { file: '/opt/homebrew/bin/az', args: [] });
});

test('an expired refresh token reads as signed out, so Settings offers Sign in', async () => {
  const { cli } = cliOver({ 'account show': { stdout: await recorded('account-show.json') }, [`account get-access-token --resource ${MANAGEMENT_RESOURCE}`]: { stderr: await recorded('expired.stderr.txt') } });
  assert.deepEqual(await createAccount(cli).status(), { state: 'signedOut', problem: 'Your Azure sign-in expired. Sign in again.' });
});
