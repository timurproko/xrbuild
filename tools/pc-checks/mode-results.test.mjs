import test from 'node:test';
import assert from 'node:assert/strict';
import { liveSwitchUnavailableReason } from './engine.mjs';

test('Live Mode unavailable reasons use the panel sentences', () => {
  assert.equal(liveSwitchUnavailableReason('no-ar'), 'Mixed reality is not available in this browser.');
  assert.equal(liveSwitchUnavailableReason('opt-out'), 'This app does not allow passthrough background switching.');
  assert.equal(liveSwitchUnavailableReason('recovery'), 'Output cannot be changed in this VR session. Stop and start again to use MR.');
  assert.equal(liveSwitchUnavailableReason('not reported'), 'No reason was reported.');
});
