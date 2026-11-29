import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeMessage, MSG_DEBUG_OVERLAY } from '../src/protocol.ts';

test('overlay state is a bounded boolean, separate from debug topic messages', () => {
  const b = new Uint8Array(17); b[0] = MSG_DEBUG_OVERLAY; b[1] = 2;
  assert.equal((decodeMessage(b.buffer) as { visible: boolean }).visible, false);
  b[16] = 1;
  assert.equal((decodeMessage(b.buffer) as { visible: boolean }).visible, true);
  b[16] = 2; assert.equal(decodeMessage(b.buffer), null);
  assert.equal(decodeMessage(b.slice(0, 16).buffer), null);
});
