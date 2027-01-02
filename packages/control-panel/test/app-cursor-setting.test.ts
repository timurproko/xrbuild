import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateManifest } from '../src/projects.ts';
import { validateRunOverrides, withRunSettings } from '../src/project-run-settings.ts';
import { parsePortableRunValues } from '../src/portable-run-values.ts';
import { CURSOR_STYLES } from '@app/runtime';
import { handPolicyDocument } from '../src/hand-policy-document.ts';

const app = { name: 'sample', kind: 'app', entry: 'dist', target: 'host', display: 'desktop', inputs: ['mouse'] };

test("an app's cursor is one of the runtime's cursor styles", () => {
  for (const cursor of CURSOR_STYLES) assert.deepEqual(validateManifest({ ...app, cursor }, '.').filter(e => e.field === 'cursor'), [], cursor);
  assert.deepEqual(validateManifest(app, '.').filter(e => e.field === 'cursor'), [], 'cursor is optional');
  assert.equal(validateManifest({ ...app, cursor: 'laser' }, '.').filter(e => e.field === 'cursor').length, 1);
  assert.equal(validateManifest({ ...app, cursor: 3 }, '.').filter(e => e.field === 'cursor').length, 1);
});

test("an app's cursor scale is 1 to 5 in steps of 0.1; one stored below 1 from before stays valid and reads as 1", () => {
  const errors = (cursorScale: unknown) => validateManifest({ ...app, cursorScale }, '.').filter(e => e.field === 'cursorScale').length;
  for (const value of [1, 1.5, 2.5, 5, 0.5]) assert.equal(errors(value), 0, String(value));
  for (const value of [5.1, 1.05, 0, -1, '2', null]) assert.equal(errors(value), 1, String(value));
  // The app's chosen scale is a Run setting (Mouse) now, checked the same way; a bundled app's personal settings refuse it.
  assert.deepEqual(parsePortableRunValues('desktop', { mouse: { cursorScale: 2.5 } }), { mouse: { cursorScale: 2.5 } });
  assert.throws(() => parsePortableRunValues('desktop', { mouse: { cursorScale: 9 } }));
  assert.throws(() => validateRunOverrides({ cursorScale: 2.5 }), /unsupported field/);
  const project = { id: 'sample', origin: 'bundled', readOnly: true, manifest: { ...app, cursorScale: 2 } } as any;
  const values = { inputs: ['mouse'], display: 'desktop', fullscreen: false, monitor: 0 } as any;
  assert.equal(withRunSettings(project, { revision: 'r', defaults: values, overrides: {}, values: { ...values, cursorScale: 3 } } as any).manifest!.cursorScale, 2, 'a scale stored there before is ignored');
});

test("a read-only app's cursor is chosen in its Run settings; a personal override stored before is ignored", () => {
  assert.deepEqual(parsePortableRunValues('browser', { mouse: { cursor: 'ring-dot' } }), { mouse: { cursor: 'ring-dot' } });
  assert.throws(() => parsePortableRunValues('browser', { mouse: { cursor: 'laser' } }));
  assert.throws(() => validateRunOverrides({ cursor: 'ring-dot' }), /unsupported field/, 'the cursor is a Run setting now, not a personal one');
  const project = { id: 'sample', origin: 'bundled', readOnly: true, manifest: { ...app, cursor: 'ring' } } as any;
  const values = { inputs: ['mouse'], display: 'desktop', fullscreen: false, monitor: 0 } as any;
  const settings = (cursor?: string) => ({ revision: 'r', defaults: values, overrides: {}, values: { ...values, ...(cursor ? { cursor } : {}) } });
  assert.equal(withRunSettings(project, settings('ring-dot')).manifest!.cursor, 'ring', 'one stored there before is ignored');
  assert.equal(withRunSettings(project, settings()).manifest!.cursor, 'ring', 'no override keeps the manifest value');
  assert.equal('cursor' in withRunSettings({ ...project, manifest: app }, settings()).manifest!, false, 'unset stays unset');
});

test('the scene cursor drawing module stands alone, so the panel can serve it for the preview', async () => {
  const fs = await import('node:fs/promises'), path = await import('node:path'), { REPO } = await import('../src/env.ts');
  const source = await fs.readFile(path.join(REPO, 'packages/runtime/src/interaction/core/cursor-drawing.ts'), 'utf8');
  assert.doesNotMatch(source, /^import /m, 'no imports: three.js stays out of the panel page');
  assert.match(await fs.readFile(path.join(REPO, 'packages/runtime/src/interaction/core/cursor.ts'), 'utf8'), /from '\.\/cursor-drawing\.ts'/, 'the runtime draws from the same module');
});

test("a Headset app's Environment is a color; a View type or preset a test build saved opens as Color", () => {
  const headset = (environment: unknown) => ({ ...app, target: 'headset', display: 'headset', inputs: ['hands'], headset: { environment } });
  const errors = (environment: unknown) => validateManifest(headset(environment), '.').filter(e => /environment/.test(e.field));
  assert.deepEqual(errors({ color: '#336699' }), []);
  assert.deepEqual(errors({ view: 'hdr', preset: 'studio' }), [], 'an app.json saved with HDR still opens');
  assert.equal(errors({ color: 'blue' }).length, 1);
  assert.deepEqual(parsePortableRunValues('headset', { general: { environment: { view: 'hdr', preset: 'studio', color: '#336699' } } }), { general: { environment: { color: '#336699' } } });
  assert.equal(handPolicyDocument('<p/>', 'off', undefined, false, true, { hands: false, controllers: true, handRay: false, controllerModels: 'off', mode: 'vr', environment: { color: '#336699' } }).includes('"environment":{"color":"#336699"}'), true);
  assert.equal(handPolicyDocument('<p/>', 'off', undefined, false, true, { hands: false, controllers: true, handRay: false, controllerModels: 'off', mode: 'mr', environment: { color: '#336699' } }).includes('environment'), false, 'a fixed MR delivery stamps no Color');
  // Build and Publish stamp the saved MR look for a fixed MR delivery and leave it out of a fixed VR one.
  const fixed = (mode: 'vr' | 'mr') => handPolicyDocument('<p/>', 'off', undefined, false, true, { hands: false, controllers: true, handRay: false, controllerModels: 'off', mode, environment: { color: '#336699', brightness: 50, tintStrength: 25 } as never });
  assert.equal(fixed('mr').includes('"environment":{"mr":{"brightness":50,"tint":"#ff9a4a","strength":25}}'), true, 'a fixed MR delivery stamps the look alone');
  assert.equal(fixed('vr').includes('"environment":{"color":"#336699"}') && !fixed('vr').includes('"mr"'), true, 'a fixed VR delivery stamps the Color alone');
});
