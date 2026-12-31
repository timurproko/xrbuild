import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { dialogSettings } from './dialog-copy.mjs';
import { liveRenderMessage } from './render-results.mjs';

test('Debug Tests setting progress uses concise names and values', () => {
  assert.equal(dialogSettings(['Anti-aliasing', true]), 'Anti-aliasing: On');
  assert.equal(liveRenderMessage({ renderScale: 1.5 })[2], 'Render scale: 150%');
  assert.equal(liveRenderMessage({ antialias: 'on' })[2], 'Anti-aliasing: On');
});
