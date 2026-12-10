// Provider preference validation/persistence and browser snapshots run in its embedded owner suite.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { createServer } from '../src/server.ts';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';

test('conflicting optional calibration owners produce one unavailable reason', async () => {
  const parent = process.env.XRB_TEST_ROOT ?? path.resolve(REPO, '.artifacts'); await fs.mkdir(parent, { recursive: true });
  const root = await fs.mkdtemp(path.join(parent, 'calibration-owners-')), port = await freePort();
  const app = createServer({ repo: REPO, workspace: root, port });
  await new Promise<void>(resolve => app.server.listen(port, '127.0.0.1', resolve));
  try {
    const dir = path.join(root, 'plugins/calibrator'); await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'xrb-plugin.json'), JSON.stringify({ title: 'Calibrator', type: 'input', version: '0.1.0', exports: { 'camera-calibration': './tools.mjs' } }));
    await fs.writeFile(path.join(dir, 'tools.mjs'), 'export const unused=true;');
    const status = await fetch(`http://127.0.0.1:${port}/api/calibration`).then(r => r.json());
    assert.equal(status.available, false); assert.match(status.reason, /conflict/);
  } finally { await app.close(); await fs.rm(root, { recursive: true, force: true }); }
});
