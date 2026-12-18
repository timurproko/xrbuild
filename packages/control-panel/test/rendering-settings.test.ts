import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { AMBIENT_OCCLUSION_MODES, ANTIALIAS_LABELS, ANTIALIAS_MODES, QUALITY_PRESETS, RENDER_PROFILES, RENDER_SCALE } from '@app/runtime';
import { validateManifest } from '../src/projects.ts';
import { matchingQuality, patchRenderIntent, renderForRuntime, renderIntent, renderValues, RENDER_RECIPES, withRenderIntent } from '../ui/render-settings.js';

const read = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');

test('manifest validation keeps preset intent, app defaults and overrides distinct', () => {
  const base = { name: 'Demo', kind: 'app' };
  assert.deepEqual(validateManifest(base, '/p'), []);
  assert.deepEqual(validateManifest({ ...base, renderingPreset: 'high', renderingDefaults: { antialias: 'msaa-4' }, rendering: { antialias: 'auto', renderScale: 1.5 } }, '/p'), []);
  assert.deepEqual(validateManifest({ ...base, rendering: { antialias: 'ssaa', renderScale: 3 } }, '/p').map(e => e.field), ['rendering.antialias', 'rendering.renderScale']);
  assert.deepEqual(validateManifest({ ...base, rendering: 'fxaa', renderingPreset: 'custom', renderingDefaults: { ambientOcclusion: 'unknown' } }, '/p').map(e => e.field), ['rendering', 'renderingDefaults.ambientOcclusion', 'renderingPreset']);
});

test('the panel choices and complete recipes agree with the runtime', () => {
  const app = read('../ui/app.js');
  const list = (name: string) => JSON.parse(new RegExp(`const ${name} = (\\[.*?\\]);\\n`).exec(app)![1].replace(/'/g, '"'));
  assert.deepEqual(list('ANTIALIAS_CHOICES'), ANTIALIAS_MODES.map(mode => [mode, ANTIALIAS_LABELS[mode]]));
  const values: number[] = [];
  for (let value = RENDER_SCALE.min; value <= RENDER_SCALE.max; value += RENDER_SCALE.step) values.push(value);
  assert.deepEqual(list('RENDER_SCALE_CHOICES'), values);
  assert.deepEqual(list('QUALITY_CHOICES').map(([key]: string[]) => key), QUALITY_PRESETS);
  assert.deepEqual(list('AO_CHOICES').map(([key]: string[]) => key), AMBIENT_OCCLUSION_MODES);
  for (const key of QUALITY_PRESETS) {
    assert.equal(RENDER_RECIPES[key].renderScale, RENDER_PROFILES[key].renderScale);
    assert.equal(RENDER_RECIPES[key].ambientOcclusion, RENDER_PROFILES[key].ambientOcclusion);
  }
  assert.doesNotMatch(app, /App default|usually Off|usually 100%|Preset \(\$/);
  assert.match(app, /function renderModel\(p\) \{\s*const m = p\.manifest;\s*if \(m\?\.kind !== 'app' \|\| isHeadset\(m\)\) return null;/);
});

test('runs and deliveries project the preset into existing runtime inputs', () => {
  const panel = read('../src/panel.ts'), runner = read('../src/host-runner.ts'), staging = read('../src/package-staging.ts'), server = read('../src/server.ts');
  assert.equal(panel.match(/renderingLaunchParameters\(renderForRuntime\(m\)\)/g)?.length, 2);
  // Publish, Build and Export.
  assert.equal(panel.match(/\.\.\.renderDeliveryOptions\(m\)/g)?.length, 3);
  assert.match(panel, /rendering: renderForRuntime\(m\)/);
  assert.match(runner, /renderingLaunchParameters\(req\.rendering\)/);
  assert.match(staging, /renderingDocument\(document, options\.rendering\)/);
  // The preview page takes Render from the run's admitted settings.
  assert.match(server, /renderingDocument\(html, renderForRuntime\(await panel\.previewManifest\(p, url\)\)\)/);
});

test('observations distinguish unknown settings, authored choices and legacy scale', () => {
  assert.deepEqual(renderValues({}, {}), {});
  assert.equal(matchingQuality(renderValues({}, {})), '');
  assert.deepEqual(renderValues({}, {}, { authored: {}, legacyScale: .8 }), { antialias: 'auto', ambientOcclusion: 'off', renderScale: .8 });
  assert.deepEqual(renderValues({}, { quality: 'medium' }, { authored: { ambientOcclusion: 'off', antialias: 'msaa-2' }, legacyScale: .8 }),
    { ambientOcclusion: 'off', antialias: 'msaa-2', renderScale: 1, quality: 'medium' });
  assert.equal(matchingQuality({ ...RENDER_RECIPES.low, quality: 'high' }), '', 'the matching tuple cannot mask the actual profile');
  assert.equal(matchingQuality({ ...RENDER_RECIPES.low, quality: undefined }), 'low', 'a match without an applied profile can still be displayed');
});

test('complete presets stay sparse, and clearing a field follows later app and preset changes', () => {
  const manifest = { name: 'Viewer', renderingDefaults: { antialias: 'msaa-2', ambientOcclusion: 'half', renderScale: 1 } } as const;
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
