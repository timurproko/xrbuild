import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  MAX_WRITE_ATTEMPTS, acknowledge, emptySaveState, enqueueEdits, failure, fieldChanges, overlayManifest, prepareWrite, retryBase, shouldRetry, withBase, withShownPublication, writeBatch,
} from '../ui/shared/models/settings-save-state.js';

const freeze = <T>(value: T): T => {
  if (value instanceof Map) { for (const item of value.values()) freeze(item); return Object.freeze(value); }
  if (value && typeof value === 'object') { for (const item of Object.values(value)) freeze(item); return Object.freeze(value); }
  return value;
};
const edit = (path: string[], before: unknown, after: unknown, rollbackOnError = false) => ({ path, before, after, rollbackOnError });
const state = (base: any, edits: ReturnType<typeof edit>[], error: unknown = null) =>
  freeze({ base, edits: new Map(edits.map(e => [JSON.stringify(e.path), e])), error });
const plain = (s: any) => ({ base: s.base, edits: [...s.edits.values()], error: s.error });
/** A frozen state must come out unchanged: Map contents are compared, since freezing cannot stop Map.set. */
const unchanged = (s: any) => { const snapshot = JSON.stringify([s.base, [...s.edits], s.error]); return () => assert.equal(JSON.stringify([s.base, [...s.edits], s.error]), snapshot, 'input mutated'); };

test('field changes recurse into objects and treat arrays and removals as one value', () => {
  assert.deepEqual(fieldChanges(freeze({ a: 1, h: { x: true, y: 1 }, l: [1] }), freeze({ a: 1, h: { x: false, y: 1 }, l: [2], n: 'v' })), [
    { path: ['h', 'x'], before: true, after: false }, { path: ['l'], before: [1], after: [2] }, { path: ['n'], before: undefined, after: 'v' },
  ]);
  assert.deepEqual(fieldChanges(freeze({ h: { x: true } }), freeze({})), [{ path: ['h'], before: { x: true }, after: undefined }]);
});

test('enqueue: parent delete, child set, siblings and alternation merge at the shallower path with the whole intended subtree', () => {
  const base = { name: 'Demo', headset: { controllers: false } };
  const cases: { name: string; steps: [any, any, boolean?][]; edits: ReturnType<typeof edit>[]; overlay: any }[] = [
    { name: 'parent delete then child set keeps the whole subtree',
      steps: [[base, { name: 'Demo' }], [{ name: 'Demo' }, { name: 'Demo', headset: { handRay: true } }]],
      edits: [edit(['headset'], { controllers: false }, { handRay: true })], overlay: { name: 'Demo', headset: { handRay: true } } },
    { name: 'alternating on/off/on ends on',
      steps: [[{ name: 'Demo' }, { name: 'Demo', headset: { handRay: true } }], [{ name: 'Demo', headset: { handRay: true } }, { name: 'Demo' }],
        [{ name: 'Demo' }, { name: 'Demo', headset: { handRay: true } }]],
      edits: [edit(['headset'], { controllers: false }, { handRay: true })], overlay: { name: 'Demo', headset: { handRay: true } } },
    { name: 'simultaneous Controllers change and a sibling name edit stay separate',
      steps: [[base, { name: 'Other', headset: { controllers: false } }], [base, { name: 'Demo', headset: { controllers: true } }]],
      edits: [edit(['name'], 'Demo', 'Other'), edit(['headset', 'controllers'], false, true)], overlay: { name: 'Other', headset: { controllers: true } } },
    { name: 'child then parent delete replaces the child at the parent path',
      steps: [[base, { name: 'Demo', headset: { controllers: true } }], [{ name: 'Demo', headset: { controllers: true } }, { name: 'Demo' }]],
      edits: [edit(['headset'], { controllers: false }, undefined)], overlay: { name: 'Demo' } },
    { name: 'a rollback intent survives a merge with a later non-live edit',
      steps: [[base, { name: 'Demo' }, true], [{ name: 'Demo' }, { name: 'Demo', headset: { handRay: true } }]],
      edits: [edit(['headset'], { controllers: false }, { handRay: true }, true)], overlay: { name: 'Demo', headset: { handRay: true } } },
  ];
  for (const c of cases) {
    let s: any = state(base, []);
    for (const [before, after, rollbackOnError] of c.steps) { const check = unchanged(s); s = enqueueEdits(s, freeze(structuredClone(before)), freeze(structuredClone(after)), { rollbackOnError }); check(); freeze(s); }
    assert.deepEqual(plain(s), { base, edits: c.edits, error: null }, c.name);
    assert.deepEqual(overlayManifest(s, freeze(structuredClone(base))), c.overlay, c.name);
  }
});

