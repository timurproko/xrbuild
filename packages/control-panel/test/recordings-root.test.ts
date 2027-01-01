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

// Intent: the video browser tests' check that the Recorder reads only their empty recordings root can fail: a panel left on a profile that holds a take is refused.
test('the own-recordings check refuses a panel whose Recorder reads a library with a take in it', async t => {
  const workspace = await temporaryDirectory(t, { prefix: 'rec-root-workspace' }), profile = process.env.USERPROFILE, standIn = await temporaryDirectory(t, { prefix: 'rec-root-profile' });
  process.env.USERPROFILE = standIn; t.after(() => { process.env.USERPROFILE = profile; });
  await writeHandsTake(path.join(standIn, '.xrbuild', 'recordings', 'hands'), 'Profile take', new Date(Date.now() - 60000).toISOString(), true);
  const panel = createServer({ repo: REPO, workspace, port: await freePort() });
  onTeardown(t, () => panel.close());
  await assert.rejects(assertOwnRecordingsOnly(panel), /reads only the empty disposable recordings root/);
});
