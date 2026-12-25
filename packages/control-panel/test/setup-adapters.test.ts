import assert from 'node:assert/strict';
import { test } from 'node:test';
import { panelSetupAdapter } from '../ui/features/hands/hands-mesh-setup.js';
import { packagedSetupAdapter } from '../ui/features/console/packaged-setup.js';
import { surfacePrerequisite } from './user-prerequisite.fixture.ts';

test('panel refresh, reinstall, consent and recovery retain authoring behavior', async t => {
  let plan: any = { label: 'CPU runtime', destination: 'home', items: [], downloadBytes: 0, installedBytes: 0, consent: 'consent-one' };
  const requests: any[] = [];
  t.mock.method(globalThis, 'fetch', async (route: string, options: any) => {
    requests.push([route, options?.body && JSON.parse(options.body)]);
    return Response.json(route.endsWith('setup-plan') ? plan : { state: 'done' });
  });
  const adapter = panelSetupAdapter({ owner: 'workspace:surface', label: 'Surface' });
  assert.equal(adapter.canCancel, true, 'panel downloads remain cancellable');
  assert.equal((await adapter.plan()).installText, 'Install');
  assert.equal((await adapter.install(null, () => {})).done, true);
  assert.deepEqual(requests[1], ['/api/hands/postprocessing/setup', { owner: 'workspace:surface', consent: 'consent-one' }]);
  plan = { ...plan, installed: true };
  assert.equal((await adapter.plan()).installText, 'Reinstall');
  plan = { ...plan, refresh: true };
  assert.match((await adapter.plan()).message, /checks it again.*nothing is downloaded/);
  assert.equal((await adapter.plan()).installText, 'Install');
  assert.match(adapter.error(new Error('choose Rebuild'), 'install').output, /XR Build menu/);
  assert.equal(adapter.error(new Error('broken'), 'plan').message, 'Could not read the setup plan.');
});
test('packaged adapter accepts only bounded normalized host results and never exposes raw errors', async () => {
  let selected: any = { token: 'input-one', name: 'surface.zip', size: 3 }, result: any = { state: 'available' };
  const bridge = { choose: async () => selected, install: async () => result, cancel: async () => {}, hide() {} };
  const adapter = packagedSetupAdapter(surfacePrerequisite(), bridge);
  assert.equal(adapter.canCancel, false, 'first-run exposes no cancellation control');
  assert.equal((await adapter.choose()).name, 'surface.zip');
  assert.equal((await adapter.install(selected, () => {})).done, true);
  result = { state: 'failed' }; assert.deepEqual(await adapter.install(selected, () => {}), { done: false, retry: true, cancelled: false, message: 'Install failed. Choose a file and try again.', output: 'Install failed. Choose a file and try again.' });
  result = { state: 'cancelled' }; assert.equal((await adapter.install(selected, () => {})).cancelled, true);
  result = { state: 'candidate' }; await assert.rejects(adapter.install(selected, () => {}));
  selected = { ...selected, path: 'C:/archive.zip' }; await assert.rejects(adapter.choose());
  selected = { token: 'input-one', name: '../archive.zip', size: 3 }; await assert.rejects(adapter.choose());
  assert.doesNotMatch(JSON.stringify(adapter.error(new Error('private absolute path'))), /private absolute path/);
  const changed: any = surfacePrerequisite(); changed.texts.css = 'color:red'; assert.throws(() => packagedSetupAdapter(changed, bridge));
});
