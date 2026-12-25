// How the page decides which Run preset the Settings header checks: the values equal a preset's, compared as PR 3 compares
// them for job admission (the same `matchingPortablePreset`). The page never forces Custom and never matches on availability.
import assert from 'node:assert/strict';
import test from 'node:test';
import { matchingPortablePreset, samePortableValues } from '../ui/shared/models/portable-run-adapter.js';
import { parsePortableRunValues } from '../src/portable-run-values.ts';

const preset = (id: string, values: object) => ({ id, name: id.toUpperCase(), values });

test('false and empty lists are values of their own, not the same as unset', () => {
  assert.equal(samePortableValues({ general: { fullscreen: false } }, {}), false, 'an explicit false is a choice');
  assert.equal(samePortableValues({ general: { inputs: [] } }, {}), false, 'no inputs is a choice too');
  assert.equal(samePortableValues({ general: { inputs: [] } }, { general: { inputs: [] } }), true);
  assert.equal(samePortableValues({ general: { fullscreen: false } }, { general: { fullscreen: false } }), true);
});

test('sets compare as sets once stored: the parser keeps one order for inputs and layouts', () => {
  const a = parsePortableRunValues('desktop', { general: { inputs: ['hand', 'mouse'] }, debug: { layoutIds: ['b', 'a'] } });
  const b = parsePortableRunValues('desktop', { general: { inputs: ['mouse', 'hand'] }, debug: { layoutIds: ['a', 'b'] } });
  assert.equal(samePortableValues(a, b), true);
  assert.equal(samePortableValues({ general: { fullscreen: true, perspective: true } }, { general: { perspective: true, fullscreen: true } }), true, 'key order never matters');
});

test('Perspective is stored as itself, positive, and compared so', () => {
  assert.equal(samePortableValues({ general: { perspective: true } }, { general: { perspective: true } }), true);
  assert.equal(samePortableValues({ general: { perspective: true } }, { general: { perspective: false } }), false);
  assert.equal(samePortableValues({ general: { perspective: true } }, {}), false, 'an explicit Perspective differs from the app\'s own');
});

test('an explicit Render value differs from Inherit even when it equals the authored default', () => {
  assert.equal(samePortableValues({ render: { antialias: 'msaa' } }, {}), false);
  assert.equal(samePortableValues({ render: { antialias: 'msaa' } }, { render: { antialias: 'msaa' } }), true);
});

test('plugin blocks match by their canonical owner, schema and version identity', () => {
  const block = (owner: string, version = '1.0.0', enabled = false) => ({ owner, schema: 'smoothing', schemaVersion: version, values: { enabled } });
  const parsed = (blocks: object[]) => parsePortableRunValues('browser', { plugins: blocks });
  assert.equal(samePortableValues(parsed([block('workspace:tracker')]), parsed([block('workspace:tracker')])), true);
  assert.equal(samePortableValues(parsed([block('workspace:tracker')]), parsed([block('workspace:other')])), false, 'another owner');
  assert.equal(samePortableValues(parsed([block('workspace:tracker')]), parsed([block('workspace:tracker', '2.0.0')])), false, 'another version');
  assert.equal(samePortableValues(parsed([block('workspace:tracker')]), parsed([block('workspace:tracker', '1.0.0', true)])), false, 'other values');
});

test('of two equal presets the previous match stays checked, else the first in list order; a stale hint changes nothing', () => {
  const values = { general: { fullscreen: true } }, list = [preset('a', values), preset('b', values), preset('c', { general: { fullscreen: false } })];
  assert.equal(matchingPortablePreset(list, values, 'b')?.id, 'b', 'the previous match');
  assert.equal(matchingPortablePreset(list, values, undefined)?.id, 'a', 'list order without a hint');
  assert.equal(matchingPortablePreset(list, values, 'gone')?.id, 'a', 'a hint naming no preset');
  assert.equal(matchingPortablePreset(list, values, 'c')?.id, 'a', 'a hint whose values differ');
  assert.equal(matchingPortablePreset([...list].reverse(), values, undefined)?.id, 'b', 'stable: the list\'s own order decides');
  assert.equal(matchingPortablePreset(list, { general: { fullscreen: true, perspective: true } }, 'a'), null, 'no match is Custom');
  assert.equal(matchingPortablePreset([], {}, undefined), null);
});

test('the match ignores whether a choice is available or the app runs: only stored values count', () => {
  const values = { general: { inputs: ['hand'] }, render: { antialias: 'fxaa' } };
  // A preset holding a choice the platform cannot offer now (no hand provider) or a live session still matches by value.
  assert.equal(matchingPortablePreset([preset('a', values)], structuredClone(values), undefined)?.id, 'a');
  // Layouts the library no longer has are left out on both sides once the library is known, and kept while it is not.
  const known = ['kept'];
  assert.equal(samePortableValues({ debug: { layoutIds: ['kept', 'deleted'] } }, { debug: { layoutIds: ['kept'] } }, known), true);
  assert.equal(samePortableValues({ debug: { layoutIds: ['kept', 'deleted'] } }, { debug: { layoutIds: ['kept'] } }, null), false);
});
