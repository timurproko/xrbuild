import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as main from '../index.ts';
import * as browserTypes from '../delivered-input.ts';
import type { DeliveredAppInputV1 } from '../delivered-input.ts';
import type { PanelExtensionCapabilities } from '../index.ts';

test('delivered input addition exposes finite limits, not producer registration', () => {
  assert.equal(main.DELIVERED_INPUT_LIMITS.records, 64);
  assert.equal(main.DELIVERED_INPUT_LIMITS.bytes, 1024 * 1024);
  assert.equal(main.DELIVERED_INPUT_LIMITS.aggregateBytes, 4 * 1024 * 1024);
  assert.equal(Object.isFrozen(main.DELIVERED_INPUT_LIMITS), true);
  assert.equal('DeliveredAppInputBroker' in main, false);
  assert.equal('DeliveredProducer' in main, false);
  assert.deepEqual(Object.keys(browserTypes), []);
  assert.equal(main.PLUGIN_API_VERSION, 1);
});
test('capability remains optional in published extension context', () => {
  const capabilities: PanelExtensionCapabilities = {};
  const capability: DeliveredAppInputV1 | undefined = capabilities.deliveredAppInputV1;
  assert.equal(capability, undefined);
});
