import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LiveComponentEdits } from '../ui/live-component-edits.js';

// Review 12: live UI Kit edits overlap and finish in any order. A refused older edit must not erase a newer accepted one.

test('a refused older edit leaves a newer accepted value: Glass then Hardware, Hardware accepted, Glass refused', () => {
  const edits = new LiveComponentEdits({ kit: { material: 'Plain' } });
  const glass = edits.begin({ kit: { material: 'Glass' } });
  assert.deepEqual(edits.settings(), { kit: { material: 'Glass' } }, 'shown at once');
  const hardware = edits.begin({ kit: { material: 'Hardware' } });
  assert.deepEqual(edits.settings(), { kit: { material: 'Hardware' } });
  edits.accept(hardware, { kit: { material: 'Hardware' } });
  edits.refuse(glass);
  assert.deepEqual(edits.settings(), { kit: { material: 'Hardware' } }, 'the panel shows what the app keeps');
});

test('an older answer does not overwrite a newer edit still on the way', () => {
  const edits = new LiveComponentEdits({ kit: { material: 'Plain' } });
  const glass = edits.begin({ kit: { material: 'Glass' } });
  const hardware = edits.begin({ kit: { material: 'Hardware' } });
  edits.accept(glass, { kit: { material: 'Glass' } });
  assert.deepEqual(edits.settings(), { kit: { material: 'Hardware' } }, 'the newer edit keeps showing');
  edits.accept(hardware, { kit: { material: 'Hardware' } });
  assert.deepEqual(edits.settings(), { kit: { material: 'Hardware' } });
});

test('a refusal puts back only its own field, to the value the run last accepted', () => {
  const edits = new LiveComponentEdits({ kit: { material: 'Plain', tint: 'blue' } });
  const material = edits.begin({ kit: { material: 'Glass', tint: 'blue' } });
  const tint = edits.begin({ kit: { material: 'Glass', tint: 'red' } });
  edits.accept(tint, { kit: { material: 'Plain', tint: 'red' } });
  assert.deepEqual(edits.settings(), { kit: { material: 'Glass', tint: 'red' } }, 'Glass is still on the way');
  edits.refuse(material);
  assert.deepEqual(edits.settings(), { kit: { material: 'Plain', tint: 'red' } }, 'only the material goes back; the accepted tint stays');
});

test('a refused newest edit goes back once, to the last accepted value, and a field never set is dropped', () => {
  const edits = new LiveComponentEdits({ kit: { material: 'Plain' } });
  const glass = edits.begin({ kit: { material: 'Glass' } });
  edits.accept(glass, { kit: { material: 'Glass' } });
  const hardware = edits.begin({ kit: { material: 'Hardware' } });
  edits.refuse(hardware);
  assert.deepEqual(edits.settings(), { kit: { material: 'Glass' } });
  const fresh = new LiveComponentEdits();
  fresh.refuse(fresh.begin({ kit: { material: 'Glass' } }));
  assert.deepEqual(fresh.settings(), {}, 'falls back to the app\'s saved value');
});

test('a refused older edit keeps a newer edit that is still on the way', () => {
  const edits = new LiveComponentEdits({ kit: { material: 'Plain' } });
  const glass = edits.begin({ kit: { material: 'Glass' } });
  const hardware = edits.begin({ kit: { material: 'Hardware' } });
  edits.refuse(glass);
  assert.deepEqual(edits.settings(), { kit: { material: 'Hardware' } }, 'no flick back to Plain while Hardware is pending');
  edits.accept(hardware, { kit: { material: 'Hardware' } });
  assert.deepEqual(edits.settings(), { kit: { material: 'Hardware' } });
});
