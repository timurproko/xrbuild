import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { setTimeout as pause } from 'node:timers/promises';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { discoverPackagers, packagerFor, type Packager } from '../src/packagers.ts';
import { createServer } from '../src/server.ts';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import type { CheckRun, TestPrerequisites, TestState } from '../ui/shared/models/debug-tests.ts';
import { instantTestPackage, prepareDebugTest } from './helpers/debug-test-preparation.ts';

const PACKAGE = { check: 'headset-package', platform: 'headset', part: 'offline' };
type Runner = NonNullable<Parameters<typeof createServer>[0]['debugTestRunner']>;

/** A panel on a workspace whose only Android tool is the Android SDK's own adb, with no separate platform-tools record. */
async function panelWith(t: TestContext, runner?: Runner) {
  const workspace = await temporaryDirectory(t, { prefix: 'debug-prerequisites' });
  const config = path.join(workspace, 'config/plugins/platform-headset'), sdk = path.join(config, 'tools', 'android-sdk');
  await fs.mkdir(path.join(sdk, 'platform-tools'), { recursive: true });
  await fs.writeFile(path.join(sdk, 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb'), 'Not executed by this check');
  await fs.writeFile(path.join(config, 'installed.json'), JSON.stringify({ androidSdk: { path: sdk } }));
  const packagers = await discoverPackagers(REPO, workspace), found = packagerFor(packagers, 'headset');
  assert.ok(found?.packager.setupStatus, packagers.problems.join('; '));
  const app = createServer({ repo: REPO, workspace, diagnosticsDir: path.join(workspace, 'diagnostics'), port: await freePort(), debugTestPreparation: instantTestPackage(),
    ...(runner ? { debugTestRunner: runner } : {}) });
  app.panel.packagers = packagers;
  onTeardown(t, () => app.close());
  await new Promise<void>((resolve, reject) => app.server.once('error', reject).listen(app.port, '127.0.0.1', resolve));
  const post = async <T = { error?: string }>(route: string, body: object) => {
    const response = await fetch(`${app.url}api/debug/tests/${route}`, { method: 'POST', headers: { origin: new URL(app.url).origin, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return { status: response.status, json: await response.json() as T };
  };
  const listed = async (selection: object) => (await post<TestPrerequisites>('prerequisites', selection)).json;
  const state = async () => (await (await fetch(app.url + 'api/debug/tests')).json()) as TestState;
  const real = found.packager, status = real.setupStatus!.bind(real);
  /** Replaces the Headset packager's status and setup while keeping its other behaviour. */
  const packager = (change: Partial<Packager>) => { found.packager = { ...real, ...change }; };
  return { app, post, listed, state, status, packager, config };
}

async function until<T>(read: () => Promise<T | undefined>, what: string): Promise<T> {
  for (const end = Date.now() + 15000; Date.now() < end;) {
    const value = await read();
    if (value) return value;
    await pause(40);
  }
  assert.fail(what);
}

// Intent: what a test needs installed is listed under Prerequisites before Play, never in the test's window, and Play is
// refused until it is ready. The Android SDK's adb counts for platform-tools, as the Quest's Connected badge uses it.
test('a Debug Test lists what it needs installed and refuses Play until every item is ready', async t => {
  const { app, post, listed, state } = await panelWith(t);
  const items = await listed(PACKAGE);
  assert.deepEqual(items.items.map(item => [item.label, item.state]), [
    ['Java JDK', 'missing'], ['Android SDK', 'missing'], ['Gradle', 'missing'], ["Meta's Android Browser Helper", 'missing'], ['Packaging library', 'missing'],
    ['Android platform-tools (adb)', 'ready'], ['App signing identity', 'ready'], ['Test app package', 'missing'], ['Test app on the Quest', 'blocked'],
  ]);
  assert.equal(items.ready, false);
  assert.equal(items.items.find(item => item.id === 'library')?.detail, 'Install Java JDK, Android SDK and Gradle first', 'an item that needs another first says so');
  const refused = await post('start', { ...PACKAGE, app: 'bundled:ui-kit' });
  assert.deepEqual([refused.status, refused.json.error], [409, 'Java JDK is not ready. Install it under Prerequisites.']);
  assert.equal((await state()).active, null);
  assert.equal(app.panel.jobs.list().length, 0, 'nothing installs on its own');

  // Each headset test lists the adb the panel reaches the Quest through, the ones that open the app in XR Build Dev list
  // it too, with its own license; every test that opens an app lists its test copy, which needs the app chosen first.
  app.panel.headsetStatus = async () => ({ tools: true, quest: { name: 'Quest 3', transport: 'usb' }, reason: null, problem: false,
    runtime: { installed: false, termsUrl: 'https://example.com/meta-license' } });
  assert.deepEqual((await listed({ check: 'inputs', platform: 'headset', part: 'all' })).items, [{ id: 'platform-tools', label: 'Android platform-tools (adb)', state: 'ready' }, { id: 'app-copy', label: 'Test copy of the app', state: 'blocked', detail: 'Choose an app under Run first' }]);
  assert.deepEqual((await listed({ check: 'mode', platform: 'headset', part: 'all' })).items.map(item => [item.label, item.state, item.installable, item.termsUrl]), [
    ['Android platform-tools (adb)', 'ready', undefined, undefined], ['Test copy of the app', 'blocked', undefined, undefined], ['XR Build Dev on the Quest', 'missing', true, 'https://example.com/meta-license'],
  ]);
  // XR Build Dev that could not be checked offers no Install: its row names the reason and the fix, and holds Play.
  app.panel.headsetStatus = async () => ({ tools: true, quest: { name: 'Quest 3', transport: 'usb' }, reason: null, problem: false,
    runtime: { installed: false, termsUrl: 'https://example.com/meta-license', unverified: true, reason: 'XR Build Dev could not be checked: Java JDK is not installed' } });
  const unverified = await listed({ check: 'mode', platform: 'headset', part: 'all' }), runtime = unverified.items.find(item => item.id === 'xr-build-dev');
  assert.deepEqual([runtime?.state, runtime?.installable, runtime?.detail, unverified.ready],
    ['blocked', undefined, 'XR Build Dev could not be checked: Java JDK is not installed. Install what is missing under Headset setup', false]);
  assert.deepEqual((await listed({ check: 'webxr-hands', platform: 'headset', part: 'browser' })).items, [{ id: 'app-copy', label: 'Test copy of the app', state: 'blocked', detail: 'Choose an app under Run first' }]);
  assert.deepEqual((await listed({ check: 'launch', platform: 'desktop', part: 'all' })).items, [{ id: 'app-copy', label: 'Test copy of the app', state: 'blocked', detail: 'Choose an app under Run first' }]);
});

// Intent: an install that fails shows on its own row with a short reason and Retry, and Play stays refused.
test('a failed install stays on its Prerequisites row with a short reason', async t => {
  const { app, post, listed, status, packager } = await panelWith(t);
  packager({
    async setupStatus(options) {
      const read = await status(options);
      return { ...read, steps: read.steps?.map(step => step.id === 'library' ? { ...step, installable: true, termsUrl: 'https://example.com/library-license', detail: 'Bubblewrap core' } : step) };
    },
    async setup() {
      throw new Error("EPERM: operation not permitted, unlink 'C:\\Users\\someone\\.xrbuild\\config\\plugins\\platform-headset\\toolchain\\node_modules\\@resvg\\resvg-js-win32-x64-msvc\\resvgjs.win32-x64-msvc.node'\n    at async unlink");
    },
  });
  const library = { ...PACKAGE, step: 'library' };
  assert.equal((await post('install', { ...library, acceptTerms: false })).status, 409, 'nothing installs before its license is accepted');
  assert.equal(app.panel.jobs.list().length, 0);
  assert.equal((await post('install', { ...library, acceptTerms: true })).status, 202);
  const row = await until(async () => (await listed(PACKAGE)).items.find(item => item.id === 'library' && item.failed), 'the failure shows on its row');
  assert.deepEqual([row.state, row.failed], ['missing', "EPERM: operation not permitted, unlink 'resvgjs.win32-x64-msvc.node'"]);
  assert.equal((await post('start', { ...PACKAGE, app: 'bundled:ui-kit' })).status, 409);
});

// Intent: an item that goes missing between Play and its use ends the run with a short reason, never a retry question,
// whether the test checks it before use or fails while using it.
test('an item lost after Play ends the run with a short reason and no question', async t => {
  let jdk = true, lose: 'check' | 'use' = 'check';
  const { app, post, state, status, packager, config } = await panelWith(t, async (_run, io) => {
    jdk = false;
    if (lose === 'check') await io.prerequisites?.();
    throw new Error('Android command failed: install.');
  });
  packager({
    async setupStatus(options) {
      const read = await status(options);
      return { state: jdk ? 'ready' : 'setup-required', steps: read.steps?.map(step => ({ ...step, state: jdk || step.id !== 'jdk' ? 'ready' : 'missing' })) };
    },
  });
  await prepareDebugTest(app.url, { ...PACKAGE, app: 'bundled:ui-kit' });
  for (const way of ['check', 'use'] as const) {
    // The JDK is installed again, which an install records in Headset setup's config.
    jdk = true; lose = way;
    await fs.utimes(path.join(config, 'installed.json'), new Date(), new Date());
    const started = await post<CheckRun>('start', { ...PACKAGE, app: 'bundled:ui-kit' });
    assert.equal(started.status, 202, way);
    const ended = await until(async () => (await state()).history.find(run => run.id === started.json.id), `the run ends when the JDK goes missing at its ${way}`);
    assert.deepEqual([ended.outcome, ended.instruction], ['failed', 'Java JDK is no longer ready. See Prerequisites.'], way);
    assert.equal(ended.attempt, 1, 'no retry was offered');
  }
});
