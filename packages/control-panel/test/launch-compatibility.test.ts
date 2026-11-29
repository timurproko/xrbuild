import assert from 'node:assert/strict';
import { test } from 'node:test';
import { appLaunchContext, appLaunchUrl, appResumeUrl, appResumeProjectionFromLocation, isNativeLauncherDocument } from '../../runtime/src/launch-context.ts';
import { cameraProjectionFromLaunch } from '../../runtime/src/index.ts';
import { handSourcePolicy } from '../../runtime/src/hand-source.ts';
import { launchParameters, compatibleLaunchUrl } from '../../runtime/src/launch-parameters.ts';
import { wantsAutoEnter } from '../../runtime/src/webxr.ts';
import * as retainedBundle from './fixtures/legacy-launch-context.ts';
import { handSourcePolicy as retainedHandPolicy } from './fixtures/legacy-hand-policy.ts';
import { twaManifestData } from '../../../embedded/plugins/platform-headset/packager/src/mobile-build.mjs';

test('new Launcher URLs remain readable by the frozen pre-migration app bundle', () => {
  const parent = new URL('http://127.0.0.1:5191/preview/launcher/?app-camera=perspective&app-hand=off&app-mouse=0&app-cursor=ring&app-preview-route=/preview/launcher/&app-preview-token=abcdefghijklmnop&app-preview-panel=http://127.0.0.1:5191&app-preview-session=abcdefghijklmnop&app-preview-fullscreen=1&app-hand-project=launcher');
  const url = new URL(appLaunchUrl('http://127.0.0.1:5191/preview/child/', { returnUrl: parent.href, projection: 'orthographic' }));
  const oldContext = retainedBundle.appLaunchContext(url.href)!;
  assert.equal(oldContext.projection, 'orthographic');
  const oldReturn = new URL(oldContext.returnUrl);
  assert.equal(oldReturn.origin + oldReturn.pathname, parent.origin + parent.pathname);
  assert.equal(oldReturn.searchParams.get('xrb-camera'), 'perspective');
  assert.equal(oldReturn.searchParams.has('app-camera'), false, 'older return writers do not inherit stale canonical fields');
  assert.equal(retainedHandPolicy(false, url.search), 'off');
  assert.equal(url.searchParams.get('xrb-mouse'), '0'); assert.equal(url.searchParams.get('xrb-cursor'), 'ring');
  for (const field of ['launch', 'camera', 'hand', 'mouse', 'cursor', 'preview-route', 'preview-token', 'preview-panel', 'preview-session', 'preview-fullscreen', 'hand-project']) assert.equal(url.searchParams.get(`app-${field}`), url.searchParams.get(`xrb-${field}`), field);
  const resumed = new URL(retainedBundle.appResumeUrl(oldContext.returnUrl, 'orthographic'));
  assert.equal(appResumeProjectionFromLocation(resumed.search, resumed), 'orthographic', 'an old destination can update the return projection');
  const nested = appLaunchUrl(url.href, { returnUrl: compatibleLaunchUrl('https://app.local/?app-launch=1&app-return=https://app.local/&app-camera=perspective').href });
  const nestedReturn = new URL(retainedBundle.appResumeUrl(retainedBundle.appLaunchContext(nested)!.returnUrl, 'orthographic'));
  assert.equal(appLaunchContext(nestedReturn.href), null, 'old return writers can remove the launch context without a stale canonical marker');
  assert.equal(cameraProjectionFromLaunch(nestedReturn.search, nestedReturn), 'orthographic');
});

test('new apps accept old Launcher URLs, preserving return trust and input-off restrictions', () => {
  const url = new URL(retainedBundle.appLaunchUrl('http://127.0.0.1:5191/preview/child/', { returnUrl: 'https://app.local/?xrb-panel=http://127.0.0.1:5191/&xrb-hand=native&xrb-hand-profile-run=abcdefghijklmnop&xrb-mouse=0', projection: 'orthographic' }));
  assert.equal(appLaunchContext(url.href)?.projection, 'orthographic');
  assert.equal(cameraProjectionFromLaunch(url.search, url), 'orthographic');
  assert.equal(handSourcePolicy(false, url.search), 'native');
  assert.equal(launchParameters(url.searchParams).get('app-mouse'), '0');
  assert.equal(isNativeLauncherDocument(url.href, 'http://127.0.0.1:5191'), true);
  const spoof = new URL(url); spoof.searchParams.set('xrb-return', 'https://foreign.invalid/');
  assert.equal(appLaunchContext(spoof.href), null);
  assert.equal(handSourcePolicy(false, '?app-hand=webxr&xrb-hand=off'), 'off');
  assert.equal(handSourcePolicy(false, '?app-hand=off&xrb-hand=webxr'), 'off');
  assert.equal(launchParameters(new URLSearchParams('app-mouse=1&xrb-mouse=0')).get('app-mouse'), '0');
  const resumed = new URL(appResumeUrl('https://app.local/?xrb-launch=1&xrb-return=https://app.local/', 'perspective'));
  assert.equal(resumed.searchParams.has('xrb-launch'), false); assert.equal(resumed.searchParams.has('app-launch'), false);
  assert.equal(resumed.searchParams.get('xrb-camera'), 'perspective');
});

test('core boundary synchronizes old and new launch aliases rather than leaving contradictory permissions', () => {
  const url = compatibleLaunchUrl('https://app.local/?app-hand=off&xrb-hand=webxr&app-mouse=0&xrb-mouse=1&app-camera=orthographic');
  assert.equal(retainedHandPolicy(false, url.search), 'off');
  assert.equal(url.searchParams.get('xrb-mouse'), '0'); assert.equal(url.searchParams.get('xrb-camera'), 'orthographic');
});

test('headset-generated start URLs request XR end to end, and installed legacy URLs remain supported', () => {
  const manifest = twaManifestData({ packageId: 'com.example.app', host: 'example.test', scopePath: '/apps/demo/', title: 'Demo', version: '1.0.0', versionCode: 10000, keystore: 'existing', alias: 'mobile', iconUrl: 'https://example.test/icon.png' });
  assert.equal(manifest.startUrl, '/apps/demo/?app-xr=enter');
  assert.equal(wantsAutoEnter(new URL(manifest.startUrl, 'https://example.test').search), true);
  assert.equal(wantsAutoEnter('?xrb-xr=enter'), true);
  assert.equal(wantsAutoEnter('?app-xr=manual&xrb-xr=enter'), false);
});
