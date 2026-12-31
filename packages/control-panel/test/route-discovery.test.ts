import test from 'node:test';
import assert from 'node:assert/strict';
import inventory from './fixtures/panel-routes.json' with { type: 'json' };
import { createDispatcher, isPassiveRequest } from '../src/platform/routes.ts';
import { createPanelRoutes } from '../src/features/index.ts';
import { testPanelFeaturePorts } from './fixtures/panel-route-ports.ts';
import { LEGACY_OUTSIDE_RUN_TABLE } from './fixtures/panel-routes-legacy.ts';

const routes = createPanelRoutes(testPanelFeaturePorts());

// Source: the approved server-feature split requires every registered route to preserve main's gate policy.
test('approved panel route discovery follows the main-derived inventory for every registered route', async () => {
  const dispatcher = createDispatcher(routes);
  const registeredFeatures = new Set(routes.map(route => route.feature));
  const events: string[] = [];
  const actions = {
    wait: async (allowStale: boolean) => { events.push(`wait:${allowStale}`); return false; },
    synchronize: async () => { events.push('sync'); },
  };
  for (const row of inventory) {
    if (!registeredFeatures.has(row.feature) || LEGACY_OUTSIDE_RUN_TABLE.has(`${row.method} ${row.path}`)) continue;
    const matched = dispatcher.match(row.method, row.path);
    assert.ok(matched, `${row.method} ${row.path} is a registered route`);
    assert.equal(matched.route.discovery, row.discovery, `${row.method} ${row.path} policy matches the baseline inventory`);
    events.length = 0;
    await dispatcher.prepare(matched.route, row.method, actions);
    const expected = row.discovery === 'independent'
      ? []
      : ['GET', 'HEAD'].includes(row.method) && row.discovery !== 'sync'
        ? [`wait:${row.discovery === 'wait-stale'}`]
        : ['sync'];
    assert.deepEqual(events, expected, `${row.method} ${row.path} preparation`);
  }
});

test('route passive overrides keep page reports passive and explicit actions active', () => {
  assert.equal(isPassiveRequest('/api/app-rendering'), true);
  assert.equal(isPassiveRequest('/api/ordinary', { passive: true }), true);
  assert.equal(isPassiveRequest('/api/app-rendering', { passive: false }), false);
});
