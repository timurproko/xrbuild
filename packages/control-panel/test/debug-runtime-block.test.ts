import assert from 'node:assert/strict';
import test from 'node:test';
import { runtimeBlock } from '../ui/features/debug/runtime-block.ts';
import type { HeadsetStatus } from '../src/headset-adb.ts';

const quest = { name: 'Meta Quest 3', transport: 'usb' as const };
const status = (runtime?: HeadsetStatus['runtime']): HeadsetStatus => ({ tools: true, quest, reason: null, problem: false, ...(runtime ? { runtime } : {}) });
const terms = 'https://developer.oculus.com/licenses/oculussdk/';

test('Headset VR and MR Play is blocked with the reason and the fix when XR Build Dev cannot be used', () => {
  assert.equal(runtimeBlock(null), null);
  assert.equal(runtimeBlock(status()), null, 'an unread runtime never blocks');
  assert.equal(runtimeBlock(status({ installed: true, termsUrl: terms })), null);
  assert.match(runtimeBlock(status({ installed: false, termsUrl: terms }))!, /not installed on this Quest\. Install it under Headset/);
  assert.match(runtimeBlock(status({ installed: false, termsUrl: terms, unverified: true, reason: 'XR Build Dev could not be checked: Java JDK is not installed' }))!, /Java JDK is not installed\. Open Headset Setup/);
  assert.match(runtimeBlock(status({ installed: false, termsUrl: terms, reason: 'signed by another PC' }))!, /signed by another PC\. Reinstall/);
  assert.equal(runtimeBlock({ ...status({ installed: false, termsUrl: terms }), quest: null }), null, 'no Quest is the Quest row to report');
});
