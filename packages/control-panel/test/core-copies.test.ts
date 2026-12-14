import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { appCoreCopies, completeCoreCopiesInstall, CORE_COPIES_RECORD, coreCopyStatus, refreshCoreCopies } from '../src/core-copies.ts';
import { appRuntimeBytes, isRuntimeFile } from '../src/app-runtime.ts';
import type { Project } from '../src/projects.ts';

// The real core (this checkout, with its git history) supplies the runtime and the component library.
const core = path.resolve(fileURLToPath(new URL('../../..', import.meta.url)));
const older = 'd14bfc93';  // before this change's runtime edits: its runtime/src/index.ts differs from the current one
const gitShow = (file: string) => execFileSync('git', ['-C', core, 'show', `${older}:${file}`]);
const read = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');

/** Replaces the app's runtime/ with the runtime copy an older core wrote (CRLF, as a Windows checkout gives it). */
async function olderRuntime(dir: string): Promise<void> {
  const root = path.join(dir, 'runtime');
  await fs.rm(root, { recursive: true, force: true });
  const files = execFileSync('git', ['-C', core, 'ls-tree', '-r', '--name-only', older, '--', 'packages/runtime']).toString().split('\n').filter(Boolean)
    .map((file) => file.slice('packages/runtime/'.length)).filter(isRuntimeFile);
  for (const file of files) {
    const to = path.join(root, ...file.split('/'));
    await fs.mkdir(path.dirname(to), { recursive: true });
    const bytes = appRuntimeBytes(file, gitShow(`packages/runtime/${file}`));
    await fs.writeFile(to, file.endsWith('.ts') ? bytes.toString('utf8').replace(/\n/g, '\r\n') : bytes);
  }
}

async function app(dependencies: Record<string, string>) {
  const root = await fs.realpath(await fs.mkdtemp(path.join(process.env.DELIVERY_SCRATCH ?? os.tmpdir(), 'core-copies-')));
  const dir = path.join(root, 'projects', 'core', 'demo');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, 'package.json'), JSON.stringify({ name: 'demo', dependencies }, null, 2));
  const p = { dir, id: 'core/demo', origin: 'workspace' } as unknown as Project;
  const copies = await appCoreCopies(core, p);
  // Start every declared copy as this core writes it.
  for (const copy of copies) for (const [file, bytes] of copy.expected) {
    const to = path.join(dir, ...copy.folder.split('/'), ...file.split('/'));
    await fs.mkdir(path.dirname(to), { recursive: true });
    await fs.writeFile(to, bytes);
  }
  return { root, dir, p, copies, dispose: () => fs.rm(root, { recursive: true, force: true }) };
}

