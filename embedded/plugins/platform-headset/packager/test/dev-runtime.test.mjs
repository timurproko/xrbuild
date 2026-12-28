import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { buildRuntime, developmentRuntime, META_HELPER, PACKAGE_ID, runtimeProject } from '../src/dev-runtime.mjs';

if (!process.env.XRB_PLUGIN_API) throw new Error('Tests require XRB_PLUGIN_API');
const { temporaryDirectory } = await import(pathToFileURL(createRequire(process.env.XRB_PLUGIN_API).resolve('@xr-build/plugin-api/testing-temp')).href);
const fingerprint = Array(32).fill('09').join(':');
test('the launcher accepts only the owned localhost Run and never opens a browser fallback', () => {
  const files = runtimeProject();
  const manifest = files['app/src/main/AndroidManifest.xml'];
  assert.match(manifest, /horizonos\.pwa\.APP_MODE" android:value="immersive"/);
  assert.match(manifest, /com\.oculus\.intent\.category\.VR/);
  assert.match(manifest, /http:\/\/localhost:8444\//);
  assert.doesNotMatch(manifest, /asset_statements|https:|<service\b/);
  const launcher = Object.entries(files).find(([name]) => name.endsWith('LauncherActivity.java'))[1];
  assert.match(launcher, /extends com\.meta\.androidbrowserhelper\.trusted\.LauncherActivity/);
  assert.match(launcher, /"localhost:8444"\.equals\(url\.getEncodedAuthority\(\)\)/);
  assert.match(launcher, /app-immersive-run/);
  assert.match(launcher, /getFallbackStrategy[\s\S]*-> reject/);
  assert.match(META_HELPER.sha256, /^[a-f0-9]{64}$/);
});

test('read-only status does not need the toolchain; no prepare without this user accepting the licence', async t => {
  const root = await temporaryDirectory(t, { prefix: 'headset-runtime' });
  const state = path.join(root, 'runtime');
  let loads = 0;
  const runtime = developmentRuntime(async () => { loads++; throw Error('Toolchain missing'); });
  assert.equal(await runtime.identity(state), null);
  await assert.rejects(runtime.prepare(state, { acceptTerms: false }), /Accept the Meta/);
  assert.equal(loads, 0);
  await assert.rejects(runtime.prepare(state, { acceptTerms: true }), /Complete the Headset Build toolchain.*still Run in Meta Browser/);
  assert.equal(loads, 1);
  await mkdir(state);
  await writeFile(path.join(state, 'runtime.json'), JSON.stringify({ packageId: PACKAGE_ID, version: 1, fingerprint, apk: 'must-not-be-exposed' }));
  assert.deepEqual(await runtime.identity(state), { packageId: PACKAGE_ID, fingerprint });
  assert.equal(loads, 1);
});

// Source: XR Build Dev shares Setup's helper download, which returns a handle {file, sha256}; it must stage that handle's file.
test('XR Build Dev stages the helper from the shared fetch\'s handle before Gradle runs', async t => {
  const root = await temporaryDirectory(t, { prefix: 'headset-runtime-build' });
  const work = path.join(root, 'work'), sdk = path.join(root, 'sdk'), file = path.join(root, 'helper.aar');
  await mkdir(work); await writeFile(file, 'helper bytes');
  const toolchain = { gradleCommand: path.join(root, 'gradle-missing'), sdkPath: sdk, jdkPath: root };
  await assert.rejects(buildRuntime({ root, work, helper: { file, sha256: '0'.repeat(64) }, toolchain, key: {}, signal: undefined }), /Could not build XR Build Dev offline/);
  assert.equal(await readFile(path.join(work, 'app/libs/androidbrowserhelper.aar'), 'utf8'), 'helper bytes');
});
