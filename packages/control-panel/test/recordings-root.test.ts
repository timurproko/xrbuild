// Intent: a test that starts a panel with its own recordings folder keeps the Recorder and the photo store on that folder
// for the panel's whole life, so it never lists, writes or deletes the developer's own photos and Hands takes. The Recorder
// activates on the first panel-extensions read, long after the panel is made.
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { onTeardown, temporaryDirectory } from '@xr-build/test-runner/temp';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { createServer } from '../src/server.ts';
import { assertOwnRecordingsOnly, writeHandsTake } from './recordings-fixture.ts';

test('a panel started with a recordings root lists its Hands takes and saves photos there, never in the user profile', async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'rec-root-workspace' }), recordingsRoot = await temporaryDirectory(t, { prefix: 'rec-root' });
  // A disposable profile with a take of its own: a Recorder that reads the profile lists that take, and never the real profile's.
  const profile = process.env.USERPROFILE, standIn = await temporaryDirectory(t, { prefix: 'rec-root-profile' });
  process.env.USERPROFILE = standIn; t.after(() => { process.env.USERPROFILE = profile; });
  await writeHandsTake(path.join(standIn, '.xrbuild', 'recordings', 'hands'), 'Profile take', new Date(Date.now() - 120000).toISOString(), true);
  const own = await writeHandsTake(path.join(recordingsRoot, 'recordings', 'hands'), 'Own take', new Date(Date.now() - 60000).toISOString(), true);

  const panel = createServer({ repo: REPO, workspace, port: await freePort(), recordingsRoot });
  onTeardown(t, () => panel.close());
  await panel.panel.extensions.refresh();
  const listed = await panel.panel.extensions.invoke('bundled:hand-recorder', 'state', 'GET') as { entries: { id: string }[] } | undefined;
  assert.deepEqual(listed?.entries.map(entry => entry.id), [own.id], 'the Recorder lists the take in the recordings root, not the one in the profile');
  const photo = await panel.panel.screenshots.begin('sample', 'station', 'png');
  assert.equal(path.dirname(photo.target), path.join(recordingsRoot, 'recordings', 'photo', 'sample'), 'a new photo goes to the recordings root');
});

// Intent: the browser tests' check that the Recorder reads only the recordings root their panel was given can fail: a Recorder that activated on another disposable folder never lists the take seeded in the configured one.
test('the own-recordings check refuses a panel whose Recorder reads a different recordings root and accepts one that reads its own', async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'rec-root-workspace' }), recordingsRoot = await temporaryDirectory(t, { prefix: 'rec-root' });
  const panel = createServer({ repo: REPO, workspace, port: await freePort(), recordingsRoot });
  onTeardown(t, () => panel.close());
  await assertOwnRecordingsOnly(panel);
  panel.panel.recordingsUserRoot = await temporaryDirectory(t, { prefix: 'rec-root-other' });
  await assert.rejects(assertOwnRecordingsOnly(panel), /reads only the recordings root the panel was given/);
});

test('a managed test panel with no override gets its own recordings root; an unmanaged one fails at startup', async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'rec-root-workspace' });
  const panel = createServer({ repo: REPO, workspace });
  onTeardown(t, () => panel.close());
  const root = panel.panel.recordingsUserRoot;
  assert.ok(root, 'a managed test panel never falls back to the profile');
  assert.equal(path.dirname(root), path.resolve(process.env.XRB_TEST_ROOT!));
  await assertOwnRecordingsOnly(panel);
  const photo = await panel.panel.screenshots.begin('sample', 'station', 'png');
  assert.equal(path.dirname(photo.target), path.join(root, 'recordings', 'photo', 'sample'));

  const run = process.env.XRB_TEST_RUN;
  delete process.env.XRB_TEST_RUN;
  try { assert.throws(() => createServer({ repo: REPO, workspace }), /Test panel needs a disposable recordingsRoot/); }
  finally { if (run !== undefined) process.env.XRB_TEST_RUN = run; }
});
