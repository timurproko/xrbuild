import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { coreNativeDepsDir, coreDownloadsDir, gitEnv, migrateLegacyNativeDeps } from './native-deps.mjs';
import { sha256File, syncSources } from './fetch-deps.mjs';

const quiet = () => { const lines = []; return { lines, log: (l) => lines.push(l), warn: (l) => lines.push(`warn: ${l}`) }; };
function checkout(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'native-deps-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  execFileSync('git', ['init', '-q', dir]);
  fs.mkdirSync(path.join(dir, 'third_party'));
  fs.writeFileSync(path.join(dir, 'third_party', 'README.md'), 'ours');
  execFileSync('git', ['add', 'third_party/README.md'], { cwd: dir });
  return dir;
}
const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };

test('the core native dependency root is the ignored .cache/native-deps with a .downloads cache', () => {
  assert.equal(coreNativeDepsDir('C:/repo'), path.join('C:/repo', '.cache', 'native-deps'));
  assert.equal(coreDownloadsDir('C:/repo'), path.join('C:/repo', '.cache', 'native-deps', '.downloads'));
});

test('legacy entries are renamed into .cache/native-deps and verified files are reused, not downloaded again', async (t) => {
  const repo = checkout(t), out = quiet();
  write(path.join(repo, 'third_party/nlohmann/nlohmann/json.hpp'), 'header');
  write(path.join(repo, 'third_party/.cache/cef.tar.bz2'), 'archive');
  write(path.join(repo, 'third_party/hand-tracking/sensor/sdk.dll'), 'sdk');
  const result = migrateLegacyNativeDeps(repo, out);
  assert.deepEqual(result.moved.sort(), ['.cache', 'hand-tracking', 'nlohmann']);
  const root = coreNativeDepsDir(repo);
  assert.equal(fs.readFileSync(path.join(root, '.downloads/cef.tar.bz2'), 'utf8'), 'archive');
  assert.equal(fs.readFileSync(path.join(root, 'hand-tracking/sensor/sdk.dll'), 'utf8'), 'sdk');
  assert.deepEqual(fs.readdirSync(path.join(repo, 'third_party')), ['README.md'], 'tracked README stays');
  assert.ok(out.lines.includes('moved third_party/nlohmann to .cache/native-deps/nlohmann: fetched dependencies no longer live in third_party/'));
  const src = path.join(repo, 'src.hpp'); write(src, 'header');
  const lock = { 'nlohmann/nlohmann/json.hpp': await sha256File(src) };
  const summary = await syncSources([{ id: 'nlohmann', kind: 'file', from: src, dest: 'nlohmann/nlohmann/json.hpp' }], { root, lock });
  assert.deepEqual(summary.nlohmann, { kept: 1 }, 'the moved file passes its hash and is kept');
  assert.deepEqual(migrateLegacyNativeDeps(repo, quiet()), { moved: [], relinked: [], conflicts: [], failed: false }, 'a second run does nothing');
});

test('an entry in both places is left alone with one warning, and tracked entries are never touched', (t) => {
  const repo = checkout(t), out = quiet();
  write(path.join(repo, 'third_party/cef/old.txt'), 'old');
  write(path.join(coreNativeDepsDir(repo), 'cef/new.txt'), 'new');
  write(path.join(repo, 'third_party/vendor-pkg/file.txt'), 'tracked');
  execFileSync('git', ['add', 'third_party/vendor-pkg/file.txt'], { cwd: repo });
  const result = migrateLegacyNativeDeps(repo, out);
  assert.deepEqual(result, { moved: [], relinked: [], conflicts: ['cef'], failed: false });
  assert.equal(fs.readFileSync(path.join(repo, 'third_party/cef/old.txt'), 'utf8'), 'old');
  assert.equal(fs.readFileSync(path.join(coreNativeDepsDir(repo), 'cef/new.txt'), 'utf8'), 'new');
  assert.ok(fs.existsSync(path.join(repo, 'third_party/vendor-pkg/file.txt')));
  assert.equal(out.lines.filter((l) => l.startsWith('warn:')).length, 1);
  assert.match(out.lines[0], /third_party\/cef and \.cache\/native-deps\/cef both exist/);
});

/** A checkout with one commit and a linked worktree of it (the shape of the primary checkout and a task worktree). */
function withWorktree(t) {
  const primary = checkout(t), worktree = `${primary}-wt`;
  t.after(() => fs.rmSync(worktree, { recursive: true, force: true }));
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-q', '-m', 'init'], { cwd: primary });
  execFileSync('git', ['worktree', 'add', '-q', '--detach', worktree], { cwd: primary });
  return { primary, worktree };
}

test('an old worktree junction is recreated under .cache/native-deps pointing at the primary checkout\'s new location', (t) => {
  const { primary, worktree } = withWorktree(t), out = quiet();
  write(path.join(primary, 'third_party/cef/libcef.dll'), 'cef');
  fs.symlinkSync(path.join(primary, 'third_party/cef'), path.join(worktree, 'third_party/cef'), 'junction');
  const result = migrateLegacyNativeDeps(worktree, out);
  assert.deepEqual(result.relinked, ['cef']);
  const link = path.join(coreNativeDepsDir(worktree), 'cef');
  assert.ok(fs.lstatSync(link).isSymbolicLink());
  assert.equal(fs.realpathSync.native(link).toLowerCase(), fs.realpathSync.native(path.join(coreNativeDepsDir(primary), 'cef')).toLowerCase());
  assert.equal(fs.readFileSync(path.join(link, 'libcef.dll'), 'utf8'), 'cef');
  assert.ok(!fs.existsSync(path.join(worktree, 'third_party/cef')), 'the old link is gone');
  assert.equal(fs.readFileSync(path.join(coreNativeDepsDir(primary), 'cef/libcef.dll'), 'utf8'), 'cef', 'the primary checkout moved, nothing deleted');
});

