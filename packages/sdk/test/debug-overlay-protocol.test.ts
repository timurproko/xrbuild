import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HostChannel } from '../src/channel.ts';
import { FakeSocket } from './fixtures.ts';
import type { HostInfo } from '../src/host.ts';
import { decodeMessage, MSG_DEBUG_OVERLAY } from '../src/protocol.ts';

test('overlay state is a bounded boolean, separate from debug topic messages', () => {
  const b = new Uint8Array(17); b[0] = MSG_DEBUG_OVERLAY; b[1] = 2;
  assert.equal((decodeMessage(b.buffer) as { visible: boolean }).visible, false);
  b[16] = 1;
  assert.equal((decodeMessage(b.buffer) as { visible: boolean }).visible, true);
  b[16] = 2; assert.equal(decodeMessage(b.buffer), null);
  assert.equal(decodeMessage(b.slice(0, 16).buffer), null);
});

test('host channel delivers visibility state to the SDK hook without treating it as topic data', () => {
  const socket = new FakeSocket('ws://fixture');
  const channel = new HostChannel({ channel: { url: 'ws://fixture' }, hostNow: () => 0 } as HostInfo, { createSocket: () => socket });
  const states: boolean[] = [];
  const off = channel.onDebugOverlay(message => states.push(message.visible));
  socket.open();
  const b = new Uint8Array(17); b[0] = MSG_DEBUG_OVERLAY; b[1] = 2;
  socket.receive(b.buffer); b[16] = 1; socket.receive(b.buffer);
  assert.deepEqual(states, [false, true]); assert.equal(channel.counts.debug, 0);
  off(); socket.receive(b.buffer); assert.deepEqual(states, [false, true]);
  channel.close();
});
