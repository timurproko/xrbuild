import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { AMBIENT_OCCLUSION_MODES, ANTIALIAS_LABELS, ANTIALIAS_MODES, QUALITY_PRESETS, RENDER_PROFILES, RENDER_SCALE, EYE_WIDTH_LABELS, EYE_WIDTH_MODES, UPSCALER_LABELS, UPSCALER_TYPES, UPSCALE_LABELS, UPSCALE_MODES } from '@app/runtime';
import { validateManifest } from '../src/projects.ts';
import { matchingQuality, patchRenderIntent, patchSavedRender, renderForRuntime, renderIntent, renderValues, RENDER_RECIPES, withRenderIntent } from '../ui/shared/models/render-settings.ts';
import { appSourceSync } from './app-source.ts';

const read = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');

test('manifest validation keeps preset intent, app defaults and overrides distinct', () => {
  const base = { name: 'Demo', kind: 'app' };
  assert.deepEqual(validateManifest(base, '/p'), []);
  assert.deepEqual(validateManifest({ ...base, renderingPreset: 'high', renderingDefaults: { antialias: 'msaa-4' }, rendering: { antialias: 'auto', renderScale: 1.5 } }, '/p'), []);
  assert.deepEqual(validateManifest({ ...base, rendering: { antialias: 'ssaa', renderScale: 3 } }, '/p').map(e => e.field), ['rendering.antialias', 'rendering.renderScale']);
  assert.deepEqual(validateManifest({ ...base, rendering: 'fxaa', renderingPreset: 'custom', renderingDefaults: { ambientOcclusion: 'unknown' } }, '/p').map(e => e.field), ['rendering', 'renderingDefaults.ambientOcclusion', 'renderingPreset']);
});

