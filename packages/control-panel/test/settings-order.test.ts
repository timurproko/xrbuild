// The Settings sections' saved order, as pure data: what an earlier version saved reads as today's sections, and a
// drag among the visible tabs keeps every hidden tab's saved place.
import assert from 'node:assert/strict';
import test from 'node:test';
import { settingsOrder } from '../ui/shared/models/run-model.js';
import { mergedTabOrder } from '../ui/design-system/enhancers/tab-reorder.js';

// The card registers these in this order (ui/features/settings/registry.ts); App is a card of its own, not a section.
const SECTIONS = ['general', 'mouse', 'hands', 'debug', 'render'];

test('an unsaved or unreadable order is the registered order', () => {
  assert.deepEqual(settingsOrder(null, SECTIONS), SECTIONS);
  assert.deepEqual(settingsOrder('render', SECTIONS), SECTIONS, 'an unreadable value is the default');
});

test('an old order migrates: RUN is GENERAL, unknown, library, controller, App and repeated keys drop, missing ones follow', () => {
  assert.deepEqual(settingsOrder(['render', 'run', 'library:bundled:ui-kit', 'left', 'right', 'app', 'mouse', 'mouse', 42], SECTIONS), ['render', 'general', 'mouse', 'hands', 'debug']);
  assert.deepEqual(settingsOrder(['debug', 'general'], SECTIONS), ['debug', 'general', 'mouse', 'hands', 'render']);
});

test('a reorder of the visible tabs keeps the hidden ones in their saved slots', () => {
  const saved = ['general', 'mouse', 'hands', 'debug', 'render'];
  assert.deepEqual(mergedTabOrder(saved, ['render', 'general', 'mouse']), ['render', 'general', 'hands', 'debug', 'mouse'], 'Hands and Debug stay where they were');
  assert.deepEqual(mergedTabOrder(saved, ['general', 'mouse', 'hands', 'debug', 'render']), saved, 'no change keeps the order');
  assert.deepEqual(mergedTabOrder(['mouse', 'mouse', 'general'], ['general', 'mouse', 'render']), ['general', 'mouse', 'render'], 'repeats drop and a new tab follows');
});
