import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { AMBIENT_OCCLUSION_MODES, ANTIALIAS_LABELS, ANTIALIAS_MODES, QUALITY_PRESETS, RENDER_PROFILES, RENDER_SCALE } from '@app/runtime';
import { validateManifest } from '../src/projects.ts';

const read = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');
const app = read('../ui/app.js');

test('an app manifest may store its rendering choice; anything else is refused by field', () => {
  const base = { name: 'Demo', kind: 'app' };
  assert.deepEqual(validateManifest({ ...base, rendering: { antialias: 'msaa-4', renderScale: 1.5 } }, '/p'), []);
  assert.deepEqual(validateManifest(base, '/p'), [], 'unset: the runtime defaults, existing apps unchanged');
  assert.deepEqual(validateManifest({ ...base, rendering: { antialias: 'ssaa', renderScale: 3 } }, '/p').map((e) => e.field), ['rendering.antialias', 'rendering.renderScale']);
  assert.deepEqual(validateManifest({ ...base, rendering: 'fxaa' }, '/p').map((e) => e.field), ['rendering']);
});

test('Settings > Render offers exactly the runtime\'s choices with the design-system dropdowns', () => {
  const choices = /const ANTIALIAS_CHOICES = (\[.*?\]);\n/.exec(app)?.[1];
  assert.ok(choices);
  assert.deepEqual(JSON.parse(choices.replace(/'/g, '"')), ANTIALIAS_MODES.map((mode) => [mode, ANTIALIAS_LABELS[mode]]));
  const scales = JSON.parse(/const RENDER_SCALE_CHOICES = (\[.*?\]);/.exec(app)![1]);
  const expected: number[] = [];
  for (let value = RENDER_SCALE.min; value <= RENDER_SCALE.max + 1e-9; value += RENDER_SCALE.step) expected.push(value);
  assert.deepEqual(scales, expected);
  assert.match(app, /<h2>Render<\/h2>/);
  assert.match(app, /choose\('Anti-aliasing', 'antialias'/);
  assert.match(app, /choose\('Render scale', 'renderScale'/);
  assert.match(app, /choose\('Quality', 'quality'/);
  assert.match(app, /choose\('Ambient Occlusion', 'ambientOcclusion'/);
  const dropdown = (name: string) => JSON.parse(new RegExp(`const ${name} = (\\[.*?\\]);\\n`).exec(app)![1].replace(/'/g, '"'));
  assert.deepEqual(dropdown('QUALITY_CHOICES').map(([key]: string[]) => key), QUALITY_PRESETS);
  assert.deepEqual(dropdown('AO_CHOICES').map(([key]: string[]) => key), AMBIENT_OCCLUSION_MODES);
  for (const [key, { renderScale, ambientOcclusion }] of Object.entries(RENDER_PROFILES)) {
    assert.ok(app.includes(`${key}: { scale: '${renderScale * 100}%', ao: '${ambientOcclusion[0].toUpperCase() + ambientOcclusion.slice(1)}' }`));
  }
  // Headset apps draw through WebXR and have no Render section; a bundled app's is locked.
  assert.match(app, /if \(m\?\.kind !== 'app' \|\| isHeadset\(m\)\) return '';/);
  assert.match(app, /const locked = !!p\.readOnly/);
  // Saved only when different from the defaults, so an untouched app keeps no rendering field.
  assert.match(app, /key === 'antialias' && value === 'auto'\) delete rendering\[key\]/);
  assert.match(app, /rendering: Object\.keys\(rendering\)\.length \? rendering : undefined/);
});

test('every run and package carries the app\'s rendering choice', () => {
  const panel = read('../src/panel.ts'), runner = read('../src/host-runner.ts'), staging = read('../src/package-staging.ts'), server = read('../src/server.ts');
  // Browser preview and native built runs: launch parameters; native dev runs: the runner adds them to the dev URL.
  assert.match(panel, /for \(const \[key, value\] of renderingLaunchParameters\(m\.rendering\)\) url\.searchParams\.set\(key, value\);/);
  assert.match(panel, /renderingLaunchParameters\(m\.rendering\)\.map\(\(\[key, value\]\) => `&\$\{key\}=\$\{encodeURIComponent\(value\)\}`\)/);
  const nativeRequest = /await this\.runner\.start\(\{([\s\S]*?)\n\s*\}\);/.exec(panel.slice(panel.indexOf('private async runNative(')))?.[1];
  assert.ok(nativeRequest);
  assert.match(nativeRequest, /\.\.\.\(m\.rendering \? \{ rendering: m\.rendering \} : \{\}\)/);
  assert.match(runner, /for \(const \[key, value\] of renderingLaunchParameters\(req\.rendering\)\) devUrl\.searchParams\.set\(key, value\);/);
  // Packages and publications stamp the page; the panel's built preview page is stamped too.
  assert.equal(panel.match(/\.\.\.\(m\.rendering \? \{ rendering: m\.rendering \} : \{\}\)/g)?.length, 3);
  assert.match(staging, /if \(options\.rendering\) document = renderingDocument\(document, options\.rendering\);/);
  assert.match(server, /html = renderingDocument\(html, usable\(p\)\.rendering\);/);
});
