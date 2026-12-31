import test from 'node:test';
import assert from 'node:assert/strict';
import inventory from './fixtures/panel-routes.json' with { type: 'json' };
import { createDispatcher, match, type Route } from '../src/platform/routes.ts';
import { createPanelRoutes } from '../src/features/index.ts';
import { testPanelFeaturePorts } from './fixtures/panel-route-ports.ts';
import { LEGACY_OUTSIDE_RUN_TABLE } from './fixtures/panel-routes-legacy.ts';

const routes = createPanelRoutes(testPanelFeaturePorts());

// Source: the approved server-feature split requires literal-first dispatch and a side-effect-free route inventory.
test('approved panel route inventory resolves registered features without invoking handlers', () => {
  const matchOnlyRoutes = routes.map(route => ({ ...route, handle: () => assert.fail('route inventory must not invoke handlers') }));
  const dispatcher = createDispatcher(matchOnlyRoutes);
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
    if (LEGACY_OUTSIDE_RUN_TABLE.has(`${row.method} ${row.path}`)) {
      assert.equal(result, undefined, `${row.method} ${row.path} stays outside the run table until its owner moves`);
      continue;
    }
    if (!registeredFeatures.has(row.feature)) {
      assert.equal(result, undefined, `${row.method} ${row.path} belongs to an unregistered feature`);
      continue;
    }
    assert.ok(result, `${row.method} ${row.path} should match`);
    assert.equal(result.route.feature, row.feature, `${row.method} ${row.path} owner`);
    assert.equal(result.route.discovery, row.discovery, `${row.method} ${row.path} discovery policy`);
  }
  for (const route of routes) {
    assert.ok(inventory.some(row => row.method === route.method && match([route], row.method, row.path)), `${route.method} ${route.path} needs an inventory row`);
  }
});

test('approved panel route matcher captures nested rest paths after literals and requires a tail', () => {
  const nested: Route = { method: 'GET', path: 'projects/:project/assets/:file*', feature: 'projects', discovery: 'wait', handle: () => assert.fail('matching must not invoke handlers') };
  assert.deepEqual(match([nested], 'GET', 'projects/sample/assets/icons/preview.svg')?.params, { project: 'sample', file: 'icons/preview.svg' });
  assert.equal(match([nested], 'GET', 'projects/sample/assets'), undefined);
  const broad: Route = { method: 'GET', path: 'calibration/:path*', feature: 'calibration', discovery: 'independent', handle: () => assert.fail('matching must not invoke handlers') };
  const tools: Route = { method: 'GET', path: 'calibration/tools/:path*', feature: 'calibration', discovery: 'independent', handle: () => assert.fail('matching must not invoke handlers') };
  assert.equal(match([broad, tools], 'GET', 'calibration/tools/assets/tag36h11-0.svg')?.route, tools);
  assert.equal(match([tools], 'GET', 'calibration/tools'), undefined);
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

// Source: the approved pure move keeps the encoded plugin paths the panel's gate accepted; other features keep raw literals.
test('encoded literals match only the plugin routes that accepted them', () => {
  const dispatcher = createDispatcher(routes);
  const discovery = dispatcher.match('GET', 'plugins/%64iscovery');
  assert.equal(discovery?.route.path, 'plugins/discovery');
  assert.equal(discovery?.route.discovery, 'independent');
  const icon = dispatcher.match('GET', 'plugins/manage/example/%69con');
  assert.equal(icon?.route.path, 'plugins/manage/:id/icon');
  assert.equal(icon?.route.discovery, 'independent');
  assert.equal(icon?.params.id, 'example');
  assert.equal(dispatcher.match('GET', '%6Eavigation'), undefined, 'a navigation literal stays raw and unmatched');
});
