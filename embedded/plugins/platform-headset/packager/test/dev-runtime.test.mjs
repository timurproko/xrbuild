import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { signatureTools } from '../src/toolchain.mjs';
import { ANDROID_SDK } from '../src/install.mjs';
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
  assert.deepEqual(await runtime.identity(state), { packageId: PACKAGE_ID, fingerprint, version: 1 });
  assert.equal(loads, 1);
});

test('XR Build Dev stages the helper from the shared fetch\'s handle before Gradle runs', async t => {
  const root = await temporaryDirectory(t, { prefix: 'headset-runtime-build' });
  const work = path.join(root, 'work'), sdk = path.join(root, 'sdk'), file = path.join(root, 'helper.aar');
  await mkdir(work); await writeFile(file, 'helper bytes');
  const toolchain = { gradleCommand: path.join(root, 'gradle-missing'), sdkPath: sdk, jdkPath: root };
  await assert.rejects(buildRuntime({ root, work, helper: { file, sha256: '0'.repeat(64) }, toolchain, key: {}, signal: undefined }), /Could not build XR Build Dev offline/);
  assert.equal(await readFile(path.join(work, 'app/libs/androidbrowserhelper.aar'), 'utf8'), 'helper bytes');
});

test('the signature check needs only the JDK and the SDK, never the Packaging library', async t => {
  const root = await temporaryDirectory(t, { prefix: 'headset-signature-tools' });
  const core = path.join(root, 'core'), workspace = path.join(root, 'user'), sourceRoot = path.join(core, 'embedded/plugins/platform-headset');
  const config = path.join(workspace, 'config/plugins/platform-headset'), jdk = path.join(root, 'jdk'), sdk = path.join(root, 'sdk');
  await mkdir(config, { recursive: true }); await mkdir(sourceRoot, { recursive: true });
  // A half-installed library: the toolchain file is configured but the library it inventories is gone.
  await writeFile(path.join(config, 'toolchain.json'), JSON.stringify({ version: 1, files: [{ path: 'missing.js', sha256: '0'.repeat(64) }] }));
  const context = { core, workspace, plugin: { id: 'platform-headset', origin: 'bundled', sourceRoot }, config: { file: path.join(config, 'config.json'), values: { toolchainConfigured: true, toolchainFile: 'toolchain.json' } } };
  await assert.rejects(signatureTools(context), /Java JDK is not installed/);
  await mkdir(path.join(jdk, 'bin'), { recursive: true });
  await writeFile(path.join(jdk, 'bin', 'java'), ''); await writeFile(path.join(jdk, 'bin', 'java.exe'), '');
  await mkdir(path.join(sdk, 'platform-tools'), { recursive: true }); await mkdir(path.join(sdk, 'build-tools', ANDROID_SDK.buildTools), { recursive: true });
  await mkdir(path.join(sdk, 'platforms', ANDROID_SDK.platform), { recursive: true });
  for (const file of ['platform-tools/adb', 'platform-tools/adb.exe', `platforms/${ANDROID_SDK.platform}/android.jar`]) await writeFile(path.join(sdk, file), '');
  await writeFile(path.join(config, 'installed.json'), JSON.stringify({ jdk: { path: jdk }, androidSdk: { path: sdk } }));
  assert.deepEqual(await signatureTools(context), { jdkPath: jdk, sdkPath: sdk });

  let loads = 0, inspected;
  const runtime = developmentRuntime(async () => { loads++; throw Error('Headset toolchain inventory is incomplete'); },
    { signatureTools: () => signatureTools(context), inspect: async (file, tools) => { inspected = tools; return fingerprint; } });
  assert.equal(await runtime.inspect('installed.apk'), fingerprint);
  assert.deepEqual(inspected, { jdkPath: jdk, sdkPath: sdk });
  assert.equal(loads, 0);
});
