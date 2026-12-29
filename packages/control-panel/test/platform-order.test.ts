import assert from 'node:assert/strict';
import test from 'node:test';
import { horizontalDropSlot, unchangedHorizontalDrop } from '../ui/design-system/enhancers/horizontal-drop.js';
import { platformOrderFor, platformOrderAfterDrop, orderedPlatformChoices } from '../ui/shared/models/platform-order.ts';
import { PLATFORM_SLOT_MAPPING } from '../ui/shared/models/platform-declarations.ts';

test('shared drop geometry accepts gaps, vertical-independent positions and both ends, with no-op neighbours', () => {
  const items = [0, 1, 2].map(index => ({ getBoundingClientRect: () => ({ left: index * 90, right: index * 90 + 80, width: 80 }) }));
  assert.deepEqual(horizontalDropSlot(items, -200), { tab: items[0], where: 'before' });
  assert.deepEqual(horizontalDropSlot(items, 1000), { tab: items[2], where: 'after' });
  assert.deepEqual(horizontalDropSlot(items, 85), { tab: items[0], where: 'after' });
  assert.equal(unchangedHorizontalDrop(items, items[1], horizontalDropSlot(items, 100)), true);
  assert.equal(unchangedHorizontalDrop(items, items[1], horizontalDropSlot(items, 85)), true);
  assert.equal(unchangedHorizontalDrop(items, items[0], horizontalDropSlot(items, 1000)), false);
});

// Platform targets spec: compatibility orders are projections; only an explicit order on that surface overrides them.
test('each surface inherits the current shared positions until that surface has been reordered', () => {
  const old = { platformOrder: ['host:station', 'host:', 'webxr:'], platformOrders: { run: ['host:', 'webxr:headset', 'webxr:'], build: ['host:station', 'host:'] } };
  assert.deepEqual(platformOrderFor(old, 'run'), ['host:', 'webxr:headset', 'webxr:']);
  assert.deepEqual(platformOrderFor(old, 'build'), ['host:', 'webxr:headset', 'host:station']);
  const layout = { ...old, platformSlots: ['headset', 'desktop', 'alt'], platformTabOrders: { build: ['host:station', 'webxr:headset', 'host:'] } };
  assert.deepEqual(platformOrderFor(layout, 'display'), ['webxr:headset', 'host:', 'webxr:']);
  assert.deepEqual(platformOrderFor(layout, 'build'), ['host:station', 'webxr:headset', 'host:']);
  const mapping = { ...PLATFORM_SLOT_MAPPING, custom: { run: 'webxr:extra', build: 'host:extra' } };
  assert.deepEqual(platformOrderFor({ platformSlots: ['custom', 'desktop', 'alt', 'headset'] }, 'build', mapping),
    ['host:extra', 'host:', 'host:station', 'webxr:headset']);
});

test('a drop saves visible choices in order without losing the position of a hidden choice', () => {
  const layout = { platformTabOrders: { build: ['host:', 'webxr:headset', 'host:station'] } };
  const order = platformOrderAfterDrop(layout, ['host:station', 'host:openxr', 'host:'], 'build');
  assert.deepEqual(order, ['host:station', 'webxr:headset', 'host:openxr', 'host:']);
  assert.deepEqual(orderedPlatformChoices(['host:', 'host:station', 'host:openxr', 'webxr:headset', 'host:steamvr'],
    { platformTabOrders: { build: order } }, 'build'), ['host:station', 'webxr:headset', 'host:openxr', 'host:', 'host:steamvr']);
});
