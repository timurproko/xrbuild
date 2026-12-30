import test from 'node:test';
import assert from 'node:assert/strict';
import { modeResults } from './engine.mjs';

// The approved live Mode plan requires both switches to appear in the comparison's single log.
test('Mode comparison reports each confirmed live switch and its time', () => {
  const lines = modeResults([{ mode: 'vr', name: 'VR', reading: {
    lane: 'XR Build Dev', drawn: true, fellBack: false, stillRunning: true,
    switches: [{ mode: 'mr', elapsedMs: 1200 }, { mode: 'vr', elapsedMs: 800 }],
  } }]);
  assert.ok(lines.includes('    Live switch to MR: confirmed in 1200 ms'));
  assert.ok(lines.includes('    Live switch to VR: confirmed in 800 ms'));
});

test('The approved Mode plan reports an unavailable live switch as untested', () => {
  const lines = modeResults([{ mode: 'mr', name: 'MR', reading: {
    lane: 'Meta Browser', drawn: true, fellBack: true, stillRunning: true, switches: [], unavailableReason: 'no-ar',
  } }]);
  assert.ok(lines.includes('    Live switches not tested: no-ar'));
});
