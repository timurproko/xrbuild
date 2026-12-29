import test from 'node:test';
import assert from 'node:assert/strict';
import { createDispatcher, isPassiveRequest } from '../src/platform/routes.ts';
import { routes } from '../src/features/index.ts';

// Source: the approved server-feature split requires route-level discovery and passive-request policy.
test('approved panel route discovery uses its route policy for reads and writes', async () => {
  const dispatcher = createDispatcher(routes);
  const events: string[] = [];
  const actions = {
    wait: async (allowStale: boolean) => { events.push(`wait:${allowStale}`); return false; },
    synchronize: async () => { events.push('sync'); },
  };
  const prepare = async (method: string, path: string) => {
    const matched = dispatcher.match(method, path);
    assert.ok(matched, `${method} ${path} is a registered route`);
    await dispatcher.prepare(matched.route, method, actions);
  };

  await prepare('HEAD', 'panel-extensions/routes');
  assert.deepEqual(events, ['wait:false']);
  events.length = 0;
  await prepare('POST', 'panel-extensions/routes');
  assert.deepEqual(events, ['sync']);
  events.length = 0;
  await prepare('GET', 'workspace');
  assert.deepEqual(events, []);
});

test('route passive overrides keep page reports passive and explicit actions active', () => {
  assert.equal(isPassiveRequest('/api/app-rendering'), true);
  assert.equal(isPassiveRequest('/api/ordinary', { passive: true }), true);
  assert.equal(isPassiveRequest('/api/app-rendering', { passive: false }), false);
});
