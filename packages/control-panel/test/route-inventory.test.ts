import test from 'node:test';
import assert from 'node:assert/strict';
import inventory from './fixtures/panel-routes.json' with { type: 'json' };
import { createDispatcher, match, type Route } from '../src/platform/routes.ts';
import { routes } from '../src/features/index.ts';

// Source: the approved server-feature split requires literal-first dispatch and a side-effect-free route inventory.
test('approved panel route inventory resolves registered features without invoking handlers', () => {
  const dispatcher = createDispatcher(routes);
  const registeredFeatures = new Set(routes.map(route => route.feature));
  const routeKeys = routes.map(route => `${route.method} ${route.path}`);
  assert.equal(new Set(routeKeys).size, routes.length, 'the table has one owner per method and path');
  const inventoryKeys = inventory.map(row => `${row.method} ${row.path}`);
  assert.equal(new Set(inventoryKeys).size, inventory.length, 'the approved inventory has one row per route');
  for (const projectId of ['archive', 'bundled:archive', 'workspace:archive']) {
    assert.ok(inventory.some(row => row.path.startsWith(`projects/${projectId}/`)), `the inventory includes ${projectId} project examples`);
  }
  for (const row of inventory) {
    const result = dispatcher.match(row.method, row.path);
    if (!registeredFeatures.has(row.feature)) {
      assert.equal(result, undefined, `${row.method} ${row.path} belongs to an unregistered feature`);
      continue;
    }
    assert.ok(result, `${row.method} ${row.path} should match`);
    assert.equal(result.route.feature, row.feature, `${row.method} ${row.path} owner`);
  }
  for (const route of routes) {
    assert.ok(inventory.some(row => row.method === route.method && match([route], row.method, row.path)), `${route.method} ${route.path} needs an inventory row`);
  }
});

test('approved panel route metadata preserves discovery classifications', () => {
  const dispatcher = createDispatcher(routes);
  const workspace = dispatcher.match('GET', 'workspace')?.route;
  assert.equal(workspace?.discovery, 'independent');
  assert.equal(dispatcher.match('GET', 'navigation')?.route.discovery, 'wait');
  assert.equal(dispatcher.match('GET', 'debug')?.route.discovery, 'wait');
  assert.equal(dispatcher.match('POST', 'debug/session')?.route.discovery, 'sync');
  assert.equal(dispatcher.match('GET', 'calibration')?.route.discovery, 'wait');
  assert.equal(dispatcher.match('POST', 'calibration/capture')?.route.discovery, 'sync');
  assert.equal(dispatcher.match('GET', 'browser/auto-fullscreen')?.route.discovery, 'wait');
  assert.equal(dispatcher.match('POST', 'browser/auto-fullscreen')?.route.discovery, 'sync');
  assert.equal(dispatcher.match('POST', 'workspace/open-folder')?.route.discovery, 'independent');
  assert.equal(dispatcher.match('POST', 'workspace/create')?.route.discovery, 'sync');
});

test('approved panel route matching gives literal segments precedence over parameters', () => {
  const param: Route = { method: 'GET', path: 'projects/:project/settings', feature: 'projects', discovery: 'wait', handle: () => undefined };
  const literal: Route = { method: 'GET', path: 'projects/new/settings', feature: 'workspace', discovery: 'sync', handle: () => undefined };
  assert.equal(match([param, literal], 'GET', 'projects/new/settings')?.route, literal);

  const laterLiteral: Route = { method: 'GET', path: 'projects/:project/archive/:action', feature: 'projects', discovery: 'wait', handle: () => undefined };
  const earlierLiteral: Route = { method: 'GET', path: 'projects/example/:kind/:action', feature: 'workspace', discovery: 'sync', handle: () => undefined };
  assert.equal(match([laterLiteral, earlierLiteral], 'GET', 'projects/example/archive/delete')?.route, earlierLiteral);
  assert.equal(match([param], 'GET', 'projects/my%20app/settings')?.params.project, 'my app');
  assert.equal(match([param], 'GET', 'projects/%E0%A4%A/settings'), undefined);
});
