import assert from 'node:assert/strict';
import test from 'node:test';
import { runtimeBlock } from '../ui/shared/models/runtime-block.ts';
import { FOREIGN_RUNTIME } from '../src/headset-adb.ts';

const terms = 'https://developer.oculus.com/licenses/oculussdk/';

// XR Build Dev's Prerequisites row offers Install or Update itself; only what those cannot fix needs a reason and a fix.
test('Headset VR and MR Play is blocked with the reason and the fix when XR Build Dev cannot be used', () => {
  assert.equal(runtimeBlock(null), null);
  assert.equal(runtimeBlock(undefined), null, 'an unread runtime never blocks');
  assert.equal(runtimeBlock({ installed: true, termsUrl: terms }), null);
  assert.equal(runtimeBlock({ installed: false, termsUrl: terms }), null, 'the row\'s Install is the fix');
  assert.equal(runtimeBlock({ installed: false, termsUrl: terms, unverified: true, reason: 'XR Build Dev could not be checked: Java JDK is not installed' }),
    'XR Build Dev could not be checked: Java JDK is not installed. Install what is missing under Headset setup');
  assert.equal(runtimeBlock({ installed: false, termsUrl: terms, reason: FOREIGN_RUNTIME }), FOREIGN_RUNTIME, 'a copy another PC signed names its own fix');
});
