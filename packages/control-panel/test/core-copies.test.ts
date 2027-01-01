import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import fs from 'node:fs/promises';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import path from 'node:path';
import { mock, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { appCoreCopies, completeCoreCopiesInstall, CORE_COPIES_RECORD, coreCopiesOutOfDate, coreCopyStatus, editedCoreCopies, refreshCoreCopies } from '../src/core-copies.ts';
import { APP_RUNTIME_SOURCE, appRuntimeBytes, isRuntimeFile } from '../src/app-runtime.ts';
import { isCoreCopyBackup } from '../src/core-copy-backup.ts';
import { duplicateSkip } from '../src/embedded-projects.ts';
import { sourcePayloadPath } from '../src/source-payload.ts';
import type { Project } from '../src/projects.ts';
import { appSourceSync } from './app-source.ts';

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
  const root = await fs.realpath(await temporaryDirectory(undefined, { prefix: 'core-copies' }));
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

test('runtime sync is a Git no-op after CRLF checkout and refreshes real changes with LF', async t => {
  const root = await fs.realpath(await temporaryDirectory(t, { prefix: 'runtime-eol' }));
  const core = path.join(root, 'core'), dir = path.join(root, 'app');
  const source = path.join(core, APP_RUNTIME_SOURCE), runtime = path.join(dir, 'runtime');
  const p = { dir, id: 'demo', origin: 'workspace' } as unknown as Project;
  const git = (...args: string[]) => execFileSync('git', ['-C', dir, '-c', 'core.autocrlf=true', ...args], { encoding: 'utf8' });
  const crlf = (text: string) => text.replace(/\n/g, '\r\n');
  const hash = (text: string) => createHash('sha256').update(text).digest('hex');
  const values = { 'package.json': '{\n  "name": "@app/runtime"\n}\n', 'src/main.ts': 'export const value = 1;\n' };
  for (const [file, text] of Object.entries(values)) {
    for (const folder of [source, runtime]) {
      const target = path.join(folder, file);
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(target, folder === source ? crlf(text) : text);
    }
  }
  await fs.writeFile(path.join(dir, 'package.json'), JSON.stringify({ dependencies: { '@app/runtime': 'file:./runtime' } }));
  const receipt = path.join(dir, CORE_COPIES_RECORD);
  await fs.writeFile(receipt, JSON.stringify({ copies: { runtime: { source: 'packages/runtime', files: {
    'package.json': hash(crlf(values['package.json'])), 'src/main.ts': hash(values['src/main.ts']),
  } } } }, null, 2) + '\n');
  git('init', '-q');
  // Exercise both directions: the CRLF checkout has an LF-era hash, the LF override a CRLF-era hash.
  await fs.writeFile(path.join(dir, '.gitattributes'), 'runtime/package.json text eol=lf\n');
  git('add', '.');
  await fs.rm(runtime, { recursive: true });
  await fs.rm(receipt);
  git('checkout-index', '--force', '--all');
  const appSource = path.join(runtime, 'src/main.ts'), coreSource = path.join(source, 'src/main.ts');
  const appPackage = path.join(runtime, 'package.json');
  assert.equal(await fs.readFile(appSource, 'utf8'), crlf(values['src/main.ts']));
  assert.equal(await fs.readFile(appPackage, 'utf8'), values['package.json']);
  const saved = await fs.readFile(receipt);
  assert.deepEqual(await coreCopiesOutOfDate(core, p), []);
  assert.deepEqual(await refreshCoreCopies(core, root, p, () => {}), { refreshed: [], dependenciesChanged: false, backups: [] });
  assert.equal(git('diff', '--exit-code'), '');
  assert.equal(await fs.readFile(appSource, 'utf8'), crlf(values['src/main.ts']), 'do not rewrite current checkout bytes');
  assert.deepEqual(await fs.readFile(receipt), saved, 'keep compatible legacy hashes and the receipt itself unchanged');

  const changed = 'export const value = 2;\n';
  await fs.writeFile(coreSource, crlf(changed));
  assert.deepEqual((await coreCopyStatus(core, p, await appCoreCopies(core, p))).map(item => item.state), ['stale']);
  const lines: string[] = [];
  assert.deepEqual(await refreshCoreCopies(core, root, p, line => lines.push(line)), { refreshed: ['runtime'], dependenciesChanged: false, backups: [] });
  assert.match(lines.join('\n'), /\(1 changed, 0 added, 0 removed\)/);
  assert.equal(await fs.readFile(appSource, 'utf8'), changed);
  assert.deepEqual(JSON.parse(await fs.readFile(receipt, 'utf8')).copies.runtime.files, {
    'package.json': hash(values['package.json']), 'src/main.ts': hash(changed),
  });
});

test('a current runtime regenerates a partial receipt without refreshing the copy', async () => {
  const f = await app({ '@app/runtime': 'file:./runtime' });
  try {
    const receipt = path.join(f.dir, CORE_COPIES_RECORD);
    for (const files of [null, undefined, [], 'invalid']) {
      await fs.writeFile(receipt, JSON.stringify({ copies: { runtime: { source: 'packages/runtime', files } } }));
      assert.deepEqual(await refreshCoreCopies(core, f.root, f.p, () => {}), { refreshed: [], dependenciesChanged: false, backups: [] });
      const record = JSON.parse(await fs.readFile(receipt, 'utf8'));
      assert.deepEqual(record.copies.runtime.files, Object.fromEntries([...f.copies[0].expected]
        .map(([file, bytes]) => [file, createHash('sha256').update(bytes).digest('hex')])));
    }
  } finally { await f.dispose(); }
});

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

test('Rebuild replaces a copy with the app\'s own changes, keeping the old copy as a timestamped backup named in the log', async () => {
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
    await fs.mkdir(path.join(f.dir, 'runtime', 'node_modules', 'dep'), { recursive: true });
    const lines: string[] = [];
    const result = await refreshCoreCopies(core, f.root, f.p, (line) => lines.push(line));
    assert.deepEqual(result.refreshed, ['runtime']);
    assert.equal(result.backups.length, 1);
    const [backup] = result.backups;
    assert.match(backup, /^runtime\.backup-\d{8}-\d{6}$/);
    assert.ok(isCoreCopyBackup(backup));
    const log = lines.join('\n');
    assert.match(log, /runtime\/ has changes of its own \(.*src\/index\.ts.*src\/mine\.ts.*\); replacing it with this core's version and keeping the old copy as runtime\.backup-\d{8}-\d{6}\/\./);
    assert.match(log, new RegExp(`Backup of runtime/ with the app's own changes: ${backup.replace('.', '\\.')}/`));
    assert.deepEqual((await coreCopyStatus(core, f.p, f.copies)).map((item) => item.state), ['current']);
    assert.deepEqual(await fs.readFile(path.join(f.dir, backup, 'src', 'index.ts')), before, 'the edited file is kept in the backup');
    assert.equal(await fs.readFile(path.join(f.dir, backup, 'src', 'mine.ts'), 'utf8'), 'export const mine = 1;\n');
    assert.equal(await fs.access(path.join(f.dir, backup, 'node_modules')).then(() => true, () => false), false, 'installed dependencies are not kept');
    // A second edit in the same second gets its own backup.
    await fs.appendFile(index, '\n// again\n');
    const again = await refreshCoreCopies(core, f.root, f.p, () => {});
    assert.equal(again.backups.length, 1);
    assert.notEqual(again.backups[0], backup);
    assert.ok(isCoreCopyBackup(again.backups[0]));
  } finally { await f.dispose(); }
});

test('an automatic refresh (XR2-693 part 2) leaves a copy with the app\'s own changes alone with one log line and still refreshes an unedited one', async () => {
  const f = await app({ '@app/runtime': 'file:./runtime' });
  try {
    const index = path.join(f.dir, 'runtime', 'src', 'index.ts');
    await fs.appendFile(index, '\n// my local fix\n');
    const edited = await fs.readFile(index);
    assert.deepEqual(await editedCoreCopies(core, f.p), ['runtime']);
    const lines: string[] = [];
    const result = await refreshCoreCopies(core, f.root, f.p, line => lines.push(line), { keepEdited: true });
    assert.deepEqual([result.refreshed, result.backups], [[], []]);
    assert.deepEqual(lines.filter(line => line.startsWith('runtime/ has changes of its own')).length, 1, lines.join('\n'));
    assert.deepEqual(await fs.readFile(index), edited, 'the edited copy is not replaced');
    assert.deepEqual((await fs.readdir(f.dir)).filter(name => name.startsWith('runtime.')), [], 'and no backup is made');

    await olderRuntime(f.dir);
    assert.deepEqual(await editedCoreCopies(core, f.p), [], 'an unedited older copy is not edited');
    assert.deepEqual((await refreshCoreCopies(core, f.root, f.p, () => {}, { keepEdited: true })).refreshed, ['runtime']);
  } finally { await f.dispose(); }
});

test('a copy written by a newer core than this one is recognised from the app\'s record, not taken for edits', async () => {
  const f = await app({ '@app/runtime': 'file:./runtime' });
  try {
    await refreshCoreCopies(core, f.root, f.p, () => {});
    const index = path.join(f.dir, 'runtime', 'src', 'index.ts');
    await fs.appendFile(index, '\n// from a newer core\n');
    const record = JSON.parse(await fs.readFile(path.join(f.dir, CORE_COPIES_RECORD), 'utf8'));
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
    // A core commit's declaration, rewritten as a copy holds it, in another key order: unedited. It comes from the last
    // commit that changed the library's src/, so some core version holds it together with the copy's current src/
    // (a declaration older than that, e.g. three 0.170.0 before r188, never sat beside these sources).
    const declaration = path.join(f.dir, 'libraries', 'app-ui-components', 'package.json');
    const sources = execFileSync('git', ['-C', core, 'log', '-1', '--format=%H', '--', 'embedded/projects/core/ui-kit/src']).toString().trim();
    const old = library.declaration(JSON.parse(execFileSync('git', ['-C', core, 'show', `${sources}:embedded/projects/core/ui-kit/package.json`]).toString()));
    await fs.writeFile(declaration, JSON.stringify(Object.fromEntries(Object.entries(old).reverse()), null, 2));
    assert.deepEqual((await coreCopyStatus(core, f.p, f.copies)).map((item) => [item.state, item.edited]), [['current', []], ['stale', []]]);
    // A dependency the app added to the library copy is the app's own change.
    await fs.writeFile(declaration, JSON.stringify({ ...old, dependencies: { ...(old.dependencies as object), extra: '1.0.0' } }, null, 2));
    assert.deepEqual((await coreCopyStatus(core, f.p, f.copies)).map((item) => [item.state, item.edited]), [['current', []], ['edited', ['package.json']]]);
  } finally { await f.dispose(); }
});

test('Rebuild aligns old template pins with the refreshed runtime without replacing custom dependencies', async () => {
  const f = await app({ '@app/runtime': 'file:./runtime', three: '0.170.0', 'other-lib': 'file:./mine' });
  try {
    await olderRuntime(f.dir);
    const file = path.join(f.dir, 'package.json');
    const before = JSON.parse(await fs.readFile(file, 'utf8'));
    before.devDependencies = { '@types/three': '0.170.0', untouched: '^2.0.0' };
    await fs.writeFile(file, JSON.stringify(before));
    const lines: string[] = [];
    assert.equal((await refreshCoreCopies(core, f.root, f.p, line => lines.push(line))).dependenciesChanged, true);
    const after = JSON.parse(await fs.readFile(file, 'utf8'));
    assert.deepEqual(after, { ...before, dependencies: { ...before.dependencies, three: '0.188.0' }, devDependencies: { ...before.devDependencies, '@types/three': '0.187.0' } });
    assert.match(lines.join('\n'), /Aligned app package.json three and @types\/three/);
    assert.deepEqual(JSON.parse(await fs.readFile(path.join(f.dir, CORE_COPIES_RECORD), 'utf8')).pendingInstall, { unfrozen: true });
    await completeCoreCopiesInstall(core, f.root, f.p);
    after.dependencies.three = '^0.188.0';
    await fs.writeFile(file, JSON.stringify(after));
    assert.equal((await refreshCoreCopies(core, f.root, f.p, () => {})).dependenciesChanged, false);
    assert.deepEqual(JSON.parse(await fs.readFile(file, 'utf8')), after);
  } finally { await f.dispose(); }
});

test('Rebuild advances an r187 app pin to r188 and leaves @types/three at 0.187.0', async () => {
  const f = await app({ '@app/runtime': 'file:./runtime', three: '0.187.0' });
  try {
    await olderRuntime(f.dir);
    const file = path.join(f.dir, 'package.json');
    const before = JSON.parse(await fs.readFile(file, 'utf8'));
    before.devDependencies = { '@types/three': '0.187.0' };
    await fs.writeFile(file, JSON.stringify(before));
    assert.equal((await refreshCoreCopies(core, f.root, f.p, () => {})).dependenciesChanged, true);
    assert.deepEqual(JSON.parse(await fs.readFile(file, 'utf8')), { ...before, dependencies: { ...before.dependencies, three: '0.188.0' } });
  } finally { await f.dispose(); }
});

test('Rebuild stages the legacy font without inspecting or editing renamed scenes or comments', async () => {
  const f = await app({ '@app/runtime': 'file:./runtime', three: '0.170.0' });
  try {
    const fontDirectory = path.join(f.dir, 'assets/fonts/helvetiker');
    const readme = path.join(fontDirectory, 'README.md');
    await fs.mkdir(fontDirectory, { recursive: true }); await fs.writeFile(readme, 'Keep this project note.');
    const source = path.join(f.dir, 'src/assets/starter-scene.tsx'), note = path.join(f.dir, 'src/notes.ts');
    await fs.mkdir(path.dirname(source), { recursive: true });
    const legacy = 'three/examples/fonts/helvetiker_bold.typeface.json';
    const code = `import fontData from '${legacy}';\n`, comment = `// The starter once used ${legacy}.\n`;
    await fs.writeFile(source, code); await fs.writeFile(note, comment);
    assert.equal((await refreshCoreCopies(core, f.root, f.p, () => {})).dependenciesChanged, true);
    assert.equal(await fs.readFile(source, 'utf8'), code);
    assert.equal(await fs.readFile(note, 'utf8'), comment);
    const font = 'helvetiker_bold.typeface.json';
    assert.deepEqual(await fs.readFile(path.join(fontDirectory, font)), await fs.readFile(path.join(core, 'third_party/fonts/files', font)));
    assert.equal(await fs.readFile(readme, 'utf8'), 'Keep this project note.');
    assert.match(await fs.readFile(path.join(fontDirectory, 'VENDORED-NOTICE.txt'), 'utf8'), /LicenseRef-MgOpen-Font/);
  } finally { await f.dispose(); }
});

test('Rebuild refuses a conflicting legacy font notice before advancing dependency pins', async () => {
  const f = await app({ '@app/runtime': 'file:./runtime', three: '0.170.0' });
  try {
    const manifest = path.join(f.dir, 'package.json'), before = await fs.readFile(manifest);
    const dir = path.join(f.dir, 'assets/fonts/helvetiker');
    await fs.mkdir(dir, { recursive: true });
    const notice = path.join(dir, 'LICENSE'); await fs.writeFile(notice, 'Authored notice');
    await assert.rejects(refreshCoreCopies(core, f.root, f.p, () => {}), /without overwriting.*LICENSE/);
    assert.deepEqual(await fs.readFile(manifest), before);
    assert.deepEqual(await fs.readdir(dir), ['LICENSE']);
    assert.equal(await fs.readFile(notice, 'utf8'), 'Authored notice');
  } finally { await f.dispose(); }
});

test('Rebuild refuses a truncated legacy font without changing pins or overwriting it', async () => {
  const f = await app({ '@app/runtime': 'file:./runtime', three: '0.170.0' });
  try {
    const manifest = path.join(f.dir, 'package.json'), before = await fs.readFile(manifest);
    const name = 'helvetiker_bold.typeface.json', dir = path.join(f.dir, 'assets/fonts/helvetiker');
    const checked = await fs.readFile(path.join(core, 'third_party/fonts/files', name));
    await fs.mkdir(dir, { recursive: true });
    const font = path.join(dir, name), truncated = checked.subarray(0, 100);
    await fs.writeFile(font, truncated);
    await assert.rejects(refreshCoreCopies(core, f.root, f.p, () => {}), /without overwriting.*helvetiker_bold/);
    assert.deepEqual(await fs.readFile(manifest), before);
    assert.deepEqual(await fs.readFile(font), truncated);
    assert.deepEqual(await fs.readdir(dir), [name]);
    const mismatched = Buffer.from(checked); mismatched[10] ^= 1;
    await fs.writeFile(font, mismatched);
    await assert.rejects(refreshCoreCopies(core, f.root, f.p, () => {}), /without overwriting.*helvetiker_bold/);
    assert.deepEqual(await fs.readFile(manifest), before);
    assert.deepEqual(await fs.readFile(font), mismatched);
    // The verified file is accepted and left in place once the conflict is resolved by the owner.
    await fs.writeFile(font, checked);
    assert.equal((await refreshCoreCopies(core, f.root, f.p, () => {})).dependenciesChanged, true);
    assert.deepEqual(await fs.readFile(font), checked);
  } finally { await f.dispose(); }
});

test('Rebuild publishes the checked font atomically without replacing a concurrent file', async t => {
  const f = await app({ '@app/runtime': 'file:./runtime', three: '0.170.0' });
  try {
    const manifest = path.join(f.dir, 'package.json'), before = await fs.readFile(manifest);
    const name = 'helvetiker_bold.typeface.json', dir = path.join(f.dir, 'assets/fonts/helvetiker');
    const font = path.join(dir, name), checked = await fs.readFile(path.join(core, 'third_party/fonts/files', name));
    const link = fs.link.bind(fs);
    const publish = t.mock.method(fs, 'link', async (source: string, destination: string) => {
      if (destination === font) {
        await assert.rejects(fs.access(font), { code: 'ENOENT' });
        assert.deepEqual(await fs.readFile(source), checked, 'the temporary file is complete before publishing');
        await fs.writeFile(font, 'Concurrent author', { flag: 'wx' });
      }
      await link(source, destination);
    });
    await assert.rejects(refreshCoreCopies(core, f.root, f.p, () => {}), /without overwriting.*helvetiker_bold/);
    assert.deepEqual(await fs.readFile(manifest), before);
    assert.equal(await fs.readFile(font, 'utf8'), 'Concurrent author');
    publish.mock.restore();
    await fs.unlink(font);
    assert.equal((await refreshCoreCopies(core, f.root, f.p, () => {})).dependenciesChanged, true);
    assert.deepEqual(await fs.readFile(font), checked);
    assert.equal((await fs.stat(font)).nlink, 1, 'no staged link survives successful publication');
  } finally { await f.dispose(); }
});

test('an app without core copies has none; other file: dependencies are the app\'s own', async () => {
  const f = await app({ three: '0.170.0', mine: 'file:./vendor/mine' });
  try { assert.deepEqual(f.copies, []); assert.deepEqual(await refreshCoreCopies(core, f.root, f.p, () => {}), { refreshed: [], dependenciesChanged: false, backups: [] }); }
  finally { await f.dispose(); }
});

test('Rebuild of a workspace app refreshes its copies first; there is no separate replace command', () => {
  const panel = read('../src/panel.ts'), service = read('../src/features/rebuild/service.ts'), app = appSourceSync(), html = read('../ui/pages/index.html');
  assert.match(service, /const copies = await this\.refreshAppCoreCopies\(p, ctx\);\r?\n\s*await this\.browserBuild\.rebuildBrowserOutput\(p, m, ctx, \{ unfrozen: copies\.dependenciesChanged, refresh: copies\.refreshed\.length > 0 \}\);\r?\n.*\r?\n\s*if \(!p\.workingRoot && p\.origin !== 'bundled'\) await completeCoreCopiesInstall\(/);
  assert.match(service, /if \(p\.workingRoot \|\| p\.origin === 'bundled'\) return \{ refreshed: \[\], dependenciesChanged: false, backups: \[\] \};/);
  for (const text of [panel, app, html]) assert.doesNotMatch(text, /replace-core-copies|Replace with core runtime|replaceCoreCopies/);
  assert.match(panel, /this\.bootstrapPackageLock \|\| unfrozen \? '--no-frozen-lockfile' : '--frozen-lockfile'/);
});

test('core-copy backups are left out of installs, Copy, Duplicate and packages', () => {
  for (const name of ['runtime.backup-20261214-153000', 'app-ui-components.backup-20261214-153000-2']) assert.ok(isCoreCopyBackup(name), name);
  for (const name of ['runtime', 'runtime.backup', 'backup-20261214-153000', 'runtime.backup-2026-12-14']) assert.ok(!isCoreCopyBackup(name), name);
  const skip = duplicateSkip({ name: 'demo', kind: 'app', scripts: { build: 'vite build' } } as never);
  assert.ok(skip('', 'runtime.backup-20261214-153000'));
  assert.ok(skip('libraries', 'app-ui-components.backup-20261214-153000'));
  assert.ok(!skip('', 'runtime'));
  assert.ok(!sourcePayloadPath('runtime.backup-20261214-153000/src/index.ts'));
  assert.ok(!sourcePayloadPath('libraries/app-ui-components.backup-20261214-153000/package.json'));
  assert.ok(sourcePayloadPath('runtime/src/index.ts'));
  const panel = read('../src/panel.ts'), projects = read('../src/embedded-projects.ts'), inputs = read('../src/embedded-inputs.ts');
  assert.match(panel, /PACKAGE_GRAPH_IGNORED\.has\(entry\.name\) \|\| isCoreCopyBackup\(entry\.name\)/);
  assert.match(projects, /OMIT\.has\(lower\) \|\| isCoreCopyBackup\(name\)/);
  assert.match(inputs, /OMIT\.has\(name\.toLowerCase\(\)\) \|\| isCoreCopyBackup\(name\)/);
});

test('with a record only the record decides: an older core version of a file is still an edit', async () => {
  const f = await app({ '@app/runtime': 'file:./runtime' });
  try {
    await refreshCoreCopies(core, f.root, f.p, () => {});
    // The file is content the core's history held, but not what the record says was written.
    await fs.writeFile(path.join(f.dir, 'runtime', 'src', 'index.ts'), gitShow('packages/runtime/src/index.ts'));
    await fs.rm(path.join(f.dir, 'runtime', 'src', 'stereo.ts'));
    assert.deepEqual((await coreCopyStatus(core, f.p, f.copies)).map((item) => [item.state, item.edited]), [['edited', ['src/index.ts', 'src/stereo.ts (deleted)']]]);
    const lines: string[] = [];
    assert.equal((await refreshCoreCopies(core, f.root, f.p, (line) => lines.push(line))).backups.length, 1);
    assert.match(lines.join('\n'), /runtime\/ has changes of its own \(src\/index\.ts, src\/stereo\.ts \(deleted\)\)/);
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
    assert.deepEqual(again, { refreshed: [], dependenciesChanged: true, backups: [] }, 'nothing to refresh, but the install runs unfrozen');
    assert.match(lines.join('\n'), /install did not finish; installing again/);
    assert.deepEqual(JSON.parse(await fs.readFile(file, 'utf8')).pendingInstall, { unfrozen: true }, 'still pending until the Rebuild succeeds');
    await completeCoreCopiesInstall(core, f.root, f.p);
    assert.equal(JSON.parse(await fs.readFile(file, 'utf8')).pendingInstall, undefined);
    assert.deepEqual(await refreshCoreCopies(core, f.root, f.p, () => {}), { refreshed: [], dependenciesChanged: false, backups: [] });
  } finally { await f.dispose(); }
});

test('a record in the first format ({ runtime: { source, files } }) still decides: an edit is backed up, never lost', async () => {
  const f = await app({ '@app/runtime': 'file:./runtime' });
  try {
    await refreshCoreCopies(core, f.root, f.p, () => {});
    const file = path.join(f.dir, CORE_COPIES_RECORD), { copies } = JSON.parse(await fs.readFile(file, 'utf8'));
    await fs.writeFile(file, JSON.stringify({ runtime: copies.runtime }));
    // A deliberate rollback to an older core's runtime: content the core's history held, but not what was recorded.
    await olderRuntime(f.dir);
    const [status] = await coreCopyStatus(core, f.p, f.copies);
    assert.equal(status.state, 'edited');
    const result = await refreshCoreCopies(core, f.root, f.p, () => {});
    assert.equal(result.backups.length, 1);
    assert.ok(await fs.access(path.join(f.dir, result.backups[0], 'src', 'index.ts')).then(() => true, () => false), 'the rolled-back copy is kept');
    assert.ok(JSON.parse(await fs.readFile(file, 'utf8')).copies.runtime, 'rewritten in the current format');
  } finally { await f.dispose(); }
});

test('a refresh that fails on a later copy keeps the pending, unfrozen install for the next Rebuild', async () => {
  const f = await app({ '@app/runtime': 'file:./runtime', '@app/ui-components': 'file:./libraries/app-ui-components' });
  const file = path.join(f.dir, CORE_COPIES_RECORD);
  try {
    await refreshCoreCopies(core, f.root, f.p, () => {});
    await completeCoreCopiesInstall(core, f.root, f.p);
    // Both copies become unedited older versions (recorded), the runtime one with other dependencies.
    const record = JSON.parse(await fs.readFile(file, 'utf8'));
    const runtimePackage = path.join(f.dir, 'runtime', 'package.json'), libraryIndex = path.join(f.dir, 'libraries', 'app-ui-components', 'src', 'index.ts');
    const pkg = JSON.parse(await fs.readFile(runtimePackage, 'utf8'));
    await fs.writeFile(runtimePackage, JSON.stringify({ ...pkg, dependencies: { ...pkg.dependencies, 'left-pad': '1.0.0' } }, null, 2));
    await fs.appendFile(libraryIndex, '\n// older\n');
    record.copies.runtime.files['package.json'] = createHash('sha256').update(await fs.readFile(runtimePackage)).digest('hex');
    record.copies['libraries/app-ui-components'].files['src/index.ts'] = createHash('sha256').update(await fs.readFile(libraryIndex)).digest('hex');
    await fs.writeFile(file, JSON.stringify(record));
    assert.deepEqual((await coreCopyStatus(core, f.p, f.copies)).map((item) => item.state), ['stale', 'stale']);
    // The library copy is in use: its swap fails after the runtime copy was published.
    const rename = fs.rename;
    const failing = mock.method(fs, 'rename', async (from: string, to: string) => {
      if (path.basename(String(from)) === 'app-ui-components') throw Object.assign(new Error('busy'), { code: 'EBUSY' });
      return rename(from, to);
    });
    try { await assert.rejects(refreshCoreCopies(core, f.root, f.p, () => {}), /in use \(EBUSY\)/); }
    finally { failing.mock.restore(); }
    assert.deepEqual(JSON.parse(await fs.readFile(file, 'utf8')).pendingInstall, { unfrozen: true }, 'the install is pending, unfrozen');
    const retry = await refreshCoreCopies(core, f.root, f.p, () => {});
    assert.deepEqual(retry.refreshed, ['libraries/app-ui-components']);
    assert.equal(retry.dependenciesChanged, true, 'the runtime\'s dependency change still unfreezes the install');
  } finally { await f.dispose(); }
});

test('Rebuild all asks whether an app\'s copies are out of date: a differing copy or an unfinished install, not a missing one', async () => {
  const f = await app({ '@app/runtime': 'file:./runtime' });
  try {
    assert.deepEqual(await coreCopiesOutOfDate(core, f.p), [], 'a copy as this core writes it is current');
    await fs.appendFile(path.join(f.dir, 'runtime', 'src', 'index.ts'), '\n// the app\'s own line\n');
    assert.deepEqual(await coreCopiesOutOfDate(core, f.p), ['runtime/ differs from this core'], 'an edited copy is out of date too: Rebuild backs it up');
    await refreshCoreCopies(core, f.root, f.p, () => {});
    assert.deepEqual(await coreCopiesOutOfDate(core, f.p), ['an earlier install did not finish'], 'until the install after the refresh succeeds');
    await completeCoreCopiesInstall(core, f.root, f.p);
    assert.deepEqual(await coreCopiesOutOfDate(core, f.p), []);
    await fs.rm(path.join(f.dir, 'runtime'), { recursive: true, force: true });
    assert.deepEqual(await coreCopiesOutOfDate(core, f.p), [], 'Rebuild does not create a missing copy, so it is not a reason');
  } finally { await f.dispose(); }
});
