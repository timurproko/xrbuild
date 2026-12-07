import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateManifest } from '../src/projects.ts';
import { validateRunOverrides, withRunSettings } from '../src/project-run-settings.ts';
import { CURSOR_STYLES } from '../../runtime/src/cursor-style.ts';

const app = { name: 'sample', kind: 'app', entry: 'dist', target: 'host', display: 'desktop', inputs: ['mouse'] };

test("an app's cursor is one of the runtime's cursor styles", () => {
  for (const cursor of CURSOR_STYLES) assert.deepEqual(validateManifest({ ...app, cursor }, '.').filter(e => e.field === 'cursor'), [], cursor);
  assert.deepEqual(validateManifest(app, '.').filter(e => e.field === 'cursor'), [], 'cursor is optional');
  assert.equal(validateManifest({ ...app, cursor: 'laser' }, '.').filter(e => e.field === 'cursor').length, 1);
  assert.equal(validateManifest({ ...app, cursor: 3 }, '.').filter(e => e.field === 'cursor').length, 1);
});

test("a read-only app's cursor override is validated and applied over its manifest", () => {
  assert.deepEqual(validateRunOverrides({ cursor: 'ring-dot' }), { cursor: 'ring-dot' });
  assert.throws(() => validateRunOverrides({ cursor: 'laser' }));
  const project = { id: 'sample', origin: 'bundled', readOnly: true, manifest: { ...app, cursor: 'ring' } } as any;
  const values = { inputs: ['mouse'], display: 'desktop', fullscreen: false, monitor: 0 } as any;
  const settings = (cursor?: string) => ({ revision: 'r', defaults: values, overrides: {}, values: { ...values, ...(cursor ? { cursor } : {}) } });
  assert.equal(withRunSettings(project, settings('ring-dot')).manifest!.cursor, 'ring-dot', 'the override wins');
  assert.equal(withRunSettings(project, settings()).manifest!.cursor, 'ring', 'no override keeps the manifest value');
  assert.equal('cursor' in withRunSettings({ ...project, manifest: app }, settings()).manifest!, false, 'unset stays unset');
});

test('the scene cursor drawing module stands alone, so the panel can serve it for the preview', async () => {
  const fs = await import('node:fs/promises'), path = await import('node:path'), { REPO } = await import('../src/env.ts');
  const source = await fs.readFile(path.join(REPO, 'packages/runtime/src/interaction/core/cursor-drawing.ts'), 'utf8');
  assert.doesNotMatch(source, /^import /m, 'no imports: three.js stays out of the panel page');
  assert.match(await fs.readFile(path.join(REPO, 'packages/runtime/src/interaction/core/cursor.ts'), 'utf8'), /from '\.\/cursor-drawing\.ts'/, 'the runtime draws from the same module');
});
