// Intent: Headset's whole first settings block, Controllers included, is one Run preset system, and the controller presets a
// workspace kept before stay choices of it: they are copied once into its Headset Run presets.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { BUILT_IN_SCHEMAS } from '@app/runtime';
import { copyControllerSchemasToRunPresets } from '../src/controller-presets-copy.ts';
import { mutatePortableRunLibrary, readPortableRunLibrary } from '../src/portable-run-store.ts';

const RECORD = 'config/run/controller-presets-copied.json';
const SAVED = { id: 'c-00000000-0000-4000-8000-000000000002', name: 'Fire on A', basedOn: 'default', bindings: { left: { trigger: 'press' }, right: { trigger: 'press', 'button-a': 'fire' } } };
const OWN = { id: 'c-00000000-0000-4000-8000-000000000003', name: 'Custom', owner: 'sample', bindings: { left: {}, right: { trigger: 'fire' } } };
const [DEFAULT, MIRROR, TRIGGER] = BUILT_IN_SCHEMAS;

async function fixture(t: TestContext, schemas?: object[]) {
  const root = await temporaryDirectory(t, { prefix: 'cc' }), core = path.join(root, 'core'), workspace = path.join(root, 'ws');
  await fs.mkdir(core, { recursive: true }); await fs.mkdir(workspace, { recursive: true });
  if (schemas) {
    await fs.mkdir(path.join(workspace, 'config/controllers'), { recursive: true });
    await fs.writeFile(path.join(workspace, 'config/controllers/mappings.json'), JSON.stringify({ version: 2, schemas }));
  }
  const headset = async () => (await readPortableRunLibrary(core, workspace)).lists.headset;
  const add = async (name: string, values: object) => mutatePortableRunLibrary(core, workspace, 'headset', (await readPortableRunLibrary(core, workspace)).revision, { action: 'add', name, values });
  return { core, workspace, headset, add, copy: () => copyControllerSchemasToRunPresets(core, workspace) };
}

test('each listed controller preset becomes a Headset Run preset once; an app\'s own Custom and an equal preset are not copied', async t => {
  const f = await fixture(t, [DEFAULT, MIRROR, TRIGGER, SAVED, OWN]);
  const display = { general: { inputs: ['hand'] } };
  await f.add('Hands only', display);
  await f.add('Trigger only', { controllers: { left: { trigger: 'grab' }, right: {} } });
  await f.add('Mine', { controllers: DEFAULT.bindings });
  assert.deepEqual(await f.copy(), ['Left-handed mirror', 'Trigger only 2', 'Fire on A']);
  assert.deepEqual((await f.headset()).map(({ name, values }) => [name, values]), [
    ['Hands only', display],
    ['Trigger only', { controllers: { left: { trigger: 'grab' }, right: {} } }],
    ['Mine', { controllers: DEFAULT.bindings }],
    ['Left-handed mirror', { controllers: MIRROR.bindings }],
    ['Trigger only 2', { controllers: TRIGGER.bindings }],
    ['Fire on A', { controllers: SAVED.bindings }],
  ]);
  const copied = (await f.headset()).find(preset => preset.name === 'Fire on A')!;
  await mutatePortableRunLibrary(f.core, f.workspace, 'headset', (await readPortableRunLibrary(f.core, f.workspace)).revision, { action: 'delete', id: copied.id });
  assert.deepEqual(await f.copy(), [], 'a copied preset the user deleted stays deleted');
  assert.equal((await f.headset()).some(preset => preset.name === 'Fire on A'), false);
});

test('a workspace that kept no controller presets gets no Headset Run preset and no record', async t => {
  const f = await fixture(t);
  assert.deepEqual(await f.copy(), []);
  assert.deepEqual(await f.headset(), []);
  await assert.rejects(fs.stat(path.join(f.workspace, RECORD)), { code: 'ENOENT' });
});
