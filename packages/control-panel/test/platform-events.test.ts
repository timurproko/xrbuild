import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import type { ServerResponse } from 'node:http';
import { EventHub } from '../src/http.ts';
import { EventBus } from '../src/platform/events.ts';

test('a browser event reaches EventHub synchronously with its original name and payload', () => {
  const events = new EventBus();
  const hub = new EventHub();
  const writes: string[] = [];
  const response = Object.assign(new EventEmitter(), {
    writeHead() {},
    write(value: string) { writes.push(value); return true; },
    end() {},
  }) as unknown as ServerResponse;
  hub.forward(events);
  hub.attach(response);
  const payload = { projectId: 'demo' };
  events.emit('projects-changed', payload);
  assert.equal(writes.at(-1), `event: projects-changed\ndata: ${JSON.stringify(payload)}\n\n`);
});
