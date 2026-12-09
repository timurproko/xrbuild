import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateManifest } from '../src/projects.ts';
import { validateRunOverrides, withRunSettings } from '../src/project-run-settings.ts';

const app = { name: 'sample', kind: 'app', entry: 'dist', target: 'webxr' };
const fields = (extra: Record<string, unknown>) => validateManifest({ ...app, ...extra }, '.').map(e => e.field).filter(f => f.startsWith('controller'));
const USER = 'c-5f0c7c64-1c1e-4f5e-9d0b-2a7c4b8e9f10';

test("an app's controllerMapping is a built-in or saved schema id", () => {
  for (const id of ['default', 'left-handed', 'trigger-only', USER]) assert.deepEqual(fields({ controllerMapping: id }), [], id);
  assert.deepEqual(fields({}), [], 'optional');
  for (const bad of ['Default', 'c-1', 3, null]) assert.deepEqual(fields({ controllerMapping: bad }), ['controllerMapping'], String(bad));
});

test("an app's controllerActions are checked entry by entry", () => {
  assert.deepEqual(fields({ controllerActions: [{ id: 'fire', label: 'Fire', kind: 'button' }, { id: 'zoom', label: 'Zoom', kind: 'axis' }] }), []);
  assert.deepEqual(fields({ controllerActions: [{ id: 'fire', label: 'Fire', kind: 'button' }, { id: 'fire', label: 'Fire', kind: 'trigger' }] }),
    ['controllerActions[1].id', 'controllerActions[1].kind']);
  assert.deepEqual(fields({ controllerActions: [{ id: 'grab', label: 'x'.repeat(41), kind: 'button' }] }), ['controllerActions[0].id', 'controllerActions[0].label']);
  assert.deepEqual(fields({ controllerActions: Array.from({ length: 33 }, (_, i) => ({ id: `a${i}`, label: 'A', kind: 'button' })) }), ['controllerActions']);
  const [error] = validateManifest({ ...app, controllerActions: [{ id: 'fire', label: 'Fire', kind: 'trigger' }] }, '.').filter(e => e.field.startsWith('controller'));
  assert.match(error!.message, /^controllerActions\[0\]\.kind: expected button or axis/);
});

test("a bundled app keeps its schema choice as a personal run setting over its manifest", () => {
  assert.deepEqual(validateRunOverrides({ controllerMapping: USER }), { controllerMapping: USER });
  assert.throws(() => validateRunOverrides({ controllerMapping: 'mine' }));
  const project = { id: 'sample', origin: 'bundled', readOnly: true, manifest: { ...app, controllerMapping: 'trigger-only' } } as any;
  const values = { inputs: [], display: 'desktop', fullscreen: false, monitor: 0 } as any;
  const settings = (controllerMapping?: string) => ({ revision: 'r', defaults: values, overrides: {}, values: { ...values, ...(controllerMapping ? { controllerMapping } : {}) } });
  assert.equal(withRunSettings(project, settings(USER)).manifest!.controllerMapping, USER, 'the personal choice wins');
  assert.equal(withRunSettings(project, settings()).manifest!.controllerMapping, 'trigger-only', 'no choice keeps the manifest value');
  assert.equal('controllerMapping' in withRunSettings({ ...project, manifest: app }, settings()).manifest!, false, 'unset stays unset');
});