for (const selector of [null, 'GIT_DIR', 'GIT_COMMON_DIR']) test(`a junction into a third_party folder outside this repository is relinked as it is and nothing there moves${selector ? ` (with ${selector} set to this repository)` : ''}`, (t) => {
  const core = checkout(t), workspace = checkout(t), out = quiet();
  if (selector) {
    const saved = process.env[selector];
    process.env[selector] = path.join(core, '.git');
    t.after(() => { if (saved === undefined) delete process.env[selector]; else process.env[selector] = saved; });
  }
  write(path.join(workspace, 'third_party/tracker/model.bin'), 'private');
  write(path.join(workspace, 'third_party/hand-tracking/sensor/sdk.dll'), 'sdk');
  fs.symlinkSync(path.join(workspace, 'third_party/hand-tracking'), path.join(core, 'third_party/hand-tracking'), 'junction');
  const result = migrateLegacyNativeDeps(core, out);
  assert.deepEqual(result, { moved: [], relinked: ['hand-tracking'], conflicts: [], failed: false });
  assert.deepEqual(fs.readdirSync(path.join(workspace, 'third_party')).sort(), ['README.md', 'hand-tracking', 'tracker'], 'the other folder is untouched');
  assert.ok(!fs.existsSync(coreNativeDepsDir(workspace)), 'nothing is created in the other folder');
  const link = path.join(coreNativeDepsDir(core), 'hand-tracking');
  assert.equal(fs.realpathSync.native(link).toLowerCase(), fs.realpathSync.native(path.join(workspace, 'third_party/hand-tracking')).toLowerCase());
  assert.equal(fs.readFileSync(path.join(link, 'sensor/sdk.dll'), 'utf8'), 'sdk');
});

test('a checkout Git cannot read moves nothing and warns', (t) => {
  const repo = checkout(t), out = quiet();
  write(path.join(repo, 'third_party/cef/libcef.dll'), 'cef');
  fs.rmSync(path.join(repo, '.git'), { recursive: true, force: true });
  fs.writeFileSync(path.join(repo, '.git'), 'gitdir: ./missing-git-dir\n');
  const result = migrateLegacyNativeDeps(repo, out);
  assert.deepEqual(result, { moved: [], relinked: [], conflicts: [], failed: true });
  assert.ok(fs.existsSync(path.join(repo, 'third_party/cef/libcef.dll')), 'nothing was moved');
  assert.match(out.lines.join('\n'), /^warn: Git could not list the tracked files of third_party\/.*nothing was moved/m);
});

test('a folder that is not a checkout still moves its fetched entries', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'native-deps-plain-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  write(path.join(dir, 'third_party/README.md'), 'ours');
  write(path.join(dir, 'third_party/nlohmann/json.hpp'), 'json');
  const result = migrateLegacyNativeDeps(dir, quiet());
  assert.deepEqual(result.moved, ['nlohmann']);
  assert.ok(fs.existsSync(path.join(coreNativeDepsDir(dir), 'nlohmann/json.hpp')));
});

test('a vendored package is never moved, tracked or not, and even when Git fails', (t) => {
  const repo = checkout(t), out = quiet();
  write(path.join(repo, 'third_party/sample-assets/vendored.json'), '{}');
  write(path.join(repo, 'third_party/sample-assets/files/LICENSE.md'), 'MIT');
  write(path.join(repo, 'third_party/nlohmann/json.hpp'), 'json');
  assert.deepEqual(migrateLegacyNativeDeps(repo, out).moved, ['nlohmann'], 'the untracked package stays');
  assert.ok(fs.existsSync(path.join(repo, 'third_party/sample-assets/vendored.json')));
  fs.rmSync(path.join(repo, '.git'), { recursive: true, force: true });
  fs.writeFileSync(path.join(repo, '.git'), 'gitdir: ./missing-git-dir\n');
  assert.deepEqual(migrateLegacyNativeDeps(repo, quiet()), { moved: [], relinked: [], conflicts: [], failed: false }, 'only packages are left: Git is not asked');
  assert.ok(fs.existsSync(path.join(repo, 'third_party/sample-assets/files/LICENSE.md')));
});

test('Git keeps configuration passed through the environment and loses only repository selectors', () => {
  const env = gitEnv({ PATH: '/bin', GIT_DIR: '/elsewhere', git_work_tree: '/w', GIT_INDEX_FILE: 'i', GIT_CONFIG_COUNT: '1',
    GIT_CONFIG_KEY_0: 'safe.directory', GIT_CONFIG_VALUE_0: '*', GIT_CONFIG_PARAMETERS: "'safe.directory'='*'" });
  assert.deepEqual(env, { PATH: '/bin', GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'safe.directory', GIT_CONFIG_VALUE_0: '*',
    GIT_CONFIG_PARAMETERS: "'safe.directory'='*'" });
});

test('configuration passed through the environment (such as safe.directory) reaches Git', (t) => {
  const repo = checkout(t);
  write(path.join(repo, 'third_party/cef/libcef.dll'), 'cef');
  const saved = { ...process.env };
  t.after(() => { for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k]; Object.assign(process.env, saved); });
  // An invalid value given the same way makes Git fail: proof that the environment's configuration is applied.
  Object.assign(process.env, { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'core.bare', GIT_CONFIG_VALUE_0: 'not-a-boolean' });
  const out = quiet();
  assert.equal(migrateLegacyNativeDeps(repo, out).failed, true);
  process.env.GIT_CONFIG_VALUE_0 = 'false';
  assert.deepEqual(migrateLegacyNativeDeps(repo, quiet()).moved, ['cef']);
});
