import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { temporaryDirectory } from '../test-runner/temp.mjs';
import { parseCommand, runCheck } from './pc-checks.mjs';

test('UI Kit export follow-up: the headset-package check keeps the original README in its disposable copy', async t => {
  const root = await temporaryDirectory(t, { prefix: 'headset-copy' });
  const source = new URL('../../embedded/projects/core/ui-kit/README.md', import.meta.url);
  const original = await fs.readFile(source);
  let duplicate, readmeBeforeRemoval;

  t.mock.method(globalThis, 'fetch', async (url, { method, body }) => {
    const route = `${method} ${new URL(url).pathname}`;
    switch (route) {
      case 'GET /api/ping':
        return Response.json({ app: 'ds-control-panel', workspace: root, projects: root });
      case 'GET /api/projects':
        return Response.json({ projects: [{ id: 'bundled:ui-kit', manifest: { name: 'UI Kit' } }] });
      case 'POST /api/projects/bundled%3Aui-kit/duplicate': {
        const { folder } = JSON.parse(body);
        duplicate = { id: folder, dir: `projects/core/${folder}` };
        await fs.mkdir(path.join(root, duplicate.dir), { recursive: true });
        await fs.copyFile(source, path.join(root, duplicate.dir, 'README.md'));
        return Response.json(duplicate, { status: 201 });
      }
      case `POST /api/projects/${duplicate?.id}/delete`: {
        const copy = path.join(root, duplicate.dir);
        readmeBeforeRemoval = await fs.readFile(path.join(copy, 'README.md'));
        await fs.rm(copy, { recursive: true });
        return Response.json({});
      }
      default:
        throw new Error(`Unexpected panel request: ${route}`);
    }
  });

  // An empty workspace stops the runner at headset setup, before it can reach hardware or packaging.
  const options = parseCommand(['headset-package', '--port', '1', '--out', root]);
  await assert.rejects(runCheck(options), { code: 'ENOENT' });
  assert.ok(readmeBeforeRemoval?.equals(original), 'the check must leave the copied README byte-for-byte intact');
  assert.deepEqual(await fs.readFile(source), original);
});
