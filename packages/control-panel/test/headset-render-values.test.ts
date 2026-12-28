import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FOVEATION, renderingLaunchParameters } from '@app/runtime';
import { parsePortableRunValues } from '../src/portable-run-values.ts';
import { PortableRunValueError } from '../src/portable-run-plugins.ts';
import { validateManifest } from '../src/projects.ts';
import { projectPortableValues } from '../ui/shared/models/portable-run-adapter.js';
import { patchSavedRender, renderForRuntime, UPSCALE_DEFAULTS } from '../ui/shared/models/render-settings.js';

// The captain's ask (XR2-763, part f-headset-render): Anti-aliasing, Render scale and Foveation work in Run, presets and packages.
const app = { name: 'Demo', kind: 'app', target: 'webxr', platform: 'headset' };

test('a Headset preset stores Anti-aliasing, Render scale and Foveation, and nothing else of Render', () => {
  const render = { antialias: 'on', renderScale: 1.5, foveation: 0.3 };
  assert.deepEqual(parsePortableRunValues('headset', { render }), { render });
  for (const refused of [{ ambientOcclusion: 'half' }, { eyeWidth: 'panel' }, { upscale: '50' }, { preset: 'high' }, { foveation: 1.5 }, { foveation: 0.25 }]) {
    assert.throws(() => parsePortableRunValues('headset', { render: refused }), PortableRunValueError, JSON.stringify(refused));
  }
});

test('a Headset run and package take the saved Render values through the same launch inputs as the other platforms', () => {
  const { manifest } = projectPortableValues('headset', app, { render: { antialias: 'off', foveation: 0.2 } });
  assert.deepEqual(manifest.rendering, { antialias: 'off', foveation: 0.2 });
  assert.deepEqual(renderingLaunchParameters(renderForRuntime(manifest)), [['app-aa', 'off'], ['app-foveation', '0.2']]);
  assert.equal(projectPortableValues('headset', app, {}).manifest.rendering, undefined, 'nothing saved, nothing stamped');
  assert.deepEqual(validateManifest({ ...app, rendering: { foveation: 0.2 } }, '/p'), []);
  assert.deepEqual(validateManifest({ ...app, rendering: { foveation: 2 } }, '/p').map(e => e.field), ['rendering.foveation']);
});

test('choosing the default Foveation leaves nothing saved, and the panel default is the runtime\'s', () => {
  assert.equal(UPSCALE_DEFAULTS.foveation, FOVEATION.default);
  assert.deepEqual(patchSavedRender(app, { foveation: 0.2 }, { foveation: FOVEATION.default }), {});
  assert.deepEqual(patchSavedRender(app, {}, { foveation: 0.2 }), { foveation: 0.2 });
});
