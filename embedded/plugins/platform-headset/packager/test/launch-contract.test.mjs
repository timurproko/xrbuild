import assert from 'node:assert/strict';
import { test } from 'node:test';
import { twaManifestData } from '../src/mobile-build.mjs';

test('headset-generated start URLs request the runtime XR-entry contract', () => {
  const manifest = twaManifestData({ packageId: 'com.example.app', host: 'example.test', scopePath: '/apps/demo/', title: 'Demo', version: '1.0.0', versionCode: 10000, keystore: 'existing', alias: 'mobile', iconUrl: 'https://example.test/icon.png' });
  assert.equal(manifest.startUrl, '/apps/demo/?app-xr=enter');
});
