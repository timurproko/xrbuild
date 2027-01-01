import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { dialogSettings } from './dialog-copy.mjs';
import { renderSetting } from './render-results.mjs';

test('Debug Tests setting progress uses concise names and values', () => {
  assert.equal(dialogSettings(['Anti-aliasing', true]), 'Anti-aliasing: On');
  assert.equal(renderSetting({ renderScale: 1.5 }), 'Render scale: 150%');
  assert.equal(renderSetting({ antialias: 'on' }), 'Anti-aliasing: On');
});
