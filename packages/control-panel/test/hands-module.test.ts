import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { once } from 'node:events';
import test from 'node:test';
import { createServer } from '../src/server.ts';
import { freePort } from '../src/host-runner.ts';
import { logicalInputNames } from '../ui/shared/models/provider-choice.js';
import { navigationItems } from '../ui/features/shell/navigation.js';
import { validateToolLinks } from '../src/navigation.ts';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { handsMarkup } from './helpers/hands-markup.ts';

test('input presentation has only logical kinds and Hands is always a core destination', () => {
  assert.deepEqual(logicalInputNames(['mouse', 'tracker', 'old-alias', 'simulated', 'replay', 'keyboard']), ['mouse', 'hand', 'keyboard']);
  assert.equal(navigationItems('http://127.0.0.1:5180').find(item => item.id === 'hands')?.href, 'http://127.0.0.1:5180/hands/');
  assert.throws(() => validateToolLinks({ tools: [{ id: 'shadow', label: 'Shadow', route: '/hands/', module: 'tool.mjs' }] }), /overlap/);
});

test('core Hands opens without optional plugins or state creation; retired routes are not found without starting tools', async t => {
  const root = await temporaryDirectory(t, { prefix: 'hands-http' });
  const core = path.join(root, 'core'), workspace = path.join(root, 'missing');
  await fs.mkdir(core);
  const port = await freePort(), app = createServer({ repo: core, workspace, port }); app.server.listen(port, '127.0.0.1'); await once(app.server, 'listening');
  try {
    const address = app.server.address() as { port: number }, base = `http://127.0.0.1:${address.port}`;
    const html = await fetch(base + '/hands/').then(r => r.text());
    assert.match(html, /<div id="hands-app"><\/div>/, 'the page is drawn by its React boot module');
    assert.match(await fetch(base + '/features/hands/boot.tsx').then(r => r.text()), /HandsPage/);
    assert.match(await handsMarkup(), /Skeleton provider/);
    // The rate widget is the shared one (header rates), mounted by its own module in the core shell.
    assert.match(await handsMarkup(), /data-header-rates="hands"/); assert.match(html, /<script type="module" src="\/rev\/[0-9a-f]{16}\/features\/apps\/header-rates\.js"><\/script>/);
    assert.match(await fetch(base + '/features/apps/header-rates.js').then(r => r.text()), /hands: 'Hand tracking\\nNo live session'/);
    for (const route of ['/hand-tracking', '/hand-tracking/', '/hands-diagnostics', '/hands-diagnostics/', '/hands-diagnostics/assets/view.js']) {
      for (const method of ['GET', 'HEAD']) {
        const old = await fetch(base + route + '?x=1', { method, redirect: 'manual' });
        assert.equal(old.status, 404); assert.equal(old.headers.get('location'), null);
      }
    }
    const state = await fetch(base + '/api/hands').then(r => r.json());
    assert.equal(state.choiceRequired, true); assert.equal(state.initial, false);
    assert.equal(state.providers.find((p: { id: string }) => p.id === 'webxr').transport, 'webxr');
    assert.equal(app.panel.runner.state().phase, 'idle'); assert.equal(app.panel.jobs.list().length, 0);
    await assert.rejects(fs.stat(workspace), /ENOENT/);
    const response = await fetch(base + '/api/hands', { method: 'PUT', headers: { Origin: base, 'content-type': 'application/json' }, body: JSON.stringify({ provider: null, revision: state.revision, registryRevision: 'stale' }) });
    assert.equal(response.status, 409);
    assert.equal((await fetch(base + '/api/hands', { method: 'PUT', headers: { Origin: base, 'content-type': 'application/json' }, body: JSON.stringify({ provider: { owner: 'core', id: 'webxr' }, revision: state.revision, registryRevision: state.registryRevision }) })).status, 200);
    const saved = await fetch(base + '/api/hands').then(r => r.json()); assert.deepEqual(saved.selected, { owner: 'core', id: 'webxr' });
  } finally { await app.close(); }
});
