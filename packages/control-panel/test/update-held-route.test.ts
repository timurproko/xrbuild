import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test, type TestContext } from 'node:test';
import { freePort } from '../src/host-runner.ts';
import { createServer } from '../src/server.ts';
import { fastForward, WORKSPACE_MARKER, type UpdateResult } from '../src/update.ts';
import { fixture, git } from './helpers/update-fixture.ts';

async function heldServer(t: TestContext) {
  const f = await fixture(t), dir = f.workspace.checkout;
  git(dir, 'switch', '-qc', 'work');
  const before = f.workspace.head();
  await fs.writeFile(path.join(dir, 'shared.txt'), 'Local shared work\n');
  const target = await f.workspace.publish('shared.txt', 'Remote shared work\n');
  const held = await fastForward(dir, f.ctx, { git: f.runner, role: 'workspace', lfs: 'required', marker: WORKSPACE_MARKER });
  assert.deepEqual(held.held, ['shared.txt']);
  const server = createServer({ repo: f.core.checkout, workspace: dir, port: await freePort() });
  server.panel.remoteUpdates.git = async () => ({ code: 1, output: '' });
  server.panel.desktopSetup = { isBusy: async () => false } as never;
  server.panel.updateDeps = { git: f.runner, outputsReady: async () => true, rebuild: async () => [] };
  t.after(async () => { await server.close(); await Promise.all(server.panel.jobs.active().map(job => server.panel.jobs.wait(job))); });
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  const request = async (method: string, route: string, body?: unknown) => {
    const response = await fetch(new URL(route, server.url), { method,
      headers: { origin: new URL(server.url).origin, 'content-type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: response.status, data: await response.json() as any };
  };
  return { ...f, dir, before, target, server, request };
}

test('the requested conflict review and Update use the reviewed snapshot through the panel API', async t => {
  const { dir, before, target, server, request, workspace } = await heldServer(t);
  const review = await request('GET', '/api/update/conflict');
  assert.equal(review.status, 200); assert.deepEqual(review.data.files, ['shared.txt']);
  const query = new URLSearchParams({ token: review.data.token, file: 'shared.txt' });
  const diff = await request('GET', `/api/update/conflict/diff?${query}`);
  assert.equal(diff.status, 200); assert.deepEqual(diff.data.lines, [
    { kind: 'hunk', text: '@@ -1 +1 @@' }, { kind: 'removed', text: 'Local shared work' }, { kind: 'added', text: 'Remote shared work' },
  ]);
  assert.equal((await request('POST', '/api/update/conflict', { token: 'bad' })).status, 400);
  assert.equal(workspace.head(), before);
  const started = await request('POST', '/api/update/conflict', { token: review.data.token });
  assert.equal(started.status, 202);
  const job = await server.panel.jobs.wait(server.panel.jobs.get(started.data.id)!);
  assert.equal(job.state, 'done');
  const result = job.result as UpdateResult, workspaceResult = result.repositories.find(repo => repo.role === 'workspace')!;
  assert.equal(workspace.head(), target);
  assert.equal(git(dir, 'show', `${workspaceResult.heldBackup!.ref}:shared.txt`), 'Local shared work');
  assert.equal(await fs.readFile(path.join(dir, 'shared.txt'), 'utf8'), 'Remote shared work\n');
  const savedQuery = new URLSearchParams({ ref: workspaceResult.heldBackup!.ref, file: 'shared.txt' });
  const savedDiff = await request('GET', `/api/update/conflict/backup-diff?${savedQuery}`);
  assert.equal(savedDiff.status, 200); assert.deepEqual(savedDiff.data.lines, diff.data.lines);
  savedQuery.set('file', 'other.txt');
  assert.equal((await request('GET', `/api/update/conflict/backup-diff?${savedQuery}`)).status, 409);
});

test('the requested conflict Update rejects a changed file through the panel without replacing it', async t => {
  const { dir, before, server, request, workspace } = await heldServer(t);
  const review = await request('GET', '/api/update/conflict');
  assert.equal(review.status, 200);
  await fs.writeFile(path.join(dir, 'shared.txt'), 'New local work\n');
  const started = await request('POST', '/api/update/conflict', { token: review.data.token });
  assert.equal(started.status, 202);
  const job = await server.panel.jobs.wait(server.panel.jobs.get(started.data.id)!);
  assert.equal(job.state, 'failed');
  assert.match((job.result as UpdateResult).repositories.find(repo => repo.role === 'workspace')!.error!, /Held files changed/);
  assert.equal(workspace.head(), before);
  assert.equal(await fs.readFile(path.join(dir, 'shared.txt'), 'utf8'), 'New local work\n');
  assert.equal(git(dir, 'for-each-ref', '--format=%(refname)', 'refs/xrb-update/backup/'), '');
  const replanned = await request('POST', '/api/update/conflict/replan');
  assert.equal(replanned.status, 200);
  assert.deepEqual(replanned.data.review.files, ['shared.txt']);
  assert.notEqual(replanned.data.review.token, review.data.token);
  const query = new URLSearchParams({ token: replanned.data.review.token, file: 'shared.txt' });
  assert.deepEqual((await request('GET', `/api/update/conflict/diff?${query}`)).data.lines, [
    { kind: 'hunk', text: '@@ -1 +1 @@' }, { kind: 'removed', text: 'New local work' }, { kind: 'added', text: 'Remote shared work' },
  ]);
  assert.equal(workspace.head(), before);
  assert.equal(await fs.readFile(path.join(dir, 'shared.txt'), 'utf8'), 'New local work\n');
  assert.equal(git(dir, 'for-each-ref', '--format=%(refname)', 'refs/xrb-update/backup/'), '');
});

test('replanning after the conflict is removed does not update the workspace', async t => {
  const { dir, before, request, workspace } = await heldServer(t);
  await fs.writeFile(path.join(dir, 'shared.txt'), 'one\n');
  const replanned = await request('POST', '/api/update/conflict/replan');
  assert.equal(replanned.status, 200);
  assert.equal(replanned.data.review, null);
  assert.equal(workspace.head(), before);
  assert.equal(await fs.readFile(path.join(dir, 'shared.txt'), 'utf8'), 'one\n');
});
