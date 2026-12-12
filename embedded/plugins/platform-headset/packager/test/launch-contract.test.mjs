import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { buildApk, twaManifestData } from '../src/mobile-build.mjs';
import { launcherRoute } from '../src/packager.mjs';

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
  const scratch = process.env.XRB_TEST_ROOT ?? path.resolve('.artifacts'); await fs.mkdir(scratch, { recursive: true });
  const root = await fs.mkdtemp(path.join(scratch, 'launch-')); t.after(() => fs.rm(root, { recursive: true, force: true }));
  const generated = [];
  const library = {
    JdkHelper: class {}, AndroidSdkTools: { async create() { return { checkBuildTools: async () => true, zipalign: async () => { throw Error('stop after generation'); } }; } },
    TwaManifest: class { constructor(data) { this.data = data; } toJson() { return this.data; } },
    TwaGenerator: class { async createTwaProject(dir, manifest) { generated.push(manifest.data); await fs.mkdir(path.join(dir, 'app'), { recursive: true }); await fs.writeFile(path.join(dir, 'app/build.gradle'), '// generated'); } },
  };
  const assets = { source: { root, files: {} } };
  await assert.rejects(buildApk({ projectDir: path.join(root, 'mobile'), packageId: 'com.example.app', title: 'Demo', host: 'example.test', scopePath: '/apps/demo/', iconUrl: 'http://127.0.0.1:1/icon.png', version: '1.0.0', versionCode: 10000, keystore: 'k', alias: 'a', password: 'test-only-secret', assets, log() {} },
    { library, jdkPath: root, sdkPath: root, gradleCommand: process.execPath, manifestOptions: {} }, async (_command, dir) => {
      await fs.mkdir(path.join(dir, 'app/build/outputs/apk/release'), { recursive: true }); await fs.writeFile(path.join(dir, 'app/build/outputs/apk/release/app-release-unsigned.apk'), 'apk');
    }), /stop after generation/);
  assert.equal(generated.length, 1);
  assert.equal(generated[0].startUrl, '/apps/demo/?app-xr=enter');
  assert.equal(generated[0].fullScopeUrl, 'https://example.test/apps/demo/');
  // Only the generator's project and xr-build's manifest record: no hand-written Android manifest, activity or template.
  assert.deepEqual((await fs.readdir(path.join(root, 'mobile'))).sort(), ['app', 'twa-manifest.json']);
  assert.deepEqual(await fs.readdir(path.join(root, 'mobile/app')).then(names => names.sort()), ['build', 'build.gradle']);
});

// The pinned packaging library (toolchain/package-lock.json), installed with `npm ci --ignore-scripts` into a folder
// named by XRB_TEST_BUBBLEWRAP. Real TwaManifest/TwaGenerator, templates and icon generation; only the SDK preflight is
// replaced and the run stops before Gradle, so no JDK, SDK, device or network is used.
const generatorDir = process.env.XRB_TEST_BUBBLEWRAP;
test('the real generator makes the browser-helper launcher: its activity, categories and task behaviour, byte for byte', { skip: !generatorDir && 'set XRB_TEST_BUBBLEWRAP to a folder with the pinned toolchain installed' }, async t => {
  const require = createRequire(path.join(generatorDir, 'package.json'));
  const real = require('@bubblewrap/core'), { PNG } = require('pngjs');
  assert.equal(require('@bubblewrap/core/package.json').version, JSON.parse(await fs.readFile(new URL('../toolchain/package.json', import.meta.url), 'utf8')).dependencies['@bubblewrap/core']);
  const image = new PNG({ width: 64, height: 64 }); image.data.fill(255);
  const png = PNG.sync.write(image);
  const server = http.createServer((req, res) => { res.writeHead(req.url === '/icon.png' ? 200 : 404, { 'content-type': 'image/png' }); res.end(req.url === '/icon.png' ? png : undefined); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
  const scratch = process.env.XRB_TEST_ROOT ?? path.resolve('.artifacts'); await fs.mkdir(scratch, { recursive: true });
  const root = await fs.mkdtemp(path.join(scratch, 'launch-real-')); t.after(() => fs.rm(root, { recursive: true, force: true }));
  const library = { ...real, JdkHelper: class {}, AndroidSdkTools: { async create() { return { checkBuildTools: async () => true }; } } };
  const stopped = Error('stop before native compilation');
  const project = path.join(root, 'mobile');
  await assert.rejects(buildApk({ projectDir: project, cacheDir: path.join(root, 'cache'), packageId: 'com.example.review', title: 'Review app', host: 'example.test', scopePath: '/apps/review/',
    iconUrl: `http://127.0.0.1:${server.address().port}/icon.png`, version: '1.2.3', versionCode: 10203, keystore: path.join(root, 'existing.keystore'), alias: 'mobile', password: 'test-only-not-a-real-key',
    assets: { source: { root, files: {} } }, log() {} }, { library, jdkPath: root, sdkPath: root, gradleCommand: 'not-invoked', manifestOptions: { minSdkVersion: 24 } }, async () => { throw stopped; }), /stop before native compilation/);
  const text = async file => (await fs.readFile(path.join(project, file), 'utf8')).replaceAll('\r\n', '\n');
  const manifest = await text('app/src/main/AndroidManifest.xml'), launcher = await text('app/src/main/java/com/example/review/LauncherActivity.java');
  // The launcher is the browser helper's own activity: no replacement launcher, no task flags or activity starts of ours.
  assert.match(launcher, /public class LauncherActivity\s+extends com\.google\.androidbrowserhelper\.trusted\.LauncherActivity \{/);
  assert.doesNotMatch(launcher, /FLAG_ACTIVITY|startActivity\(|Intent\(/);
  const activity = manifest.slice(manifest.indexOf('<activity android:name="LauncherActivity"'), manifest.indexOf('</activity>', manifest.indexOf('<activity android:name="LauncherActivity"')));
  assert.match(activity, /^<activity android:name="LauncherActivity"\s+android:alwaysRetainTaskState="true"\s+android:label="@string\/launcherName"\s+android:exported="true">/);
  assert.doesNotMatch(activity, /launchMode|taskAffinity|singleTask|singleInstance|documentLaunchMode/);
  assert.match(activity, /android\.support\.customtabs\.trusted\.DEFAULT_URL"\s+android:value="@string\/launchUrl"/);
  for (const filter of [['android.intent.action.MAIN', 'android.intent.category.LAUNCHER'], ['android.intent.action.VIEW', 'android.intent.category.DEFAULT', 'android.intent.category.BROWSABLE']])
    assert.ok(filter.every(name => activity.includes(`"${name}"`)), filter.join(' '));
  assert.match(activity, /<intent-filter android:autoVerify="true">[\s\S]*android:scheme="https"\s+android:host="@string\/hostName"\s+android:pathPrefix="\/apps\/review\/"/);
  assert.match(await text('app/build.gradle'), /launchUrl: '\/apps\/review\/\?app-xr=enter'/);
  // Byte pins of the generated launcher (line endings normalized): a library or template change shows up here.
  const sha = value => createHash('sha256').update(value).digest('hex');
  assert.deepEqual({ manifest: sha(manifest), launcher: sha(launcher) }, LAUNCHER_BASELINE);
});
// From @bubblewrap/core 1.27.0 for this input; identical to what main (14e108fc) generates.
const LAUNCHER_BASELINE = { manifest: 'e18a3954cb6c8cc0a30a4fe8f73544f8276836ff5fd466c7d8699e7863a5e88d', launcher: '109ac9c8b1f40df489e2bb612de8c5d1cb05e22dc1d0fb37dd2e6f05f53e9dda' };
