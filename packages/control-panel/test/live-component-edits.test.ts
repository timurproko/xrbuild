import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LiveComponentEdits } from '../ui/shared/models/live-component-edits.js';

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

test('review 13: refusing the newer edit while the older is pending shows the older, never Default, then the accepted one', () => {
  // No override yet: the app shows its saved Default (accent).
  const edits = new LiveComponentEdits();
  const shown: unknown[] = [];
  const glass = edits.begin({ kit: { material: 'Glass' } }); shown.push(edits.settings());
  const hardware = edits.begin({ kit: { material: 'Hardware' } }); shown.push(edits.settings());
  edits.refuse(hardware); shown.push(edits.settings());
  edits.accept(glass, { kit: { material: 'Glass' } }); shown.push(edits.settings());
  assert.deepEqual(shown, [{ kit: { material: 'Glass' } }, { kit: { material: 'Hardware' } }, { kit: { material: 'Glass' } }, { kit: { material: 'Glass' } }],
    'Glass, Hardware, back to the pending Glass, Glass: never the Default in between');
});

test('every outstanding edit of a field stays until it settles, in send order', () => {
  const edits = new LiveComponentEdits({ kit: { material: 'Plain' } });
  const a = edits.begin({ kit: { material: 'Glass' } });
  const b = edits.begin({ kit: { material: 'Hardware' } });
  const c = edits.begin({ kit: { material: 'Metal' } });
  edits.refuse(c);
  assert.deepEqual(edits.settings(), { kit: { material: 'Hardware' } }, 'the newest still pending');
  edits.refuse(b);
  assert.deepEqual(edits.settings(), { kit: { material: 'Glass' } });
  edits.refuse(a);
  assert.deepEqual(edits.settings(), { kit: { material: 'Plain' } }, 'nothing pending: the last accepted value');
});

test('review 14: the newest edit shows once accepted, even while an older one is still pending', () => {
  const edits = new LiveComponentEdits();
  const shown: unknown[] = [];
  const glass = edits.begin({ kit: { material: 'Glass' } });
  const hardware = edits.begin({ kit: { material: 'Hardware' } }); shown.push(edits.settings());
  edits.accept(hardware, { kit: { material: 'Hardware' } }); shown.push(edits.settings());
  edits.refuse(glass); shown.push(edits.settings());
  assert.deepEqual(shown, [{ kit: { material: 'Hardware' } }, { kit: { material: 'Hardware' } }, { kit: { material: 'Hardware' } }], 'never Glass after Hardware was chosen');
});

test('both answer orders for Glass then Hardware show Hardware throughout', () => {
  for (const order of [['hardware', 'glass'], ['glass', 'hardware']] as const) {
    const edits = new LiveComponentEdits();
    const tickets = { glass: edits.begin({ kit: { material: 'Glass' } }), hardware: edits.begin({ kit: { material: 'Hardware' } }) };
    for (const name of order) {
      edits.accept(tickets[name], { kit: { material: name === 'glass' ? 'Glass' : 'Hardware' } });
      assert.deepEqual(edits.settings(), { kit: { material: 'Hardware' } }, `${order.join(' then ')}: after ${name}`);
    }
  }
});
