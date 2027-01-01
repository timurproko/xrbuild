// Intent: XR2-968 captain words: new Hands takes live in the user folder's recordings/hands "not here" in the workspace,
// while what the workspace's own recordings folder already holds stays in place and still shows in the drawer.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createCaptureWriter } from '../capture-writer.mjs';
import { RecordingLibrary, handsPlace } from '../library.mjs';
import { RecordingLibraries } from '../library-set.mjs';
import { track, event, scratch } from './storage-fixtures.mjs';

const candidate = e => { const { clipSequence, ...rest } = e; return rest; };

async function takeAt(place, t, platform) {
  const h = track(), writer = await createCaptureWriter(place, { tracks: [h], platform });
  writer.enqueue(candidate(event(h)), 1);
  await writer.advanceWatermark(100);
  const saved = await writer.finish(1000);
  return saved.id ?? writer.id;
}

test('a new take is written under the user folder and the workspace stays untouched', async t => {
  const userHome = await scratch(t), workspace = await scratch(t);
  const id = await takeAt(handsPlace(userHome), t);
  assert.deepEqual((await fs.readdir(path.join(userHome, 'recordings', 'hands'))).filter(name => name.startsWith(id)).sort(), [`${id}.meta.json`, `${id}.still.json`, `${id}.xrtake`]);
  assert.deepEqual(await fs.readdir(workspace), []);
  const set = new RecordingLibraries({ workspace, userHome });
  assert.deepEqual((await set.list()).map(item => [item.id, item.origin]), [[id, 'user']]);
});

test('takes the workspace already holds are listed with the new ones and edited in place', async t => {
  const userHome = await scratch(t), workspace = await scratch(t);
  const older = await takeAt(workspace, t), newer = await takeAt(handsPlace(userHome), t);
  const set = new RecordingLibraries({ workspace, userHome });
  assert.deepEqual((await set.list()).map(item => [item.id, item.origin]).sort(), [[older, 'workspace'], [newer, 'user']].sort());
  const before = await set.entry(older);
  const renamed = await set.edit('rename', { id: older, revision: before.revision, name: 'Kept where it was' });
  assert.equal(renamed.origin, 'workspace');
  assert.equal((await new RecordingLibrary(workspace).entry(older)).name, 'Kept where it was');
  assert.equal(set.paths(older).raw, new RecordingLibrary(workspace).paths(older).raw);
  await assert.rejects(set.entry('00000000-0000-4000-8000-000000000000'), /no longer exists/);
});

test('a take keeps the platform it was captured on, and an unknown platform is refused', async t => {
  const userHome = await scratch(t), workspace = await scratch(t);
  const id = await takeAt(handsPlace(userHome), t, 'station');
  assert.equal((await new RecordingLibraries({ workspace, userHome }).entry(id)).platform, 'station');
  await assert.rejects(createCaptureWriter(handsPlace(userHome), { tracks: [track()], platform: 'console' }), /Unknown capture platform/);
});