test('the panel choices and complete recipes agree with the runtime', () => {
  const app = appSourceSync();
  const list = (name: string) => JSON.parse(new RegExp(`const ${name} = (\\[.*?\\]);\\n`).exec(app)![1].replace(/'/g, '"'));
  assert.deepEqual(list('ANTIALIAS_CHOICES'), ANTIALIAS_MODES.map(mode => [mode, ANTIALIAS_LABELS[mode]]));
  const values: number[] = [];
  for (let value = RENDER_SCALE.min; value <= RENDER_SCALE.max; value += RENDER_SCALE.step) values.push(value);
  assert.deepEqual(list('RENDER_SCALE_CHOICES'), values);
  assert.deepEqual(list('UPSCALE_CHOICES'), UPSCALE_MODES.map(mode => [mode, UPSCALE_LABELS[mode]]));
  assert.deepEqual(list('EYE_WIDTH_CHOICES'), EYE_WIDTH_MODES.map(mode => [mode, EYE_WIDTH_LABELS[mode]]));
  assert.deepEqual(list('UPSCALER_CHOICES'), UPSCALER_TYPES.map(type => [type, UPSCALER_LABELS[type]]));
  assert.deepEqual(list('QUALITY_CHOICES').map(([key]: string[]) => key), QUALITY_PRESETS);
  assert.deepEqual(list('AO_CHOICES').map(([key]: string[]) => key), AMBIENT_OCCLUSION_MODES);
  for (const key of QUALITY_PRESETS) {
    assert.equal(RENDER_RECIPES[key].renderScale, RENDER_PROFILES[key].renderScale);
    assert.equal(RENDER_RECIPES[key].ambientOcclusion, RENDER_PROFILES[key].ambientOcclusion);
    assert.equal(RENDER_RECIPES[key].eyeWidth, RENDER_PROFILES[key].eyeWidth);
  }
  assert.doesNotMatch(app, /App default|usually Off|usually 100%|Preset \(\$/);
  assert.match(app, /function renderModel\(p\) \{\s*const m = p\.manifest;\s*if \(m\?\.kind !== 'app' \|\| isHeadset\(m\) && !headsetRender\(p\)\) return null;/);
});

test('runs and deliveries project the preset into existing runtime inputs', () => {
  const panel = read('../src/panel.ts'), launch = read('../src/features/run/launch-core.ts'), packaging = read('../src/features/packaging/service.ts'), runner = read('../src/host-runner.ts'), staging = read('../src/package-staging.ts'), previewFile = read('../src/features/run/preview-file.ts');
  assert.equal(launch.match(/renderingLaunchParameters\(renderForRuntime\(m\)\)/g)?.length, 2);
  // Publish stays on Panel; Build and Export are owned by the packaging feature.
  assert.equal((panel.match(/\.\.\.renderDeliveryOptions\(m\)/g)?.length ?? 0) + (packaging.match(/\.\.\.renderDeliveryOptions\(m\)/g)?.length ?? 0), 3);
  assert.match(launch, /rendering: renderForRuntime\(m\)/);
  assert.match(runner, /renderingLaunchParameters\(req\.rendering\)/);
  assert.match(staging, /renderingDocument\(document, options\.rendering\)/);
  // The preview page takes Render from the run's admitted settings.
  assert.match(previewFile, /renderingDocument\(html, renderForRuntime\(await panel\.previewManifest\(p, url\)\)\)/);
});

test('observations distinguish unknown settings, authored choices and legacy scale', () => {
  assert.deepEqual(renderValues({}, {}), {});
  assert.equal(matchingQuality(renderValues({}, {})), '');
  assert.deepEqual(renderValues({}, {}, { authored: {}, legacyScale: .8 }), { antialias: 'auto', ambientOcclusion: 'off', renderScale: .8, eyeWidth: 'full' });
  assert.deepEqual(renderValues({}, { quality: 'medium' }, { authored: { ambientOcclusion: 'off', antialias: 'msaa-2' }, legacyScale: .8 }),
    { ambientOcclusion: 'off', antialias: 'msaa-2', renderScale: 1, eyeWidth: 'panel', quality: 'medium' });
  assert.equal(matchingQuality({ ...RENDER_RECIPES.low, quality: 'high' }), '', 'the matching tuple cannot mask the actual profile');
  assert.equal(matchingQuality({ ...RENDER_RECIPES.low, quality: undefined }), 'low', 'a match without an applied profile can still be displayed');
});

test('complete presets stay sparse, and clearing a field follows later app and preset changes', () => {
  const manifest = { name: 'Viewer', renderingDefaults: { antialias: 'msaa-2', ambientOcclusion: 'half', renderScale: 1, eyeWidth: 'panel' } } as const;
  assert.equal(matchingQuality(renderValues(manifest, {})), 'medium');
  let intent = patchRenderIntent(manifest, {}, { antialias: 'auto' });
  assert.deepEqual(intent, { antialias: 'auto' });
  intent = patchRenderIntent(manifest, intent, { antialias: 'msaa-2' });
  assert.deepEqual(intent, {});
  assert.equal(renderValues({ ...manifest, renderingDefaults: { antialias: 'off' } }, intent).antialias, 'off');
  intent = patchRenderIntent(manifest, intent, { preset: 'medium' });
  assert.deepEqual(intent, { preset: 'medium' });
  intent = patchRenderIntent(manifest, intent, { ambientOcclusion: 'off' });
  assert.equal(matchingQuality(renderValues(manifest, intent)), '');
  intent = patchRenderIntent(manifest, intent, { ambientOcclusion: 'half' });
  assert.deepEqual(intent, { preset: 'medium' });
  intent = patchRenderIntent(manifest, intent, { preset: 'high' });
  const stored = withRenderIntent(manifest, intent);
  assert.deepEqual(renderIntent(stored), { preset: 'high' });
  assert.deepEqual(renderForRuntime(stored), RENDER_RECIPES.high);
  assert.deepEqual(withRenderIntent(stored, patchRenderIntent(stored, intent, { preset: null })), manifest);
});

// Intent: Upscale and Upscaler are Render fields of the app manifest, kept out of the Low, Medium and High presets.
test('Upscale and Upscaler validate in app.json, stay out of the presets and are saved only when chosen', () => {
  const base = { name: 'Demo', kind: 'app' };
  assert.deepEqual(validateManifest({ ...base, rendering: { upscale: '50', upscaler: 'linear' }, renderingDefaults: { upscale: 'off' } }, '/p'), []);
  assert.deepEqual(validateManifest({ ...base, rendering: { upscale: '60', upscaler: 'temporal' }, renderingDefaults: { upscale: 'app' } }, '/p').map(e => e.field),
    ['rendering.upscale', 'rendering.upscaler', 'renderingDefaults.upscale']);
  for (const recipe of Object.values(RENDER_RECIPES)) assert.deepEqual(Object.keys(recipe).filter(key => key.startsWith('upscale')), []);
  assert.equal(matchingQuality({ ...RENDER_RECIPES.medium, upscale: '50' }), 'medium', 'Upscale does not change which preset the other values match');
  const manifest = {};
  assert.deepEqual(patchRenderIntent(manifest, {}, { upscale: 'off' }), {}, 'the default is not stored');
  assert.deepEqual(patchRenderIntent(manifest, {}, { upscale: '50' }), { upscale: '50' });
  assert.deepEqual(patchRenderIntent(manifest, { preset: 'high' }, { upscale: '75' }), { preset: 'high', upscale: '75' });
  assert.deepEqual(patchRenderIntent(manifest, { upscale: '50', upscaler: 'linear' }, { upscale: null, upscaler: null }), {});
  assert.deepEqual(renderForRuntime({ renderingDefaults: { upscale: '75' } }, { upscale: '50' }), { upscale: '50' });
});

// Intent: the performance tiers (XR2-362): Low is Panel, 75%, Off, Off; Medium Panel, 100%, MSAA 2x, Half; High Full, 100%, MSAA 2x, Full.
test('the Low, Medium and High recipes are the performance tiers', () => {
  assert.deepEqual(RENDER_RECIPES.low, { quality: 'low', eyeWidth: 'panel', renderScale: .75, antialias: 'off', ambientOcclusion: 'off' });
  assert.deepEqual(RENDER_RECIPES.medium, { quality: 'medium', eyeWidth: 'panel', renderScale: 1, antialias: 'msaa-2', ambientOcclusion: 'half' });
  assert.deepEqual(RENDER_RECIPES.high, { quality: 'high', eyeWidth: 'full', renderScale: 1, antialias: 'msaa-2', ambientOcclusion: 'full' });
  assert.equal(matchingQuality({ ...RENDER_RECIPES.medium, eyeWidth: 'full' }), '', 'Eye width is part of what a preset matches');
});

// Intent: Eye width is a Render field of the app manifest, saved only when chosen, and part of each preset's recipe.
test('Eye width validates in app.json, follows the presets and is saved only when chosen', () => {
  const base = { name: 'Demo', kind: 'app' };
  assert.deepEqual(validateManifest({ ...base, rendering: { eyeWidth: 'panel' }, renderingDefaults: { eyeWidth: 'full' } }, '/p'), []);
  assert.deepEqual(validateManifest({ ...base, rendering: { eyeWidth: 'half' } }, '/p').map(e => e.field), ['rendering.eyeWidth']);
  assert.deepEqual(patchRenderIntent({}, {}, { eyeWidth: 'full' }), {}, 'the default is not stored');
  assert.deepEqual(patchRenderIntent({}, {}, { eyeWidth: 'panel' }), { eyeWidth: 'panel' });
  assert.deepEqual(patchRenderIntent({}, { preset: 'high' }, { eyeWidth: 'panel' }), { preset: 'high', eyeWidth: 'panel' });
  assert.deepEqual(patchRenderIntent({}, { eyeWidth: 'panel' }, { eyeWidth: null }), {});
  assert.deepEqual(renderForRuntime({ renderingDefaults: { eyeWidth: 'panel' } }, { eyeWidth: 'full' }), { eyeWidth: 'full' });
});

// Intent: while no app runs, picking a Render field's value that its preset or app already gives keeps no choice for it,
// for every field, as a run drops it.
test('a saved Render group keeps no field picked at the value its preset or app gives', () => {
  const manifest = { name: 'Viewer', rendering: { antialias: 'fxaa' }, renderingDefaults: { ambientOcclusion: 'half', antialias: 'msaa-2', renderScale: 1 } } as const;
  // Each field inherits from the app's defaults (Ambient Occlusion Half, Render scale 100%), its own app.json choice (FXAA over
  // its default MSAA 2x) or the panel's defaults (Eye width Full, Upscale Off).
  for (const [key, other, inherited] of [['ambientOcclusion', 'off', 'half'], ['antialias', 'off', 'fxaa'], ['renderScale', 1.25, 1],
    ['eyeWidth', 'panel', 'full'], ['upscale', '50', 'off']] as const) {
    assert.deepEqual(patchSavedRender(manifest, {}, { [key]: other }), { [key]: other }, `${key}: another value is saved`);
    assert.deepEqual(patchSavedRender(manifest, { [key]: other }, { [key]: inherited }), {}, `${key}: the inherited value clears the saved choice`);
  }
  assert.deepEqual(patchSavedRender(manifest, { antialias: 'off', renderScale: 1.25 }, { antialias: 'fxaa' }), { renderScale: 1.25 }, 'the other choices stay');
  assert.deepEqual(patchSavedRender(manifest, { upscale: '50' }, { upscaler: 'fsr1' }), { upscale: '50' }, 'Type at its default FSR1 saves nothing');
  assert.deepEqual(patchSavedRender(manifest, { upscale: '50' }, { upscaler: 'linear' }), { upscale: '50', upscaler: 'linear' }, 'a chosen Linear is saved and stays Linear');
  // A saved preset replaces the app's own choices, so the preset's values are what a field inherits.
  assert.deepEqual(patchSavedRender(manifest, { preset: 'high', ambientOcclusion: 'off' }, { ambientOcclusion: 'full' }), { preset: 'high' });
  assert.deepEqual(patchSavedRender(manifest, { preset: 'high' }, { antialias: 'fxaa' }), { preset: 'high', antialias: 'fxaa' }, 'FXAA differs from High');
  assert.deepEqual(patchSavedRender(manifest, { preset: 'high', antialias: 'fxaa' }, { antialias: 'msaa-2' }), { preset: 'high' });
  assert.deepEqual(patchSavedRender({ renderingPreset: 'low' }, { eyeWidth: 'full' }, { eyeWidth: 'panel' }), {}, 'an app\'s own preset gives Panel');
  // A field whose value the app does not give while idle is saved as picked, and Default still clears it.
  assert.deepEqual(patchSavedRender({}, { antialias: 'fxaa' }, { antialias: 'off' }), { antialias: 'off' });
  assert.deepEqual(patchSavedRender(manifest, { antialias: 'off', renderScale: 1.25 }, { antialias: null }), { renderScale: 1.25 });
});

// Captain's rule: a new app starts with Anti-aliasing Off, Ambient Occlusion Off and Render scale 100%.
test('a new app from the template starts with Anti-aliasing Off, Ambient Occlusion Off and Render scale 100%', () => {
  const manifest = JSON.parse(read('../../../templates/app/app.json'));
  const values = renderValues(manifest, renderIntent(manifest));
  assert.deepEqual([values.antialias, values.ambientOcclusion, values.renderScale], ['off', 'off', 1]);
});