test('enqueue creates a queue confirmed at before, keeps a pending before and clears the error', () => {
  const first = enqueueEdits(undefined, freeze({ inputs: [] }), freeze({ inputs: ['mouse'] }));
  assert.deepEqual(plain(first), { base: { inputs: [] }, edits: [edit(['inputs'], [], ['mouse'])], error: null });
  const failed = state({ inputs: [] }, [edit(['inputs'], [], ['mouse'])], new Error('x'));
  assert.deepEqual(plain(enqueueEdits(failed, freeze({ inputs: ['mouse'] }), freeze({ inputs: ['keyboard'] }))), { base: { inputs: [] }, edits: [edit(['inputs'], [], ['keyboard'])], error: null });
  assert.deepEqual(plain(emptySaveState(freeze({ a: 1 }))), { base: { a: 1 }, edits: [], error: null });
});

test('prepareWrite applies intent over the latest manifest or reports a conflict', () => {
  const cases = [
    { name: 'unchanged field', batch: [edit(['inputs'], [], ['mouse'])], latest: { inputs: [], other: 1 }, out: { manifest: { inputs: ['mouse'], other: 1 } } },
    { name: 'already at after', batch: [edit(['inputs'], [], ['mouse'])], latest: { inputs: ['mouse'] }, out: { manifest: { inputs: ['mouse'] } } },
    { name: 'removal and nested set', batch: [edit(['headset'], { c: false }, undefined), edit(['plugins', 't', 'q'], undefined, 2)], latest: { headset: { c: false }, plugins: { t: { u: 5 } } },
      out: { manifest: { plugins: { t: { u: 5, q: 2 } } } } },
    { name: 'changed elsewhere', batch: [edit(['name'], 'A', 'B'), edit(['inputs'], [], ['replay'])], latest: { name: 'A', inputs: ['keyboard'] },
      out: { conflict: { field: 'inputs', message: 'Not saved: inputs changed in another editor. Retry to apply your choice, or Reload to use saved settings.' } } },
  ];
  for (const c of cases) {
    const batch = freeze(c.batch.map(e => [JSON.stringify(e.path), e])) as any;
    assert.deepEqual(prepareWrite(batch, freeze(c.latest)), c.out, c.name);
  }
});

test('shouldRetry allows only stale-manifest 409s, up to three attempts', () => {
  const stale = freeze({ status: 409, data: { details: { stale: 'manifest' } } });
  assert.equal(MAX_WRITE_ATTEMPTS, 3);
  const cases: [unknown, number, boolean][] = [
    [stale, 0, true], [stale, 1, true], [stale, 2, false],
    [{ status: 409, data: { details: { needsConfirm: 'publication-route' } } }, 0, false], [{ status: 409 }, 0, false], [{ status: 400 }, 0, false],
    [new Error('network'), 0, false], [undefined, 0, false],
  ];
  for (const [error, attempt, expected] of cases) assert.equal(shouldRetry(error, attempt), expected, JSON.stringify([error, attempt]));
});

test('acknowledge settles written intent, keeps newer intent and rebases overlapping before-values on the saved manifest', () => {
  const saved = freeze({ name: 'After', headset: { handRay: true }, inputs: ['mouse'] });
  const cases = [
    { name: 'written edit settles; untouched pending edit keeps its before',
      s: state({}, [edit(['name'], 'Before', 'After'), edit(['display'], 'desktop', 'panel')]), batch: [edit(['name'], 'Before', 'After')],
      edits: [edit(['display'], 'desktop', 'panel')] },
    { name: 'stale ACK does not replace a newer intent for the same path, which now starts from the saved value',
      s: state({}, [edit(['inputs'], [], ['mouse', 'keyboard'])]), batch: [edit(['inputs'], [], ['mouse'])],
      edits: [edit(['inputs'], ['mouse'], ['mouse', 'keyboard'])] },
    { name: 'pending parent of a written child rebases on the saved subtree',
      s: state({}, [edit(['headset'], { controllers: false }, undefined, true)]), batch: [edit(['headset', 'handRay'], undefined, true)],
      edits: [edit(['headset'], { handRay: true }, undefined, true)] },
  ];
  for (const c of cases) {
    const check = unchanged(c.s), batch = freeze(c.batch.map(e => [JSON.stringify(e.path), e])) as any;
    assert.deepEqual(plain(acknowledge(c.s, batch, saved)), { base: saved, edits: c.edits, error: null }, c.name);
    check();
  }
});

