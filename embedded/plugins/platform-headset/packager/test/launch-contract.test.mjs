import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { buildApk, embeddedPort, twaManifestData, useEmbeddedLauncher, useMetaLauncher } from '../src/mobile-build.mjs';
import { launcherRoute } from '../src/packager.mjs';
import { writeGeneratedProject, writeHelper } from './generated-project.mjs';
import { versionCode } from '../src/identity.mjs';
if (!process.env.XRB_PLUGIN_API) throw new Error('Tests require XRB_PLUGIN_API');
const { temporaryDirectory } = await import(pathToFileURL(createRequire(process.env.XRB_PLUGIN_API).resolve('@xr-build/plugin-api/testing-temp')).href);

test('headset-generated start URLs request the runtime XR-entry contract', () => {
  const manifest = twaManifestData({ packageId: 'com.example.app', host: 'example.test', scopePath: '/apps/demo/', title: 'Demo', version: '1.0.0', versionCode: 10000, keystore: 'existing', alias: 'mobile', iconUrl: 'https://example.test/icon.png' });
  assert.equal(manifest.startUrl, '/apps/demo/?app-xr=enter');
});

// The Online launch as it is on main: the canonical HTTPS route, opened by the packaging library's own generated
// launcher (its browser-helper activity, which opens the page in the browser's WebXR tab in its own task). These
// pin what xr-build hands that generator; the last test pins the Android project the real generator makes from it.
test('the online launcher manifest is main\'s: canonical HTTPS scope, XR-entry start, browser fallback, no notifications', () => {
  const route = launcherRoute('https://example.test/apps/demo');
  assert.deepEqual(route, { url: 'https://example.test/apps/demo/', host: 'example.test', scopePath: '/apps/demo/' });
  const manifest = twaManifestData({ packageId: 'com.example.app', host: route.host, scopePath: route.scopePath, title: 'A long app title', version: '1.2.3', versionCode: 10203, keystore: 'k', alias: 'a', iconUrl: 'http://127.0.0.1:1/icon.png' }, { minSdkVersion: 24 });
  assert.deepEqual(manifest, {
    minSdkVersion: 24, packageId: 'com.example.app', host: 'example.test', name: 'A long app title', launcherName: 'A long app t', display: 'standalone',
    themeColor: '#000000', navigationColor: '#000000', backgroundColor: '#000000', enableNotifications: false, startUrl: '/apps/demo/?app-xr=enter',
    iconUrl: 'http://127.0.0.1:1/icon.png', splashScreenFadeOutDuration: 300, signingKey: { path: 'k', alias: 'a' }, appVersion: '1.2.3', appVersionCode: 10203,
    shortcuts: [], generatorApp: 'xr-build', fallbackType: 'customtabs', features: {}, fullScopeUrl: 'https://example.test/apps/demo/', orientation: 'landscape', fingerprints: [],
  });
  for (const bad of ['http://example.test/apps/demo/', 'https://example.test/apps/demo/?x=1', 'https://example.test/apps/demo/#a', 'https://u:p@example.test/', 'https://localhost:1/%2e/'])
    assert.throws(() => launcherRoute(bad), /clean HTTPS route/, bad);
});

test('every build generates the project only through the library\'s online generator, with no launcher of its own', async t => {
  const root = await temporaryDirectory(t, { prefix: 'launch' });
  const generated = [];
  const library = {
    JdkHelper: class {}, AndroidSdkTools: { async create() { return { checkBuildTools: async () => true, zipalign: async () => { throw Error('stop after generation'); } }; } },
    TwaManifest: class { constructor(data) { this.data = data; } toJson() { return this.data; } },
    TwaGenerator: class { async createTwaProject(dir, manifest) { generated.push(manifest.data); await writeGeneratedProject(dir, 'com.example.app'); } },
  };
  const assets = { source: { root, files: {} } };
  await assert.rejects(buildApk({ projectDir: path.join(root, 'mobile'), packageId: 'com.example.app', title: 'Demo', host: 'example.test', scopePath: '/apps/demo/', iconUrl: 'http://127.0.0.1:1/icon.png', version: '1.0.0', versionCode: 10000, keystore: 'k', alias: 'a', password: 'test-only-secret', assets, metaHelper: await writeHelper(root), log() {} },
    { library, jdkPath: root, sdkPath: root, gradleCommand: process.execPath, manifestOptions: {} }, async (_command, dir) => {
      await fs.mkdir(path.join(dir, 'app/build/outputs/apk/release'), { recursive: true }); await fs.writeFile(path.join(dir, 'app/build/outputs/apk/release/app-release-unsigned.apk'), 'apk');
    }), /stop after generation/);
  assert.equal(generated.length, 1);
  assert.equal(generated[0].startUrl, '/apps/demo/?app-xr=enter');
  assert.equal(generated[0].fullScopeUrl, 'https://example.test/apps/demo/');
  // Only the generator's project, Meta's helper and xr-build's manifest record: no hand-written Android manifest, activity or template.
  assert.deepEqual((await fs.readdir(path.join(root, 'mobile'))).sort(), ['app', 'twa-manifest.json']);
  assert.deepEqual(await fs.readdir(path.join(root, 'mobile/app')).then(names => names.sort()), ['build', 'build.gradle', 'libs', 'src']);
});

