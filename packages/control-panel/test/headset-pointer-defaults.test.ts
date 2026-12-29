import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_POINTER_LOOK } from '@app/runtime';
import { POINTER_DEFAULTS, POINTER_DOT_SCALE, POINTER_DOT_STYLES, POINTER_FIELDS, pointerLook } from '../ui/shared/models/headset-pointer.ts';
import { POINTER_DOT_STYLES as RUNTIME_STYLES } from '@app/runtime';

// Intent: the Pointer tab starts at today's look. The page cannot import the runtime's TypeScript, so one test keeps its copy equal.
test('the Pointer tab defaults, styles and form fields are the runtime\'s', () => {
  assert.deepEqual(POINTER_DEFAULTS, DEFAULT_POINTER_LOOK);
  assert.deepEqual(POINTER_DOT_STYLES.map(style => style.value), [...RUNTIME_STYLES]);
  assert.deepEqual(Object.values(POINTER_FIELDS).sort(), Object.keys(DEFAULT_POINTER_LOOK).sort());
  assert.equal(POINTER_DOT_SCALE.default, DEFAULT_POINTER_LOOK.dotScale);
  assert.deepEqual(pointerLook({ dotScale: 3 }, undefined, { dotColor: undefined }), { ...DEFAULT_POINTER_LOOK, dotScale: 3 }, 'later layers win, undefined keeps the layer below');
});
