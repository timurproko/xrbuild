import assert from 'node:assert/strict';
import { test } from 'node:test';
import { StandInAdb } from './fixtures/stand-in-adb.ts';
import { HeadsetLink } from '../src/headset-adb.ts';
import { headsetRuntimeOutdated } from '../src/headset-runtime-gateway.ts';

// Asked for: Remove is offered only for an installed copy whose build differs from this PC's runtime. This reads the installed build number.
test('the installed XR Build Dev build number comes from the package dump', async () => {
  const adb = new StandInAdb();
  adb.runtimeInstalled = true;
  adb.runtimeVersionCode = 3;
  const link = new HeadsetLink({ run: adb.run, hold: adb.hold, settleMs: 0, wifi: { read: async () => null, write: async () => {} } });
  const serial = await link.connect('cable', () => {});
  const remote = await link.runtimePackage(serial);
  assert.ok(remote);
  assert.equal(await link.runtimeVersion(serial, remote), 3);
});

// A verified older Headset plugin may report no local version: the installed copy that works is then not offered for removal.
test('a copy is outdated only when both build numbers are known and differ', () => {
  assert.equal(headsetRuntimeOutdated(undefined, 3), false);
  assert.equal(headsetRuntimeOutdated(3, null), false);
  assert.equal(headsetRuntimeOutdated(3, 3), false);
  assert.equal(headsetRuntimeOutdated(4, 3), true);
});