// The pinned packaging library (toolchain/package-lock.json), installed with `npm ci --ignore-scripts` into a folder
// named by XRB_TEST_BUBBLEWRAP. Real TwaManifest/TwaGenerator, templates and icon generation; only the SDK preflight is
// replaced and the run stops before Gradle, so no JDK, SDK, device or network is used.
const generatorDir = process.env.XRB_TEST_BUBBLEWRAP;
const skip = !generatorDir && 'set XRB_TEST_BUBBLEWRAP to a folder with the pinned toolchain installed';
async function generate(t, version) {
  const require = createRequire(path.join(generatorDir, 'package.json'));
  const real = require('@bubblewrap/core'), { PNG } = require('pngjs');
  assert.equal(require('@bubblewrap/core/package.json').version, JSON.parse(await fs.readFile(new URL('../toolchain/package.json', import.meta.url), 'utf8')).dependencies['@bubblewrap/core']);
  const image = new PNG({ width: 64, height: 64 }); image.data.fill(255);
  const png = PNG.sync.write(image);
  const server = http.createServer((req, res) => { res.writeHead(req.url === '/icon.png' ? 200 : 404, { 'content-type': 'image/png' }); res.end(req.url === '/icon.png' ? png : undefined); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
  const root = await temporaryDirectory(t, { prefix: 'launch-real' });
  const library = { ...real, JdkHelper: class {}, AndroidSdkTools: { async create() { return { checkBuildTools: async () => true }; } } };
  const stopped = Error('stop before native compilation');
  const project = path.join(root, 'mobile'), helper = await writeHelper(root);
  await assert.rejects(buildApk({ projectDir: project, cacheDir: path.join(root, 'cache'), packageId: 'com.example.review', title: 'Review app', host: 'example.test', scopePath: '/apps/review/',
    iconUrl: `http://127.0.0.1:${server.address().port}/icon.png`, version, versionCode: versionCode(version), keystore: path.join(root, 'existing.keystore'), alias: 'mobile', password: 'test-only-not-a-real-key',
    metaHelper: helper, assets: { source: { root, files: {} } }, log() {} }, { library, jdkPath: root, sdkPath: root, gradleCommand: 'not-invoked', manifestOptions: { minSdkVersion: 24 } }, async () => { throw stopped; }), /stop before native compilation/);
  const text = async file => (await fs.readFile(path.join(project, file), 'utf8')).replaceAll('\r\n', '\n');
  return { project, helper, text, manifest: await text('app/src/main/AndroidManifest.xml'), launcher: await text('app/src/main/java/com/example/review/LauncherActivity.java') };
}

// Source: the captain's goal for packaged apps: Meta's helper with FocusActivity, horizonos.pwa.APP_MODE immersive and the
// VR launcher category, so Meta's browser opens the published page in its immersive WebXR tab instead of flat.
test('the real generator\'s launcher is switched to Meta\'s helper, immersive mode and the VR launcher category', { skip }, async t => {
  const { project, helper, text, manifest, launcher } = await generate(t, '1.2.3');
  assert.match(launcher, /public class LauncherActivity\s+extends com\.meta\.androidbrowserhelper\.trusted\.LauncherActivity \{/);
  assert.doesNotMatch(launcher, /FLAG_ACTIVITY|startActivity\(|Intent\(/);
  assert.doesNotMatch(manifest + launcher + await text('app/src/main/java/com/example/review/DelegationService.java'), /com\.google\.androidbrowserhelper/);
  assert.match(manifest, /<activity android:name="com\.meta\.androidbrowserhelper\.trusted\.FocusActivity"/);
  const start = manifest.indexOf('<activity android:name="LauncherActivity"'), activity = manifest.slice(start, manifest.indexOf('</activity>', start));
  assert.match(activity, /<meta-data android:name="horizonos\.pwa\.APP_MODE" android:value="immersive" \/>/);
  const main = activity.match(/<intent-filter>\s*<action android:name="android\.intent\.action\.MAIN" \/>[\s\S]*?<\/intent-filter>/)[0];
  assert.match(main, /category android:name="android\.intent\.category\.LAUNCHER"/);
  assert.match(main, /category android:name="com\.oculus\.intent\.category\.VR"/);
  assert.doesNotMatch(activity, /launchMode|taskAffinity|singleTask|singleInstance|documentLaunchMode/);
  assert.match(activity, /android\.support\.customtabs\.trusted\.DEFAULT_URL"\s+android:value="@string\/launchUrl"/);
  assert.match(activity, /<intent-filter android:autoVerify="true">[\s\S]*android:scheme="https"\s+android:host="@string\/hostName"\s+android:pathPrefix="\/apps\/review\/"/);
  const gradle = await text('app/build.gradle');
  assert.match(gradle, /implementation files\('libs\/androidbrowserhelper-meta\.aar'\)/);
  assert.doesNotMatch(gradle, /com\.google\.androidbrowserhelper/);
  assert.match(gradle, /launchUrl: '\/apps\/review\/\?app-xr=enter'/);
  assert.equal(createHash('sha256').update(await fs.readFile(path.join(project, 'app/libs/androidbrowserhelper-meta.aar'))).digest('hex'), helper.sha256);
  // Byte pins of the patched launcher (line endings normalized): a library or template change shows up here.
  const sha = value => createHash('sha256').update(value).digest('hex');
  assert.deepEqual({ manifest: sha(manifest), launcher: sha(launcher) }, LAUNCHER_BASELINE);
});

test('embedded launcher declares its localhost origin and signing association', { skip }, async t => {
  const result = await generate(t, '1.2.3');
  const fingerprint = '42:'.repeat(31) + '42', port = embeddedPort('com.example.review');
  {
    await useEmbeddedLauncher(result.project, 'com.example.review', port, fingerprint);
    const manifest = await result.text('app/src/main/AndroidManifest.xml');
    assert.match(manifest, /android:name="\.EmbeddedLauncher"/);
    assert.match(manifest, /<uses-permission android:name="android\.permission\.INTERNET"\/>/);
    assert.match(manifest, /<uses-permission android:name="com\.oculus\.permission\.HAND_TRACKING"\/>/);
    assert.match(manifest, /<uses-feature android:name="oculus\.software\.handtracking" android:required="false"\/>/);
    assert.match(manifest, /android:foregroundServiceType="specialUse"/);
    assert.match(manifest, /android:stopWithTask="true"/);
    assert.match(manifest, new RegExp(`http://localhost:${port}/\\?app-xr=enter`));
    assert.deepEqual(JSON.parse(await result.text('app/src/main/assets/assetlinks.json'))[0].target,
      { namespace: 'android_app', package_name: 'com.example.review', sha256_cert_fingerprints: [fingerprint] });
  }
});

// Installing the update over an earlier version is checked on a device after merge.
test('an update keeps the package ID and raises the version code', { skip }, async t => {
  const first = await generate(t, '1.2.3'), second = await generate(t, '1.3.0');
  const code = async build => Number((await build.text('app/build.gradle')).match(/versionCode (\d+)/)[1]);
  assert.match(first.manifest, /package="com\.example\.review"/);
  assert.match(second.manifest, /package="com\.example\.review"/);
  assert.ok(await code(second) > await code(first));
});
// From @bubblewrap/core 1.27.0 for this input, after the Meta launcher patch.
const LAUNCHER_BASELINE = { manifest: '81727917413bf60add985ab7e68d3eb5360717dbb8a45e2a132f1ca87a97b435', launcher: '01ac3f2c54acdfce9bf699149f9e85388d11d44ebf4e535e0675c7513151ef62' };

test('Meta\'s helper is staged only when its bytes are the verified ones, and nothing is staged otherwise', async t => {
  const root = await temporaryDirectory(t, { prefix: 'launch-tampered' });
  await writeGeneratedProject(path.join(root, 'mobile'), 'com.example.app');
  const helper = await writeHelper(root);
  await fs.writeFile(helper.file, 'bytes changed after verification');
  await assert.rejects(useMetaLauncher(path.join(root, 'mobile'), helper, 'com.example.app'), /changed since it was verified/);
  await assert.rejects(fs.access(path.join(root, 'mobile/app/libs/androidbrowserhelper-meta.aar')));
});
