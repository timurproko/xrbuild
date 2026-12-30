import test from 'node:test';
import assert from 'node:assert/strict';
import { liveSwitchUnavailableReason } from './engine.mjs';

test('Mode comparison explains why live switching is unavailable', () => {
  assert.equal(liveSwitchUnavailableReason('no-ar'), 'Mixed reality is not available in this browser.');
  assert.equal(liveSwitchUnavailableReason('opt-out'), 'This app does not allow passthrough background switching.');
  assert.equal(liveSwitchUnavailableReason('recovery'), 'Mode cannot be changed in this VR session. Stop and start again to use MR.');
  assert.equal(liveSwitchUnavailableReason('not reported'), 'No reason was reported.');
});
