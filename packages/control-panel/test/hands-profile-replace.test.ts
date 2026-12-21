import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { readHandsState, saveHandAdjustments } from '../src/hands-state.ts';

const windows = { skip: process.platform !== 'win32' };
const sharing = /^(EPERM|EACCES|EBUSY)$/;

async function profile(t: TestContext) {
  const root = await temporaryDirectory(t, { prefix: 'hands-profile' });
  const core = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  const file = path.join(workspace, 'config/hands/profile.json');
  const read = () => readHandsState(core, workspace);
  const save = (sizeFactor: number, revision: string) => saveHandAdjustments(core, workspace, { sizeFactor }, revision);
  const { revision } = await save(1.2, (await read()).revision);
  const files = () => fs.readdir(path.dirname(file));
  return { file, read, save, revision, files };
}

// Release a real read handle at the first replacement boundary, independent of runner timing.
async function releaseAtFirstRename(t: TestContext, file: string, operation: () => Promise<void>, afterClose?: () => Promise<void>) {
  const reader = await fs.open(file, 'r'), rename = fs.rename;
  let held = true, refused = '';
  const replacement = t.mock.method(fs, 'rename', async (from: string, to: string) => {
    if (!held || to !== file) return rename(from, to);
    try { await rename(from, to); }
    catch (error) { refused = (error as NodeJS.ErrnoException).code ?? ''; throw error; }
    finally { held = false; await reader.close(); await afterClose?.(); }
  });
  try { await operation(); }
  finally { replacement.mock.restore(); if (held) await reader.close(); }
  assert.match(refused, sharing, 'Windows refused the atomic replacement while the read handle was open');
  t.diagnostic(`Windows rename returned ${refused} before the read handle closed`);
}

// Public build preset-menu failure: idle Hands adjustments must persist through a short overlapping read.
test('Hands saves a profile after a Windows reader releases it', windows, async t => {
  const p = await profile(t);
  await releaseAtFirstRename(t, p.file, async () => {
    const saved = await p.save(1.3, p.revision);
    assert.equal(saved.profile.sizeFactor, 1.3);
    assert.equal((await p.read()).profile.sizeFactor, 1.3);
  });
  assert.deepEqual(await p.files(), ['profile.json']);
});

// The safe preference writes spec requires the current revision, including after a sharing failure.
test('Hands preserves an external profile edit made during Windows rename contention', windows, async t => {
  const p = await profile(t);
  const edited = JSON.stringify({ ...(await p.read()).raw, sizeFactor: 0.9 });
  await releaseAtFirstRename(t, p.file, async () => {
    await assert.rejects(p.save(1.3, p.revision), { status: 409, message: 'Hands profile changed before saving' });
  }, () => fs.writeFile(p.file, edited));
  assert.equal(await fs.readFile(p.file, 'utf8'), edited);
  assert.deepEqual(await p.files(), ['profile.json']);
});

// The shared adjustment profile spec requires atomic exclusion without losing the saved profile.
test('Hands leaves the saved profile intact when a Windows reader does not release it', windows, async t => {
  const p = await profile(t);
  const saved = await fs.readFile(p.file), reader = await fs.open(p.file, 'r'), rename = fs.rename;
  let attempts = 0;
  const replacement = t.mock.method(fs, 'rename', (from: string, to: string) => {
    if (to === p.file) attempts++;
    return rename(from, to);
  });
  try {
    await assert.rejects(p.save(1.3, p.revision), (error: NodeJS.ErrnoException) => error.syscall === 'rename' && sharing.test(error.code ?? ''));
    assert.ok(attempts > 1, 'the save did not give up on the first refusal');
    assert.deepEqual(await fs.readFile(p.file), saved);
    assert.deepEqual(await p.files(), ['profile.json']);
  } finally { replacement.mock.restore(); await reader.close(); }
});