test('writeBatch copies, withBase confirms a read without touching intent', () => {
  const s = state({ a: 1 }, [edit(['a'], 1, 2)]);
  const batch = writeBatch(s);
  assert.deepEqual(batch, [['["a"]', edit(['a'], 1, 2)]]); assert.notEqual(batch[0][1], s.edits.get('["a"]'));
  assert.deepEqual(plain(withBase(s, freeze({ a: 5 }))), { base: { a: 5 }, edits: [edit(['a'], 1, 2)], error: null });
});

test('failure reverts live intent, keeps the error while recoverable edits remain', () => {
  const error = new Error('refused'), base = { name: 'Server', inputs: [] };
  const cases = [
    { name: 'only live intent: reverted, error cleared', edits: [edit(['inputs'], [], ['mouse'], true)], kept: [], error: null, rolledBack: base },
    { name: 'live and recoverable: live reverted, error kept', edits: [edit(['inputs'], [], ['mouse'], true), edit(['name'], 'Server', 'Edited')],
      kept: [edit(['name'], 'Server', 'Edited')], error, rolledBack: { name: 'Edited', inputs: [] } },
    { name: 'nothing live: error kept, no rollback', edits: [edit(['name'], 'Server', 'Edited')], kept: [edit(['name'], 'Server', 'Edited')], error, rolledBack: null },
  ];
  for (const c of cases) {
    const s = state(base, c.edits), check = unchanged(s), out = failure(s, error);
    assert.deepEqual({ ...plain(out.state), rolledBack: out.rolledBack }, { base, edits: c.kept, error: c.error, rolledBack: c.rolledBack }, c.name);
    check();
  }
});

test('retryBase takes every before-value from the latest manifest and clears the error; discard is the absent state', () => {
  const s = state({ inputs: [] }, [edit(['inputs'], [], ['replay']), edit(['headset'], { c: 1 }, undefined)], new Error('conflict')), check = unchanged(s);
  assert.deepEqual(plain(retryBase(s, freeze({ inputs: ['keyboard'] }))), { base: { inputs: [] }, edits: [edit(['inputs'], ['keyboard'], ['replay']), edit(['headset'], undefined, undefined)], error: null });
  check();
  const retried = retryBase(s, freeze({ inputs: ['keyboard'] }));
  assert.deepEqual(prepareWrite(writeBatch(retried), freeze({ inputs: ['keyboard'] })), { manifest: { inputs: ['replay'] } });
  assert.deepEqual(overlayManifest(undefined, freeze({ inputs: ['simulated'] })), { inputs: ['simulated'] });
});

// ---- Migration audit (task 3.6): run-switch-instant- and settings-writer-cross-field-browser traces ----
test('five quick Hand ray presses while the first write is held end on, also after that write is acknowledged', () => {
  const off = { name: 'Demo' }, on = { name: 'Demo', headset: { handRay: true } };
  let s: any = enqueueEdits(undefined, freeze(off), freeze(on));
  const first = writeBatch(s);
  let shown = overlayManifest(s, freeze(off));
  for (const [next, expected] of [[off, off], [on, on], [off, off], [on, on]]) {
    s = freeze(enqueueEdits(s, freeze(structuredClone(shown)), freeze(structuredClone(next))));
    shown = overlayManifest(s, freeze(off));
    assert.deepEqual(shown, expected, 'each press shows at once');
  }
  s = acknowledge(s, first, freeze(on));
  assert.deepEqual(overlayManifest(s, freeze(on)), on, 'five presses end on');
});

test('Hand ray on (held), off, Controllers on, Hand ray on keeps both last choices', () => {
  const base = { name: 'Demo', headset: { controllers: false } }, ray = { name: 'Demo', headset: { controllers: false, handRay: true } };
  let s: any = enqueueEdits(undefined, freeze(base), freeze(ray));
  const first = writeBatch(s);
  let shown: any = overlayManifest(s, freeze(base));
  for (const next of [{ name: 'Demo', headset: { controllers: false } }, { name: 'Demo' }, { name: 'Demo', headset: { handRay: true } }]) {
    s = enqueueEdits(s, freeze(structuredClone(shown)), freeze(next));
    shown = overlayManifest(s, freeze(base));
  }
  assert.deepEqual(shown, { name: 'Demo', headset: { handRay: true } });
  s = acknowledge(s, first, freeze(ray));
  const final = prepareWrite(writeBatch(s), freeze(ray)).manifest;
  assert.notEqual(final?.headset?.controllers, false, 'the last Controllers choice (on) is saved');
  assert.equal(final?.headset?.handRay, true, 'the last Hand ray choice (on) is saved');
});

