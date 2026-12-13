import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { onTeardown, temporaryDirectory, temporaryDirectorySync } from '../temp.mjs';

const fakeScope = () => { const hooks = []; return { after: fn => hooks.push(fn), run: async () => { for (const fn of hooks) await fn(); } }; };

test('one helper allocates below the run and stops owned resources before removal', async t => {
  const root = await temporaryDirectory(t, { prefix: 'tmp' }), env = { XRB_TEST_ROOT: root };
  const scope = fakeScope(), order = [];
  const dir = await temporaryDirectory(scope, { prefix: 'panel-host', env });
  const sync = temporaryDirectorySync(scope, { prefix: 'name-guard', env });
  assert.equal(path.dirname(dir), root); assert.match(path.basename(dir), /^panel-host-.{6}$/);
  assert.equal(path.dirname(sync), root);
  onTeardown(scope, async () => { order.push('server'); await fs.access(dir); });
  await fs.writeFile(path.join(dir, 'held.txt'), 'x');
  await scope.run();
  assert.deepEqual(order, ['server'], 'the owned resource closed while its directory still existed');
  await assert.rejects(fs.access(dir)); await assert.rejects(fs.access(sync));
  assert.throws(() => temporaryDirectorySync(scope, { prefix: '../escape', env }), /short and plain/);
});

test('fixture setup that throws after allocation is still removed; keep suppresses deletion only', async t => {
  const root = await temporaryDirectory(t, { prefix: 'tmp' });
  const failing = fakeScope();
  let allocated;
  await assert.rejects((async () => { allocated = await temporaryDirectory(failing, { prefix: 'early', env: { XRB_TEST_ROOT: root } }); throw new Error('setup failed'); })(), /setup failed/);
  await failing.run();
  await assert.rejects(fs.access(allocated));
  const keepScope = fakeScope(), closed = [];
  const previous = process.env.XRB_TEST_KEEP_OUTPUT; process.env.XRB_TEST_KEEP_OUTPUT = '1';
  try {
    const kept = await temporaryDirectory(keepScope, { prefix: 'kept', env: { XRB_TEST_ROOT: root } });
    onTeardown(keepScope, () => closed.push('child'));
    await keepScope.run();
    await fs.access(kept);
    assert.deepEqual(closed, ['child'], 'keep never skips process shutdown');
  } finally { if (previous === undefined) delete process.env.XRB_TEST_KEEP_OUTPUT; else process.env.XRB_TEST_KEEP_OUTPUT = previous; }
});

test('test output with hard links, links and read-only files is removed without touching their targets', async t => {
  const { removeTestTree, measureTestTree } = await import('../tree.mjs');
  const outside = await temporaryDirectory(t, { prefix: 'target' }), owned = await temporaryDirectory(t, { prefix: 'linked' });
  await fs.writeFile(path.join(outside, 'shared.txt'), 'shared bytes');
  await fs.mkdir(path.join(outside, 'folder')); await fs.writeFile(path.join(outside, 'folder', 'kept.txt'), 'kept');
  await fs.link(path.join(outside, 'shared.txt'), path.join(owned, 'hard.txt'));
  await fs.symlink(path.join(outside, 'folder'), path.join(owned, 'junction'), 'junction');
  await fs.mkdir(path.join(owned, '.git', 'objects'), { recursive: true });
  await fs.writeFile(path.join(owned, '.git', 'objects', 'pack'), 'x'); await fs.chmod(path.join(owned, '.git', 'objects', 'pack'), 0o444);
  assert.ok((await measureTestTree(owned)).files >= 3);
  const removal = await removeTestTree(owned);
  assert.equal(removal.result, 'removed', JSON.stringify(removal.errors));
  await assert.rejects(fs.access(owned));
  assert.equal(await fs.readFile(path.join(outside, 'shared.txt'), 'utf8'), 'shared bytes', 'the other hard-link name keeps its data');
  assert.equal(await fs.readFile(path.join(outside, 'folder', 'kept.txt'), 'utf8'), 'kept', 'a link target is never entered');
  assert.deepEqual(await removeTestTree(owned), { result: 'removed', removedBytes: 0, errors: [] }, 'removal is idempotent');
});
