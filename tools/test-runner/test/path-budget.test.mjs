import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { FIXTURE_TAIL, MAX_SCRATCH_PARENT, VISIBLE_PATH_LIMIT, assertScratchPathBudget, fallbackScratchParent, repository } from '../scratch.mjs';

// The measured limiting member: the longest real installed file of the pinned public embedded graph.
const PINNED_PACKAGE = '@react-three+fiber@9.8.2_@types+react@19.2.14_react-dom@19.3.1_react@19.3.1__react@19.3.1_three@0.187.0';
const PINNED_LEAF = 'node_modules/@react-three/fiber/native/dist/react-three-fiber-native.cjs.prod.js';
const SNAPSHOT = '@react-three/fiber@9.8.2(@types/react@19.2.14)(react-dom@19.3.1(react@19.3.1))(react@19.3.1)(three@0.187.0)';
const RUN = '/r-000000'.length;
const CAP = 50;
/** pnpm shortens a virtual-store folder longer than the cap to its first (cap - 33) characters, `_` and a 32-hex hash. */
const capped = (name, cap = 60) => name.length <= cap ? name : `${name.slice(0, cap - 33)}_${'0'.repeat(32)}`;
const OLD_LAYOUT = 'public-targets-000000/embedded-cache/build/w-000000/workspace/node_modules/.pnpm/';
const NEW_LAYOUT = 'p-000000/e/build/w-000000/workspace/node_modules/.pnpm/';
const tail = (layout, name, leaf, cap) => `${layout}${cap ? capped(name, cap) : name}/${leaf}`.length;

/** Every regular file below installed `.pnpm` trees, with its virtual-store folder and the rest of its path. */
async function installedMembers(store) {
  const members = [];
  const walk = async (dir, folder, rest) => {
    for (const entry of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) {
      if (entry.isSymbolicLink()) continue;
      const next = rest ? `${rest}/${entry.name}` : entry.name;
      if (entry.isDirectory()) await walk(path.join(dir, entry.name), folder, next);
      else if (entry.isFile()) members.push({ folder, leaf: next });
    }
  };
  for (const entry of await fs.readdir(store, { withFileTypes: true }).catch(() => [])) {
    if (entry.isDirectory() && entry.name !== 'node_modules') await walk(path.join(store, entry.name), entry.name, '');
  }
  return members;
}

test('path budget covers real longest pinned fixture member', async () => {
  // Current layout: already too long below an empty root. Adapted layout with the 60-character cap: the fixture tail.
  assert.equal(PINNED_PACKAGE.length, 103);
  assert.equal(tail(OLD_LAYOUT, PINNED_PACKAGE, PINNED_LEAF), 265);
  assert.equal(tail(NEW_LAYOUT, PINNED_PACKAGE, PINNED_LEAF, 60), 196, 'the design arithmetic at a 60-character cap');
  // The real tree measured 198 at 60 (an @babel source map); the fixture caps at 50, where the longest real member is 196.
  assert.equal(tail(NEW_LAYOUT, PINNED_PACKAGE, PINNED_LEAF, CAP), 186);
  assert.equal(FIXTURE_TAIL, 196);
  // Workflow contract: a canonical DELIVERY_SCRATCH of at most 48 characters, five below the 259 visible limit.
  assert.equal(MAX_SCRATCH_PARENT + RUN + 1 + FIXTURE_TAIL, VISIBLE_PATH_LIMIT);
  assert.equal(assertScratchPathBudget('x'.repeat(48)), 254);
  assert.throws(() => assertScratchPathBudget('x'.repeat(49)), /at most 48 characters/);
  const fallback = fallbackScratchParent({ env: { ProgramData: 'C:\\ProgramData' }, platform: 'win32' });
  assert.equal(fallback.length, 24); assert.equal(assertScratchPathBudget(fallback), 230);
  // The fixture store index and pnpm's transient file below `p-<6>/e/s`, under the longest workflow run (57).
  const index = `p-000000/e/s/v3/files/00/${'0'.repeat(126)}-index.json`.length;
  const transient = `p-000000/e/s/v3/files/00/${'0'.repeat(126)}x${'0'.repeat(10)}${'0'.repeat(10)}`.length;
  assert.equal(index, 162); assert.equal(transient, 172);
  assert.equal(MAX_SCRATCH_PARENT + RUN + 1 + index, 220); assert.equal(MAX_SCRATCH_PARENT + RUN + 1 + transient, 230);
  // Native packaged-mesh field depth: L<10 digit pid>/d/mesh/<16>/hand-mesh/pkg/<60>/<75>.
  const native = `L${'0'.repeat(10)}/d/mesh/${'0'.repeat(16)}/hand-mesh/pkg/${'0'.repeat(60)}/${'0'.repeat(75)}`.length;
  assert.equal(native, 186); assert.ok(MAX_SCRATCH_PARENT + RUN + 1 + native <= 259);

  // The member is still pinned: a dependency change must revisit this budget rather than silently pass.
  const lock = await fs.readFile(path.join(repository, 'embedded/pnpm-lock.yaml'), 'utf8');
  assert.ok(lock.includes(`\n  ${SNAPSHOT}:`) || lock.includes(`\n  '${SNAPSHOT}':`), `pinned member ${SNAPSHOT} changed: re-measure the fixture path budget`);

  // Every installed member present on this machine fits the adapted layout (root always; embedded when installed).
  let checked = 0;
  for (const store of ['node_modules/.pnpm', 'embedded/node_modules/.pnpm']) {
    for (const { folder, leaf } of await installedMembers(path.join(repository, store))) {
      checked++;
      const length = tail(NEW_LAYOUT, folder, leaf, CAP);
      assert.ok(length <= FIXTURE_TAIL, `${store}/${folder}/${leaf} needs ${length} > ${FIXTURE_TAIL} characters in the public-build fixture`);
    }
  }
  assert.ok(checked > 0, 'at least the root install is measured');

  // The fixture itself uses the compact layout and enumerates its real generated tree against the same tail.
  const fixture = await fs.readFile(path.join(repository, 'packages/control-panel/test/public-build.fixture.ts'), 'utf8');
  assert.match(fixture, /export const FIXTURE_TAIL = 196;/);
  assert.match(fixture, /temporaryDirectory\(t, \{ prefix: 'p', /);
  assert.match(fixture, /path\.join\(root, 'e'\)/);
  assert.match(fixture, /packageStoreRoot: path\.join\(workspace, 's'\), virtualStoreDirMaxLength: VIRTUAL_STORE_CAP/);
  assert.match(fixture, new RegExp(`export const VIRTUAL_STORE_CAP = ${CAP};`));
  assert.match(fixture, /longestGeneratedPath\(workspace/);
});
