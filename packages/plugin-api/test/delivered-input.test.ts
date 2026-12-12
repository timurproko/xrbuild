import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as main from '../index.ts';
import * as browserTypes from '../delivered-input.ts';
import type { DeliveredAppInputV1, DeliveredControl, DeliveredControlEvent, DeliveredEvent, DeliveredSource } from '../delivered-input.ts';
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
test('applied-control types are type-only: control events and readiness need no runtime export', () => {
  // Compile-time inventory: consumers narrow events by kind/phase and read readiness from the source snapshot.
  const frontier = (event: DeliveredEvent): number | null => event.kind === 'control' && event.phase === 'applied' ? event.sequence : null;
  const uncertainAfter = (event: DeliveredControlEvent): number | null => event.phase === 'intent' ? event.afterSequence : null;
  const ready = (source: Pick<DeliveredSource, 'captureReady' | 'control'>): boolean => source.captureReady && source.control.supported && source.control.known;
  const control: DeliveredControl = { supported: true, paused: false, known: true, revision: 0, commandId: null, appliedSequence: null };
  assert.equal(ready({ captureReady: true, control }), true); assert.equal(typeof frontier, 'function'); assert.equal(typeof uncertainAfter, 'function');
  assert.deepEqual(Object.keys(browserTypes), []);
});
