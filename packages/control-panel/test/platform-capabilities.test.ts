import assert from 'node:assert/strict';
import test from 'node:test';
import { platformCapabilities } from '../ui/platform-declarations.js';

test('Debug overlay support is declared data: a packager declaration wins, else its build target decides', () => {
  const plugins = { platformCapabilities: { visor: { debugOverlay: true }, kiosk: {} } };
  const debug = (manifest: object) => platformCapabilities(manifest, plugins).debugOverlay === true;
  assert.equal(debug({}), true, 'Desktop (host target, no platform)');
  assert.equal(debug({ platform: 'station' }), true, 'a native platform that declares nothing has the host target\'s support');
  assert.equal(debug({ target: 'webxr' }), false, 'Browser');
  assert.equal(debug({ target: 'webxr', platform: 'headset' }), false, 'Headset declares nothing: no DEBUG tab');
  assert.equal(debug({ target: 'webxr', platform: 'visor' }), true, 'a fixture platform that declares the overlay gets it without renderer changes');
  assert.equal(debug({ platform: 'kiosk' }), false, 'a declaration replaces its target\'s');
  assert.equal(platformCapabilities({ target: 'webxr', platform: 'visor' }, undefined).debugOverlay, undefined, 'before plugins load, only targets count');
});
