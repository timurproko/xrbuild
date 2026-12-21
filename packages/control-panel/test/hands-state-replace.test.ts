import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { mutateHandPresets, readHandPresetsState } from '../src/hands-presets-state.ts';
import { readHandsState, saveHandAdjustments } from '../src/hands-state.ts';

const windows = { skip: process.platform !== 'win32' };
const sharing = /^(EPERM|EACCES|EBUSY)$/;

async function profile(core: string, workspace: string) {
  const read = () => readHandsState(core, workspace);
  const initial = await saveHandAdjustments(core, workspace, { sizeFactor: 1.2 }, (await read()).revision);
  const size = ({ profile }: Awaited<ReturnType<typeof read>>) => profile.sizeFactor;
  return {
    save: async () => size(await saveHandAdjustments(core, workspace, { sizeFactor: 1.3 }, initial.revision)),
    read: async () => size(await read()),
    expected: 1.3,
    externalEdit: JSON.stringify({ ...initial.raw, sizeFactor: 0.9 }),
  };
}

async function presets(core: string, workspace: string) {
  const read = () => readHandPresetsState(core, workspace);
  const action = (action: 'import' | 'select', body: Record<string, unknown>) => mutateHandPresets(core, workspace, action, undefined, body);
  const initial = await action('import', { revision: (await read()).revision, presets: [{ name: 'Desk setup', values: { adjust: { sizeFactor: 1.2 } } }] });
  const target = initial.presets[0];
  const selected = (state: Awaited<ReturnType<typeof read>>) => state.presets.find(p => p.id === state.selected)?.name;
  return {
    save: async () => selected(await action('select', { revision: initial.revision, id: target.id })),
    read: async () => selected(await read()),
    expected: 'Desk setup',
    externalEdit: JSON.stringify({ version: 1, selected: 'default', presets: [{ ...target, name: 'Standing setup' }] }),
  };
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

for (const { name, filename, create } of [
  { name: 'profile', filename: 'profile.json', create: profile },
  { name: 'presets', filename: 'presets.json', create: presets },
]) {
  async function fixture(t: TestContext) {
    const root = await temporaryDirectory(t, { prefix: 'hands-state' });
    const core = path.join(root, 'core'), workspace = path.join(root, 'workspace');
    const folder = path.join(workspace, 'config/hands');
    return { ...await create(core, workspace), file: path.join(folder, filename), files: () => fs.readdir(folder) };
  }

  // The preset-menu failures exposed blocked writes for both idle adjustments and named preset selection.
  test(`Hands saves ${name} after a Windows reader releases it`, windows, async t => {
    const store = await fixture(t);
    await releaseAtFirstRename(t, store.file, async () => {
      assert.equal(await store.save(), store.expected);
    });
    const persisted = await store.read();
    assert.equal(persisted, store.expected);
    t.diagnostic(`Reopened ${filename}: ${persisted}`);
    assert.deepEqual(await store.files(), [filename]);
  });

  // The Hands revision requirement applies even to an edit made after the first rename fails.
  test(`Hands preserves a newer ${name} edit during Windows rename contention`, windows, async t => {
    const store = await fixture(t);
    await releaseAtFirstRename(t, store.file, async () => {
      await assert.rejects(store.save(), { status: 409, message: `Hands ${name} changed before saving` });
    }, () => fs.writeFile(store.file, store.externalEdit));
    assert.equal(await fs.readFile(store.file, 'utf8'), store.externalEdit);
    assert.deepEqual(await store.files(), [filename]);
  });

  // The atomic-save requirement rules out a delete or in-place rewrite under a persistent lock.
  test(`Hands keeps saved ${name} when a Windows reader does not release it`, windows, async t => {
    const store = await fixture(t);
    const saved = await fs.readFile(store.file), reader = await fs.open(store.file, 'r'), rename = fs.rename;
    let attempts = 0;
    const replacement = t.mock.method(fs, 'rename', (from: string, to: string) => {
      if (to === store.file) attempts++;
      return rename(from, to);
    });
    try {
      await assert.rejects(store.save(), (error: NodeJS.ErrnoException) => error.syscall === 'rename' && sharing.test(error.code ?? ''));
      assert.ok(attempts > 1, 'the save did not give up on the first refusal');
      assert.deepEqual(await fs.readFile(store.file), saved);
      assert.deepEqual(await store.files(), [filename]);
    } finally { replacement.mock.restore(); await reader.close(); }
  });
}
