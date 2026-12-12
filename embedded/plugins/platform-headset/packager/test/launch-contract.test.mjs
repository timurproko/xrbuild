import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { buildApk, twaManifestData } from '../src/mobile-build.mjs';
import { launcherRoute } from '../src/packager.mjs';

test('headset-generated start URLs request the runtime XR-entry contract', () => {
  const manifest = twaManifestData({ packageId: 'com.example.app', host: 'example.test', scopePath: '/apps/demo/', title: 'Demo', version: '1.0.0', versionCode: 10000, keystore: 'existing', alias: 'mobile', iconUrl: 'https://example.test/icon.png' });
  assert.equal(manifest.startUrl, '/apps/demo/?app-xr=enter');
});

// The Online launch as it is on main: the canonical HTTPS route, opened by the packaging library's own generated
// launcher (its browser-helper activity, which opens the page in the browser's WebXR tab in its own task). These
// pin what xr-build hands that generator; the generated Android project itself is the library's, unchanged.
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
  const assets = { built: { root, files: {} }, source: { root, files: {} } };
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