// settings-writer-cross-field-browser: "changing Controllers while a Hand ray write is held keeps both last choices".
// Move the ACK through every edit boundary; assert the entire final subtree, not just two booleans.
for (const ackAfter of [1, 2, 3, 4]) test(`migration overlapping edits: first ACK after edit ${ackAfter}`, () => {
  const base = freeze({ name: 'Demo', headset: { controllers: false } });
  const firstSaved = freeze({ name: 'Demo', headset: { controllers: false, handRay: true } });
  const steps = [firstSaved, base, freeze({ name: 'Demo' }), freeze({ name: 'Demo', headset: { handRay: true } })];
  let s: any, batch: ReturnType<typeof writeBatch>, confirmed: any = base, shown: any = base;
  for (const [index, next] of steps.entries()) {
    const check = s && unchanged(s);
    s = freeze(enqueueEdits(s, shown, next));
    check?.();
    if (index === 0) batch = writeBatch(s);
    shown = overlayManifest(s, confirmed);
    assert.deepEqual(shown, next, `edit ${index + 1} is visible before a write completes`);
    if (index + 1 === ackAfter) {
      s = freeze(acknowledge(s, batch!, firstSaved));
      confirmed = firstSaved;
      assert.deepEqual(overlayManifest(s, confirmed), next, 'older ACK cannot replace the last intent');
    }
  }
  const finalBatch = writeBatch(s), prepared = prepareWrite(finalBatch, confirmed);
  assert.deepEqual(prepared, { manifest: { name: 'Demo', headset: { handRay: true } } });
  s = acknowledge(s, finalBatch, freeze(prepared.manifest!));
  assert.deepEqual(plain(s), { base: { name: 'Demo', headset: { handRay: true } }, edits: [], error: null }, 'second ACK drains busy intent without another edit');
  assert.deepEqual(overlayManifest(s, prepared.manifest!), { name: 'Demo', headset: { handRay: true } });
});

// settings-save-browser mixed case: external sibling changes rebase, overlapping changes conflict, Retry uses fresh base.
const CONFLICT_ROWS = [
  { name: 'external name', latest: { name: 'External name', inputs: ['mouse'] }, expected: { manifest: { name: 'External name', inputs: ['keyboard'] } } },
  { name: 'already saved input', latest: { name: 'External name', inputs: ['keyboard'] }, expected: { manifest: { name: 'External name', inputs: ['keyboard'] } } },
  { name: 'external input conflict', latest: { name: 'External name', inputs: [] }, expected: { conflict: { field: 'inputs', message: 'Not saved: inputs changed in another editor. Retry to apply your choice, or Reload to use saved settings.' } } },
];
for (const row of CONFLICT_ROWS) test(`migration queued input save: ${row.name}`, () => {
  const before = freeze({ name: 'Original', inputs: ['mouse'] });
  const pending = freeze(enqueueEdits(undefined, before, freeze({ name: 'Original', inputs: ['keyboard'] })));
  const latest = freeze(row.latest), snapshot = JSON.stringify(latest);
  assert.deepEqual(prepareWrite(writeBatch(pending), latest), row.expected);
  const failed = failure(pending, new Error('conflict')).state;
  assert.deepEqual(overlayManifest(failed, latest), { name: 'External name', inputs: ['keyboard'] }, 'recoverable intent stays visible');
  const retried = retryBase(failed, latest);
  assert.deepEqual(prepareWrite(writeBatch(retried), latest), { manifest: { name: 'External name', inputs: ['keyboard'] } });
  assert.equal(JSON.stringify(latest), snapshot);
});

// XR2-677: a publisher chosen while the first publication save runs was written without the app's id (400 "publication ID is invalid").
test('a publisher chosen while the first publication save runs is written with the pending publication id', () => {
  const served = freeze({ name: 'UI Kit', kind: 'app' });
  const id = 'bc7aeb26-ae20-492e-a5c7-f0d0cd95445e';
  const pending = { enabled: true, publisher: 'local-test', id, slug: 'ui-kit', routes: { 'local-test': 'ui-kit' } };
  const shown = freeze({ ...served, publication: pending });
  const next = { ...shown, publication: { enabled: true, publisher: 'production-web', id, slug: 'ui-kit', routes: { 'local-test': 'ui-kit', 'production-web': 'ui-kit' } } };
  const fieldLevel = overlayManifest(enqueueEdits(emptySaveState(shown), shown, next), served);
  assert.equal(fieldLevel.publication.id, undefined, 'the field-level write drops the unchanged id');
  assert.deepEqual(withShownPublication(fieldLevel, next.publication).publication, next.publication);
  assert.deepEqual(withShownPublication({ ...served, publication: next.publication }, next.publication).publication, next.publication, 'a write that carries the id is left as it is');
});
