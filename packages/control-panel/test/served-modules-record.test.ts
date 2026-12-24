import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { resolveServedFile } from '../src/http.ts';

// Intent: the nightly footprint map must name the files a browser test's page was served (the footprint map's input
// for browser tests), which the test's own process never loads. The panel server records each file it sends.

async function served(t: TestContext) {
  const root = await fs.realpath(await temporaryDirectory(t, { prefix: 'served' }));
  await fs.writeFile(path.join(root, 'app.tsx'), 'export {};');
  await fs.writeFile(path.join(root, 'style.css'), 'body {}');
  return { root, log: path.join(root, 'served.ndjson') };
}

function withEnv(t: TestContext, values: Record<string, string | undefined>) {
  for (const [name, value] of Object.entries(values)) {
    const before = process.env[name];
    t.after(() => { if (before === undefined) delete process.env[name]; else process.env[name] = before; });
    if (value === undefined) delete process.env[name]; else process.env[name] = value;
  }
}

test('each file the panel serves is recorded with the test that was running', async t => {
  const { root, log } = await served(t);
  withEnv(t, { XRB_SERVED_MODULES_FILE: log, XRB_SERVED_TEST: 'packages/control-panel/test/hands-page.test.ts' });
  resolveServedFile(root, '/app.tsx');
  resolveServedFile(root, '/style.css');
  const lines = (await fs.readFile(log, 'utf8')).trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(lines, [
    { test: 'packages/control-panel/test/hands-page.test.ts', file: path.join(root, 'app.tsx') },
    { test: 'packages/control-panel/test/hands-page.test.ts', file: path.join(root, 'style.css') },
  ]);
});

test('a test process without the browser fixture is keyed by its entry script', async t => {
  const { root, log } = await served(t);
  withEnv(t, { XRB_SERVED_MODULES_FILE: log, XRB_SERVED_TEST: undefined });
  resolveServedFile(root, '/app.tsx');
  const [line] = (await fs.readFile(log, 'utf8')).trim().split('\n').map(entry => JSON.parse(entry));
  assert.equal(line.test, process.argv[1]);
});

test('nothing is written, and a refused path is not recorded, when recording is off or the file is refused', async t => {
  const { root, log } = await served(t);
  withEnv(t, { XRB_SERVED_MODULES_FILE: undefined });
  resolveServedFile(root, '/app.tsx');
  withEnv(t, { XRB_SERVED_MODULES_FILE: log });
  assert.throws(() => resolveServedFile(root, '/../outside.txt'), /outside the served folder/);
  assert.throws(() => resolveServedFile(root, '/missing.js'), /not found/);
  await assert.rejects(fs.stat(log), { code: 'ENOENT' });
});
