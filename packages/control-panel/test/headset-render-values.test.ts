import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ANTIALIAS_MODES, FOVEATION, rendererOptions, renderingLaunchParameters } from '@app/runtime';
import { parsePortableRunValues } from '../src/portable-run-values.ts';
import { PortableRunValueError } from '../src/portable-run-plugins.ts';
import { validateManifest } from '../src/projects.ts';
import { projectPortableValues } from '../ui/shared/models/portable-run-adapter.ts';
import { headsetRendering, patchSavedRender, renderForRuntime, UPSCALE_DEFAULTS } from '../ui/shared/models/render-settings.ts';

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

// The captain's ask: an app's desktop-only Anti-aliasing, such as MSAA 4x, shows on a headset as what the headset session
// applies. A headset page has no XR Build host, so rendererOptions here gives the context a headset session draws with.
test('a headset shows each Anti-aliasing as the context multisampling its session gets', () => {
  assert.equal(headsetRendering({ antialias: 'msaa-4' }).antialias, 'off');
  for (const mode of ANTIALIAS_MODES) {
    const shown = headsetRendering({ antialias: mode }).antialias;
    assert.ok(['auto', 'on', 'off'].includes(shown), `${mode} shows as ${shown}, outside the headset's list`);
    assert.equal(shown !== 'off', rendererOptions({ antialias: mode }).antialias, `${mode} shows as ${shown}`);
    if (mode === 'auto' || mode === 'on' || mode === 'off') assert.equal(shown, mode);
  }
  assert.deepEqual(headsetRendering({}), { antialias: 'auto', renderScale: 1, foveation: FOVEATION.default });
});

test('choosing the default Foveation leaves nothing saved, and the panel default is the runtime\'s', () => {
  assert.equal(UPSCALE_DEFAULTS.foveation, FOVEATION.default);
  assert.deepEqual(patchSavedRender(app, { foveation: 0.2 }, { foveation: FOVEATION.default }), {});
  assert.deepEqual(patchSavedRender(app, {}, { foveation: 0.2 }), { foveation: 0.2 });
});
