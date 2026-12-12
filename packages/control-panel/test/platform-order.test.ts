import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { componentSettingsFixture } from './component-settings.fixture.ts';
import { horizontalDropSlot, unchangedHorizontalDrop } from '../ui/horizontal-drop.js';
import { platformOrderFor, platformSlotsFor, platformSlotsAfterDrop, orderedPlatformChoices } from '../ui/platform-order.js';
import { PLATFORM_SLOT_MAPPING } from '../ui/platform-declarations.js';

test('shared drop geometry accepts gaps, vertical-independent positions and both ends, with no-op neighbours', () => {
  const items = [0, 1, 2].map(index => ({ getBoundingClientRect: () => ({ left: index * 90, right: index * 90 + 80, width: 80 }) }));
  assert.deepEqual(horizontalDropSlot(items, -200), { tab: items[0], where: 'before' });
  assert.deepEqual(horizontalDropSlot(items, 1000), { tab: items[2], where: 'after' });
  assert.deepEqual(horizontalDropSlot(items, 85), { tab: items[0], where: 'after' });
  assert.equal(unchangedHorizontalDrop(items, items[1], horizontalDropSlot(items, 100)), true);
  assert.equal(unchangedHorizontalDrop(items, items[1], horizontalDropSlot(items, 85)), true);
  assert.equal(unchangedHorizontalDrop(items, items[0], horizontalDropSlot(items, 1000)), false);
});

test('paired slots migrate from Run, map across surfaces, and leave unmapped platforms in declaration order', () => {
  const old = { platformOrder: ['host:station', 'host:', 'webxr:'], platformOrders: { run: ['host:', 'webxr:headset', 'webxr:'], build: ['host:station', 'host:'] } };
  assert.deepEqual(platformSlotsFor(old), ['desktop', 'headset', 'alt'], 'Run wins over disagreeing Build and legacy arrays');
  const first = { platformSlots: platformSlotsAfterDrop(old, ['webxr:headset', 'host:', 'webxr:'], 'run') };
  assert.deepEqual(platformOrderFor(first, 'run'), ['webxr:headset', 'host:', 'webxr:']);
  assert.deepEqual(platformOrderFor(first, 'build'), ['webxr:headset', 'host:', 'host:station']);
  const next = { platformSlots: platformSlotsAfterDrop(first, ['host:station', 'webxr:headset', 'host:'], 'build') };
  assert.deepEqual(platformOrderFor(next, 'run'), ['webxr:', 'webxr:headset', 'host:']);
  assert.deepEqual(platformOrderFor(next, 'build'), ['host:station', 'webxr:headset', 'host:']);
  assert.deepEqual(orderedPlatformChoices(['webxr:unknown-a', 'host:', 'webxr:', 'webxr:unknown-b', 'webxr:headset'], first, 'run'),
    ['webxr:headset', 'host:', 'webxr:', 'webxr:unknown-a', 'webxr:unknown-b']);
  const mapping = { ...PLATFORM_SLOT_MAPPING, custom: { run: 'webxr:extra', build: 'host:extra' } };
  assert.deepEqual(platformOrderFor({ platformSlots: ['custom', 'desktop', 'alt', 'headset'] }, 'build', mapping), ['host:extra', 'host:', 'host:station', 'webxr:headset'], 'pairing is data-driven, not a platform-name branch');
});

test('drops on either surface keep slots of platforms absent there, and dropping the shown order changes nothing', () => {
  const layout = { platformSlots: ['headset', 'desktop', 'alt'] };
  // Run shows no Headset: reordering Desktop and Browser leaves Headset's slot where it was.
  assert.deepEqual(platformSlotsAfterDrop(layout, ['webxr:', 'host:'], 'run'), ['headset', 'alt', 'desktop']);
  assert.deepEqual(platformSlotsAfterDrop(layout, ['host:station', 'webxr:headset'], 'build'), ['alt', 'desktop', 'headset']);
  assert.deepEqual(platformSlotsAfterDrop(layout, ['host:', 'webxr:'], 'run'), ['headset', 'desktop', 'alt'], 'the shown order is the stored order');
  assert.deepEqual(platformSlotsAfterDrop(layout, ['webxr:unknown', 'host:', 'webxr:'], 'run'), ['headset', 'desktop', 'alt'], 'unmapped platforms carry no slot');
  // Two quick drags on different surfaces: the second starts from the first's unconfirmed slots.
  const first = { platformSlots: platformSlotsAfterDrop(layout, ['webxr:', 'webxr:headset', 'host:'], 'run') };
  assert.deepEqual(first.platformSlots, ['alt', 'headset', 'desktop']);
  const second = { platformSlots: platformSlotsAfterDrop(first, ['host:', 'host:station', 'webxr:headset'], 'build') };
  assert.deepEqual([platformOrderFor(second, 'run'), platformOrderFor(second, 'build')],
    [['host:', 'webxr:', 'webxr:headset'], ['host:', 'host:station', 'webxr:headset']]);
});

test('slot order reads do not migrate bytes; explicit saves replace old arrays without moving projects', async t => {
  const f = await componentSettingsFixture(t), route = '/api/layout/platform-slots';
  const initial = (await f.request('GET', '/api/projects')).json;
  const legacy = ['webxr:headset', 'host:', 'webxr:'];
  assert.equal((await f.request('PUT', '/api/layout', { ...initial.layout, platformOrder: legacy, platformOrders: { run: ['host:', 'webxr:headset', 'webxr:'], build: ['host:station', 'host:'] } })).status, 200);
  const before = (await f.request('GET', '/api/projects')).json, file = path.join(f.workspace, 'xrb-panel.json');
  const bytes = await fs.readFile(file, 'utf8'), inherited = (await f.request('GET', route)).json;
  assert.deepEqual(inherited.platformSlots, ['desktop', 'headset', 'alt']);
  assert.equal(await fs.readFile(file, 'utf8'), bytes, 'reads never rewrite older records');
  const slots = ['alt', 'headset', 'desktop'];
  const saved = await f.request('PATCH', route, { revision: before.layout.revision, platformSlots: slots });
  assert.equal(saved.status, 200); assert.deepEqual(saved.json.platformSlots, slots);
  const stored = JSON.parse(await fs.readFile(file, 'utf8'));
  assert.deepEqual(stored.platformSlots, slots); assert.equal(stored.platformOrder, undefined); assert.equal(stored.platformOrders, undefined, 'only one active order remains');
  const after = (await f.request('GET', '/api/projects')).json;
  assert.equal(after.layout.revision, saved.json.revision); assert.deepEqual(after.layout.sections, before.layout.sections);
  const identity = (catalog: any) => catalog.projects.map((p: any) => ({ id: p.id, dir: p.dir, revision: p.manifestRevision, mtime: p.manifestMtimeMs }));
  assert.deepEqual(identity(after), identity(before));
  assert.equal((await f.request('PATCH', route, { revision: before.layout.revision, platformSlots: [] })).status, 409);
  for (const invalid of [['desktop', 'desktop'], ['../source'], ['x/../../source'], [4], null, undefined]) {
    assert.equal((await f.request('PATCH', route, { revision: saved.json.revision, platformSlots: invalid })).status, 400);
  }
  assert.equal((await f.request('PUT', '/api/layout', { ...after.layout, platformSlots: ['../source'] })).status, 400);
  assert.deepEqual((await f.request('GET', route)).json.platformSlots, slots);
});