test('Rebuild refreshes an unedited older runtime copy, writes new files and records what it wrote', async () => {
  const f = await app({ '@app/runtime': 'file:./runtime' });
  try {
    assert.deepEqual(f.copies.map((copy) => copy.folder), ['runtime']);
    assert.deepEqual((await coreCopyStatus(core, f.p, f.copies)).map((item) => item.state), ['current']);
    // The whole copy an older core wrote: older files, without the files added since.
    await olderRuntime(f.dir);
    // A hard link from the copy into node_modules (as a package manager may leave it) must not be written through.
    const outside = path.join(f.dir, 'node_modules-linked.ts');
    await fs.writeFile(outside, gitShow('packages/runtime/src/stereo.ts'));
    await fs.rm(path.join(f.dir, 'runtime', 'src', 'stereo.ts'));
    await fs.link(outside, path.join(f.dir, 'runtime', 'src', 'stereo.ts'));
    const status = await coreCopyStatus(core, f.p, f.copies);
    assert.deepEqual(status.map((item) => [item.state, item.edited]), [['stale', []]]);
    const lines: string[] = [];
    const result = await refreshCoreCopies(core, f.root, f.p, (line) => lines.push(line));
    assert.deepEqual(result.refreshed, ['runtime']);
    assert.match(lines.join('\n'), /Refreshed runtime\/ from this core's packages\/runtime \(\d+ changed, [1-9]\d* added, \d+ removed\)\./);
    assert.deepEqual((await coreCopyStatus(core, f.p, f.copies)).map((item) => item.state), ['current']);
    assert.deepEqual(await fs.readFile(outside), gitShow('packages/runtime/src/stereo.ts'), 'the hard-linked file outside the copy is untouched');
    const record = JSON.parse(await fs.readFile(path.join(f.dir, CORE_COPIES_RECORD), 'utf8'));
    assert.equal(record.copies.runtime.source, 'packages/runtime');
    assert.equal(Object.keys(record.copies.runtime.files).length, f.copies[0].expected.size);
    assert.deepEqual(record.pendingInstall, { unfrozen: result.dependenciesChanged }, 'the install after the refresh is pending until it succeeds');
    assert.deepEqual((await fs.readdir(f.dir)).filter((name) => /\.(refresh|old)-/.test(name) || name.endsWith('.tmp')), [], 'no leftovers');
  } finally { await f.dispose(); }
});

test('a copy with the app\'s own changes is refused before any write; Replace with core runtime discards them', async () => {
  const f = await app({ '@app/runtime': 'file:./runtime' });
  try {
    const index = path.join(f.dir, 'runtime', 'src', 'index.ts');
    await fs.appendFile(index, '\n// my local fix\n');
    await fs.writeFile(path.join(f.dir, 'runtime', 'src', 'mine.ts'), 'export const mine = 1;\n');
    // (Listed against the closest committed version: uncommitted core edits in a checkout would show up too.)
    const [status] = await coreCopyStatus(core, f.p, f.copies);
    assert.equal(status.state, 'edited');
    for (const file of ['src/index.ts', 'src/mine.ts']) assert.ok(status.edited.includes(file), file);
    const before = await fs.readFile(index);
    await assert.rejects(refreshCoreCopies(core, f.root, f.p, () => {}), (error: Error & { code?: string; status?: number }) =>
      error.code === 'core-copy-edited' && error.status === 409 && /runtime\/ \(.*src\/index\.ts.*src\/mine\.ts/.test(error.message) && /Replace with core runtime/.test(error.message));
    assert.deepEqual(await fs.readFile(index), before, 'nothing written');
    const lines: string[] = [];
    await refreshCoreCopies(core, f.root, f.p, (line) => lines.push(line), { replace: true });
    assert.match(lines.join('\n'), /replacing the app's changes to \d+ files/);
    assert.deepEqual((await coreCopyStatus(core, f.p, f.copies)).map((item) => item.state), ['current']);
  } finally { await f.dispose(); }
});

test('a copy written by a newer core than this one is recognised from the app\'s record, not taken for edits', async () => {
  const f = await app({ '@app/runtime': 'file:./runtime' });
  try {
    await refreshCoreCopies(core, f.root, f.p, () => {});
    const index = path.join(f.dir, 'runtime', 'src', 'index.ts');
    await fs.appendFile(index, '\n// from a newer core\n');
    const record = JSON.parse(await fs.readFile(path.join(f.dir, CORE_COPIES_RECORD), 'utf8'));
    const { createHash } = await import('node:crypto');
    record.copies.runtime.files['src/index.ts'] = createHash('sha256').update(await fs.readFile(index)).digest('hex');
    await fs.writeFile(path.join(f.dir, CORE_COPIES_RECORD), JSON.stringify(record));
    assert.deepEqual((await coreCopyStatus(core, f.p, f.copies)).map((item) => item.state), ['stale']);
  } finally { await f.dispose(); }
});

test('component library copies are refreshed the same way; their package.json is compared as copies rewrite it', async () => {
  const f = await app({ '@app/runtime': 'file:./runtime', '@app/ui-components': 'file:./libraries/app-ui-components' });
  try {
    assert.deepEqual(f.copies.map((copy) => copy.folder), ['runtime', 'libraries/app-ui-components']);
    const library = f.copies[1];
    assert.equal(JSON.parse(library.expected.get('package.json')!.toString()).dependencies['@app/runtime'], 'file:../../runtime');
    // An older core's declaration, rewritten as a copy holds it, in another key order: unedited.
    const declaration = path.join(f.dir, 'libraries', 'app-ui-components', 'package.json');
    const old = library.declaration(JSON.parse(gitShow('embedded/projects/core/ui-kit/package.json').toString()));
    await fs.writeFile(declaration, JSON.stringify(Object.fromEntries(Object.entries(old).reverse()), null, 2));
    assert.deepEqual((await coreCopyStatus(core, f.p, f.copies)).map((item) => [item.state, item.edited]), [['current', []], ['stale', []]]);
    // A dependency the app added to the library copy is the app's own change.
    await fs.writeFile(declaration, JSON.stringify({ ...old, dependencies: { ...(old.dependencies as object), extra: '1.0.0' } }, null, 2));
    assert.deepEqual((await coreCopyStatus(core, f.p, f.copies)).map((item) => [item.state, item.edited]), [['current', []], ['edited', ['package.json']]]);
  } finally { await f.dispose(); }
});

test('an app without core copies has none; other file: dependencies are the app\'s own', async () => {
  const f = await app({ three: '0.170.0', mine: 'file:./vendor/mine' });
  try { assert.deepEqual(f.copies, []); assert.deepEqual(await refreshCoreCopies(core, f.root, f.p, () => {}), { refreshed: [], dependenciesChanged: false }); }
  finally { await f.dispose(); }
});

test('Rebuild of a workspace app refreshes its copies first; the menu offers Replace with core runtime', () => {
  const panel = read('../src/panel.ts'), app = read('../ui/app.js'), html = read('../ui/index.html');
  assert.match(panel, /const copies = await this\.refreshAppCoreCopies\(p, ctx, replace\);\r?\n\s*await this\.rebuildBrowserOutput\(p, m, ctx, copies\.dependenciesChanged\);\r?\n.*\r?\n\s*if \(!p\.workingRoot && p\.origin !== 'bundled'\) await completeCoreCopiesInstall\(/);
  assert.match(panel, /if \(p\.workingRoot \|\| p\.origin === 'bundled'\) return \{ refreshed: \[\], dependenciesChanged: false \};/);
  assert.match(panel, /case 'replace-core-copies':\r?\n\s*sendJson\(res, 202, jobSummary\(this\.replaceCoreCopies\(p\)\)\);/);
  assert.match(panel, /this\.bootstrapPackageLock \|\| unfrozen \? '--no-frozen-lockfile' : '--frozen-lockfile'/);
  assert.match(html, /data-act="replace-core-copies" hidden>Replace with core runtime<\/button>/);
  assert.match(app, /api\('POST', `\$\{projectUrl\(id\)\}\/replace-core-copies`\)/);
  assert.match(app, /title: 'Replace with core runtime', danger: true/);
});

test('with a record only the record decides: an older core version of a file is still an edit', async () => {
  const f = await app({ '@app/runtime': 'file:./runtime' });
  try {
    await refreshCoreCopies(core, f.root, f.p, () => {});
    // The file is content the core's history held, but not what the record says was written.
    await fs.writeFile(path.join(f.dir, 'runtime', 'src', 'index.ts'), gitShow('packages/runtime/src/index.ts'));
    await fs.rm(path.join(f.dir, 'runtime', 'src', 'stereo.ts'));
    assert.deepEqual((await coreCopyStatus(core, f.p, f.copies)).map((item) => [item.state, item.edited]), [['edited', ['src/index.ts', 'src/stereo.ts (deleted)']]]);
    await assert.rejects(refreshCoreCopies(core, f.root, f.p, () => {}), /has changes of its own/);
  } finally { await f.dispose(); }
});

test('without a record the copy must be one whole older version: a deleted or moved file is an edit', async () => {
  const f = await app({ '@app/runtime': 'file:./runtime' });
  try {
    await olderRuntime(f.dir);
    assert.deepEqual((await coreCopyStatus(core, f.p, f.copies)).map((item) => item.state), ['stale']);
    const stereo = path.join(f.dir, 'runtime', 'src', 'stereo.ts'), bytes = await fs.readFile(stereo);
    await fs.rm(stereo);
    let [status] = await coreCopyStatus(core, f.p, f.copies);
    assert.equal(status.state, 'edited');
    assert.ok(status.edited.includes('src/stereo.ts (deleted)'), status.edited.join(', '));
    // The same content at another path is not that version either.
    await fs.writeFile(path.join(f.dir, 'runtime', 'src', 'moved-stereo.ts'), bytes);
    [status] = await coreCopyStatus(core, f.p, f.copies);
    assert.equal(status.state, 'edited');
    assert.ok(status.edited.includes('src/moved-stereo.ts'), status.edited.join(', '));
  } finally { await f.dispose(); }
});

test('an install interrupted after a refresh is repeated, unfrozen when it was, until a Rebuild completes', async () => {
  const f = await app({ '@app/runtime': 'file:./runtime' });
  try {
    await olderRuntime(f.dir);
    await refreshCoreCopies(core, f.root, f.p, () => {});
    // Simulate a refresh whose declared dependencies changed and whose install then failed.
    const file = path.join(f.dir, CORE_COPIES_RECORD), record = JSON.parse(await fs.readFile(file, 'utf8'));
    await fs.writeFile(file, JSON.stringify({ ...record, pendingInstall: { unfrozen: true } }));
    const lines: string[] = [];
    const again = await refreshCoreCopies(core, f.root, f.p, (line) => lines.push(line));
    assert.deepEqual(again, { refreshed: [], dependenciesChanged: true }, 'nothing to refresh, but the install runs unfrozen');
    assert.match(lines.join('\n'), /install did not finish; installing again/);
    assert.deepEqual(JSON.parse(await fs.readFile(file, 'utf8')).pendingInstall, { unfrozen: true }, 'still pending until the Rebuild succeeds');
    await completeCoreCopiesInstall(core, f.root, f.p);
    assert.equal(JSON.parse(await fs.readFile(file, 'utf8')).pendingInstall, undefined);
    assert.deepEqual(await refreshCoreCopies(core, f.root, f.p, () => {}), { refreshed: [], dependenciesChanged: false });
  } finally { await f.dispose(); }
});
