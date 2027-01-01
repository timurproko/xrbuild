import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { prepareHeadsetDev } from '../src/headset-dev-prewarm.ts';

// Intent: apps on Vite 6 keep the prepared Dev fast path, and Vite 8 apps get it too (XR2-1196). Other majors keep the ordinary Play path.
// The gate only reads the installed Vite's version, so a stand-in package with that version is enough; the worker's
// own Vite import happens only after Play.
async function appWithVite(dir: string, version: string) {
  await fs.writeFile(path.join(dir, 'package.json'), JSON.stringify({ name: 'gate-app', scripts: { dev: 'vite' } }));
  await fs.mkdir(path.join(dir, 'node_modules', 'vite'), { recursive: true });
  await fs.writeFile(path.join(dir, 'node_modules', 'vite', 'package.json'), JSON.stringify({ name: 'vite', version }));
}

for (const [version, offered] of [['6.4.6', true], ['8.4.6', true], ['7.0.0', false], ['5.4.11', false]] as const) {
  test(`prepared Dev worker is ${offered ? 'offered' : 'not offered'} to an app on Vite ${version}`, { timeout: 20_000 }, async t => {
    const dir = await fs.realpath(await temporaryDirectory(t, { prefix: 'prewarm-gate' }));
    await appWithVite(dir, version);
    const prepared = await prepareHeadsetDev({ projectDir: dir, devScript: 'dev' }, new AbortController().signal);
    t.after(() => prepared?.close());
    assert.equal(prepared !== null, offered);
  });
}
