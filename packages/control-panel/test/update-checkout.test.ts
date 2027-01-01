import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { checkoutFetchedCommit, resumeProtectedCheckout, CHECKOUT_JOURNAL, CheckoutRefusal } from '../src/update-checkout.ts';
import { fixture, git, snapshot, ENV } from './helpers/update-fixture.ts';
import { runGit, type GitRunner } from '../src/update.ts';

async function setup(t: Parameters<typeof fixture>[0]) {
  const f = await fixture(t), repo = f.workspace;
  const put = async (root: string, file: string, text: string) => {
    await fs.mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await fs.writeFile(path.join(root, file), text);
  };
  for (const file of ['xrb-plugins.json', 'xrb-panel.json', 'pnpm-lock.yaml', 'projects/kept/app.txt', 'config/local.json']) await put(repo.publisher, file, 'base\n');
  await repo.publish('other.txt', 'base\n');
  git(repo.checkout, 'fetch', '-q', 'origin'); git(repo.checkout, 'merge', '-q', '--ff-only', 'origin/main');
  const before = repo.head();
  const update = async (runner: GitRunner = f.runner, workspace = true) => {
    git(repo.checkout, 'fetch', '-q', 'origin');
    const target = git(repo.checkout, 'rev-parse', 'origin/main');
    return checkoutFetchedCommit(repo.checkout, { git: runner, workspace, before, target, branch: 'main', line: f.ctx.line,
      ensureUnchanged: async () => { assert.equal(repo.head(), before); } });
  };
  return { ...f, repo, put, before, update };
}

test('already current checkout does nothing without consulting or creating a journal', async () => {
  assert.deepEqual(await checkoutFetchedCommit('unused', { before: 'a'.repeat(40), target: 'a'.repeat(40), branch: 'main', workspace: true,
    git: async () => { assert.fail('no Git command needed'); }, line() {}, ensureUnchanged: async () => { assert.fail('no mutation guard needed'); } }), []);
});

test('source already staged exactly as incoming uses ordinary safe fast-forward', async t => {
  const f = await setup(t);
  await f.put(f.repo.checkout, 'shared.txt', 'already adopted source\n'); git(f.repo.checkout, 'add', 'shared.txt');
  const target = await f.repo.publish('shared.txt', 'already adopted source\n');
  await f.update(); assert.equal(f.repo.head(), target);
  assert.equal(await fs.readFile(path.join(f.repo.checkout, 'shared.txt'), 'utf8'), 'already adopted source\n');
  assert.ok(f.lines.some(line => line.includes('ordinary Git fast-forward')));
  assert.ok(!(await fs.readdir(path.join(f.repo.checkout, '.git'))).some(name => name.startsWith(CHECKOUT_JOURNAL)));
});

for (const staged of [false, true]) test(`plain Git accepts unrelated ${staged ? 'staged' : 'unstaged'} source edits`, async t => {
  const f = await setup(t);
  await f.put(f.repo.checkout, 'shared.txt', 'my edit\n');
  if (staged) git(f.repo.checkout, 'add', 'shared.txt');
  await f.put(f.repo.checkout, 'new.txt', 'untracked\n');
  const target = await f.repo.publish('other.txt', 'remote\n');
  assert.deepEqual(await f.update(), []); assert.equal(f.repo.head(), target);
  assert.equal(await fs.readFile(path.join(f.repo.checkout, 'shared.txt'), 'utf8'), 'my edit\n');
  assert.equal(git(f.repo.checkout, 'diff', '--cached', '--name-only'), staged ? 'shared.txt' : '');
  assert.ok(f.lines.some(line => line.includes('ordinary Git fast-forward')));
});

for (const kind of ['modified', 'staged', 'untracked', 'ignored']) test(`refuses real ${kind} source collisions without altering the index/worktree`, async t => {
  const f = await setup(t), file = ['untracked', 'ignored'].includes(kind) ? 'incoming.txt' : 'shared.txt';
  await f.put(f.repo.checkout, file, 'local\n');
  if (kind === 'staged') git(f.repo.checkout, 'add', file);
  if (kind === 'ignored') await f.put(f.repo.checkout, '.git/info/exclude', 'incoming.txt\n');
  await f.repo.publish(file, 'remote\n');
  const before = await snapshot(f.repo.checkout);
  await assert.rejects(f.update(), error => error instanceof CheckoutRefusal && error.message.includes(file));
  assert.deepEqual(await snapshot(f.repo.checkout), before);
  assert.equal(await fs.readFile(path.join(f.repo.checkout, file), 'utf8'), 'local\n');
});

test('collision check lists only incoming paths, never the whole untracked or ignored worktree', async t => {
  const f = await setup(t);
  await f.put(f.repo.checkout, '.git/info/exclude', 'build/\n');
  for (const file of ['build/generation/a.bin', 'build/generation/b.bin', 'notes/local.txt']) await f.put(f.repo.checkout, file, 'local\n');
  await f.put(f.repo.publisher, 'plugins/new/source.txt', 'incoming\n');
  const target = await f.repo.publish('incoming.txt', 'remote\n');
  const listed: string[] = [];
  const runner: GitRunner = async (args, cwd, opts) => {
    const result = await f.runner(args, cwd, opts);
    if (args[0] === 'ls-files' && args.includes('--others')) {
      assert.ok(args.includes('--') && args.indexOf('--') < args.length - 1, 'untracked listing is limited to incoming paths');
      listed.push(...result.output.split('\0').filter(Boolean));
    }
    return result;
  };
  await f.update(runner); assert.equal(f.repo.head(), target);
  assert.deepEqual(listed, []);
  assert.equal(await fs.readFile(path.join(f.repo.checkout, 'build/generation/a.bin'), 'utf8'), 'local\n');
});

for (const kind of ['file where incoming needs a folder', 'folder where incoming needs a file', 'differently cased file']) test(`refuses an untracked ${kind}`, async t => {
  if (kind.startsWith('differently') && process.platform !== 'win32') { t.skip('case-insensitive worktrees only'); return; }
  const f = await setup(t);
  const local = kind.startsWith('file') ? 'plugins' : kind.startsWith('folder') ? 'incoming.txt/local.txt' : 'INCOMING.TXT';
  await f.put(f.repo.checkout, local, 'local\n');
  if (kind.startsWith('file')) await f.put(f.repo.publisher, 'plugins/new/source.txt', 'incoming\n');
  await f.repo.publish(kind.startsWith('file') ? 'other.txt' : 'incoming.txt', 'remote\n');
  const before = await snapshot(f.repo.checkout);
  await assert.rejects(f.update(), error => error instanceof CheckoutRefusal && error.files.some(file => file.toLowerCase() === local.toLowerCase()));
  assert.deepEqual(await snapshot(f.repo.checkout), before);
  assert.equal(await fs.readFile(path.join(f.repo.checkout, local), 'utf8'), 'local\n');
});

test('many incoming paths are checked in bounded command lines', async t => {
  const f = await setup(t);
  for (let i = 0; i < 400; i++) await f.put(f.repo.publisher, `plugins/generated-${'x'.repeat(80)}/${String(i).padStart(4, '0')}/source.txt`, 'incoming\n');
  await f.put(f.repo.checkout, `plugins/generated-${'x'.repeat(80)}/0399/source.txt`, 'local\n');
  await f.repo.publish('other.txt', 'remote\n');
  const lengths: number[] = [];
  const runner: GitRunner = (args, cwd, opts) => { if (args.includes('--others')) lengths.push(args.join(' ').length); return f.runner(args, cwd, opts); };
  await assert.rejects(f.update(runner), error => error instanceof CheckoutRefusal && error.files.length === 1 && error.files[0]!.endsWith('/0399/source.txt'));
  assert.ok(lengths.length > 1 && lengths.every(length => length < 20000), `command lines: ${lengths.join(', ')}`);
});

test('unstreamed raw Git output is returned whole, and a failure still reports its message', async t => {
  const f = await setup(t);
  const raw = await runGit(['ls-files', '-z'], f.repo.checkout, { raw: true });
  assert.equal(raw.code, 0); assert.ok(raw.output.split('\0').includes('shared.txt'));
  const failed = await runGit(['rev-parse', '--verify', 'refs/heads/absent'], f.repo.checkout, { raw: true });
  assert.notEqual(failed.code, 0); assert.match(failed.output, /fatal/);
  const seen: string[] = [];
  await runGit(['ls-files'], f.repo.checkout, { raw: true, onLine: line => seen.push(line) });
  assert.ok(seen.includes('shared.txt'), 'a caller that streams raw output still receives its lines');
});

test('already adopted incoming defaults use plain fast-forward without a checkout journal', async t => {
  const f = await setup(t);
  await f.put(f.repo.checkout, 'xrb-plugins.json', 'already adopted\n'); git(f.repo.checkout, 'add', 'xrb-plugins.json');
  await f.put(f.repo.publisher, 'xrb-plugins.json', 'already adopted\n');
  const target = await f.repo.publish('shared.txt', 'incoming source\n');
  await f.update(); assert.equal(f.repo.head(), target);
  assert.ok(f.lines.some(line => line.includes('ordinary Git fast-forward')));
  assert.equal(await fs.stat(path.join(f.repo.checkout, '.git', CHECKOUT_JOURNAL)).then(() => true, () => false), false);
});

test('protected defaults do not turn already-adopted staged source into a false conflict', async t => {
  const f = await setup(t);
  await f.put(f.repo.checkout, 'shared.txt', 'incoming source\n'); git(f.repo.checkout, 'add', 'shared.txt');
  await f.put(f.repo.checkout, 'shared.txt', 'further local work after staging\n');
  await f.put(f.repo.checkout, 'xrb-plugins.json', 'personal settings\n');
  await f.put(f.repo.publisher, 'xrb-plugins.json', 'incoming defaults\n');
  const target = await f.repo.publish('shared.txt', 'incoming source\n');
  await f.update(); assert.equal(f.repo.head(), target);
  assert.equal(await fs.readFile(path.join(f.repo.checkout, 'shared.txt'), 'utf8'), 'further local work after staging\n');
  assert.equal(await fs.readFile(path.join(f.repo.checkout, 'xrb-plugins.json'), 'utf8'), 'personal settings\n');
});

test('matching incoming settings do not discard a different staged personal value', async t => {
  const f = await setup(t);
  await f.put(f.repo.checkout, 'xrb-plugins.json', 'staged personal settings\n'); git(f.repo.checkout, 'add', 'xrb-plugins.json');
  await f.put(f.repo.checkout, 'xrb-plugins.json', 'incoming defaults\n');
  await f.put(f.repo.publisher, 'xrb-plugins.json', 'incoming defaults\n');
  const target = await f.repo.publish('shared.txt', 'incoming source\n');
  await f.update(); assert.equal(f.repo.head(), target);
  assert.equal(git(f.repo.checkout, 'show', ':xrb-plugins.json'), 'staged personal settings');
  assert.equal(await fs.readFile(path.join(f.repo.checkout, 'xrb-plugins.json'), 'utf8'), 'incoming defaults\n');
});

test('native fast-forward cannot satisfy local-wins; projected transaction preserves exact ordinary-use state', async t => {
  const f = await setup(t);
  for (const file of ['xrb-plugins.json', 'xrb-panel.json', 'pnpm-lock.yaml', 'projects/kept/app.txt', 'config/local.json']) {
    await f.put(f.repo.checkout, file, `personal ${file}\n`);
    await f.put(f.repo.publisher, file, `remote ${file}\n`);
  }
  await f.put(f.repo.checkout, 'projects/.gitkeep', '');
  await f.put(f.repo.checkout, 'projects/Unsorted/new/app.txt', 'my new project\n');
  await f.put(f.repo.publisher, 'projects/Unsorted/new/app.txt', 'incoming collision\n');
  const target = await f.repo.publish('shared.txt', 'remote source\n');
  git(f.repo.checkout, 'fetch', '-q', 'origin');
  assert.throws(() => git(f.repo.checkout, '-c', 'merge.autostash=false', 'merge', '--ff-only', target), /Command failed/);
  const retained = await f.update();
  assert.ok(retained.includes('xrb-plugins.json')); assert.ok(retained.includes('pnpm-lock.yaml'));
  assert.equal(f.repo.head(), target);
  for (const file of ['xrb-plugins.json', 'xrb-panel.json', 'pnpm-lock.yaml', 'projects/kept/app.txt', 'config/local.json'])
    assert.equal(await fs.readFile(path.join(f.repo.checkout, file), 'utf8'), `personal ${file}\n`);
  assert.equal(await fs.readFile(path.join(f.repo.checkout, 'projects/Unsorted/new/app.txt'), 'utf8'), 'my new project\n');
  assert.equal(await fs.readFile(path.join(f.repo.checkout, 'shared.txt'), 'utf8'), 'remote source\n');
  assert.equal(git(f.repo.checkout, 'diff', '--cached', '--name-only'), '');
  assert.ok(!f.calls.some(call => call.args.includes('reset') || call.args.includes('stash') || call.args.includes('--force')));
});

test('preserves staged user-data entries and deliberate deletion while upstream adds and removes defaults', async t => {
  const f = await setup(t);
  await f.put(f.repo.checkout, 'xrb-plugins.json', 'staged\n'); git(f.repo.checkout, 'add', 'xrb-plugins.json');
  await f.put(f.repo.checkout, 'xrb-plugins.json', 'working\n');
  await fs.unlink(path.join(f.repo.checkout, 'xrb-panel.json'));
  await fs.unlink(path.join(f.repo.publisher, 'xrb-plugins.json'));
  await f.put(f.repo.publisher, 'xrb-panel.json', 'remote\n');
  await f.put(f.repo.publisher, 'projects/new-from-upstream/file.txt', 'default\n');
  await f.repo.publish('shared.txt', 'remote\n');
  await f.update();
  assert.equal(git(f.repo.checkout, 'show', ':xrb-plugins.json'), 'staged');
  assert.equal(await fs.readFile(path.join(f.repo.checkout, 'xrb-plugins.json'), 'utf8'), 'working\n');
  assert.equal(await fs.stat(path.join(f.repo.checkout, 'xrb-panel.json')).then(() => true, () => false), false);
  assert.equal(await fs.stat(path.join(f.repo.checkout, 'projects/new-from-upstream')).then(() => true, () => false), false);
});

test('protected-data projection still rejects tracked source conflicts before writing anything', async t => {
  const f = await setup(t);
  await f.put(f.repo.checkout, 'shared.txt', 'personal source\n');
  await f.put(f.repo.publisher, 'xrb-plugins.json', 'remote defaults\n');
  await f.repo.publish('shared.txt', 'remote source\n');
  const before = await snapshot(f.repo.checkout);
  await assert.rejects(f.update(), /shared.txt/);
  assert.deepEqual(await snapshot(f.repo.checkout), before);
});

test('retry resumes an interruption after source checkout without overwriting user data or local source edits', async t => {
  const f = await setup(t);
  await f.put(f.repo.publisher, 'xrb-plugins.json', 'remote defaults\n');
  const target = await f.repo.publish('shared.txt', 'remote source\n');
  await f.put(f.repo.checkout, 'xrb-plugins.json', 'my settings\n');
  let interrupted = false;
  const runner: GitRunner = async (args, cwd, opts) => {
    if (args[0] === 'update-ref' && !interrupted) { interrupted = true; return { code: 1, output: 'simulated ref interruption' }; }
    return f.runner(args, cwd, opts);
  };
  await assert.rejects(f.update(runner), /journal retained/);
  assert.equal(f.repo.head(), f.before);
  await f.put(f.repo.checkout, 'other.txt', 'new local edit after interruption\n');
  await resumeProtectedCheckout(f.repo.checkout, f.runner, f.ctx.line);
  assert.equal(f.repo.head(), target);
  assert.equal(await fs.readFile(path.join(f.repo.checkout, 'xrb-plugins.json'), 'utf8'), 'my settings\n');
  assert.equal(await fs.readFile(path.join(f.repo.checkout, 'other.txt'), 'utf8'), 'new local edit after interruption\n');
  assert.equal(await fs.stat(path.join(f.repo.checkout, '.git', CHECKOUT_JOURNAL)).then(() => true, () => false), false);
});

test('a competing index writer or branch change is preserved with its recovery journal', async t => {
  const f = await setup(t);
  await f.put(f.repo.publisher, 'xrb-plugins.json', 'remote defaults\n'); await f.repo.publish();
  let interrupted = false;
  const runner: GitRunner = async (args, cwd, opts) => {
    if (args[0] === 'update-ref' && !interrupted) { interrupted = true; return { code: 1, output: 'stop before ref' }; }
    return f.runner(args, cwd, opts);
  };
  await assert.rejects(f.update(runner), /journal retained/);
  await f.put(f.repo.checkout, 'new-local.txt', 'do not lose\n'); git(f.repo.checkout, 'add', 'new-local.txt');
  const index = await fs.readFile(path.join(f.repo.checkout, '.git/index'));
  await assert.rejects(resumeProtectedCheckout(f.repo.checkout, f.runner, f.ctx.line), /Index changed/);
  assert.deepEqual(await fs.readFile(path.join(f.repo.checkout, '.git/index')), index);
});

// Finishing a journaled checkout asks Git once where each unfinished operation keeps its file: a merge's is the first it
// names and a stopped git am's the last, so both pin how its answer is read.
for (const operation of ['merge', 'am']) test(`an unfinished ${operation} stops a journaled checkout before the branch moves and keeps its journal`, async t => {
  const f = await setup(t);
  await f.put(f.repo.publisher, 'xrb-plugins.json', 'remote defaults\n');
  await f.repo.publish('shared.txt', 'remote source\n');
  await f.put(f.repo.checkout, 'xrb-plugins.json', 'my settings\n');
  git(f.repo.checkout, 'fetch', '-q', 'origin');
  if (operation === 'merge') git(f.repo.checkout, 'merge', '-q', '--no-commit', '--no-ff', '-s', 'ours', 'origin/main');
  else {
    const patch = path.join(path.dirname(f.repo.checkout), 'absent.patch');
    await fs.writeFile(patch, ['From 0000000000000000000000000000000000000000 Mon Sep 17 00:00:00 2001', 'From: Test <test@example.invalid>',
      'Date: Thu, 1 Jan 2026 00:00:00 +0000', 'Subject: [PATCH] change a file this checkout does not have', '', '---',
      'diff --git a/absent.txt b/absent.txt', '--- a/absent.txt', '+++ b/absent.txt', '@@ -1 +1 @@', '-old', '+new', ''].join('\n'));
    assert.throws(() => git(f.repo.checkout, 'am', patch), /absent\.txt/);
  }
  await assert.rejects(f.update(), /Another Git operation is active/);
  assert.equal(f.repo.head(), f.before);
  assert.equal(await fs.stat(path.join(f.repo.checkout, '.git', CHECKOUT_JOURNAL, 'journal.json')).then(() => true, () => false), true);
});

for (const outsideEdit of [false, true]) test(`partial source checkout resumes only recorded content (outside edit=${outsideEdit})`, async t => {
  const f = await setup(t);
  await f.put(f.repo.publisher, 'xrb-plugins.json', 'incoming defaults\n');
  await f.put(f.repo.publisher, 'other.txt', 'remote second source\n');
  const target = await f.repo.publish('shared.txt', 'remote first source\n');
  let interrupted = false;
  const runner: GitRunner = async (args, cwd, opts) => {
    if (!interrupted && args[0] === 'read-tree' && args.includes('-u') && !args.includes('-n')) {
      interrupted = true;
      await f.put(f.repo.checkout, 'shared.txt', 'remote first source\n');
      return { code: 1, output: 'simulated process interruption before index publication' };
    }
    return f.runner(args, cwd, opts);
  };
  await assert.rejects(f.update(runner), /fast-forward/);
  if (outsideEdit) {
    await f.put(f.repo.checkout, 'shared.txt', 'new outside edit\n');
    await assert.rejects(resumeProtectedCheckout(f.repo.checkout, f.runner, f.ctx.line), /shared.txt/);
    assert.equal(await fs.readFile(path.join(f.repo.checkout, 'shared.txt'), 'utf8'), 'new outside edit\n');
    assert.equal(f.repo.head(), f.before);
  } else {
    await resumeProtectedCheckout(f.repo.checkout, f.runner, f.ctx.line);
    assert.equal(f.repo.head(), target);
    assert.equal(await fs.readFile(path.join(f.repo.checkout, 'other.txt'), 'utf8'), 'remote second source\n');
    assert.equal(await fs.readFile(path.join(f.repo.checkout, 'xrb-plugins.json'), 'utf8'), 'base\n');
  }
});

test('an outside branch ref update is never forced away by checkout or recovery', async t => {
  const f = await setup(t);
  await f.put(f.repo.publisher, 'xrb-plugins.json', 'incoming defaults\n'); await f.repo.publish();
  const external = git(f.repo.checkout, 'commit-tree', git(f.repo.checkout, 'rev-parse', 'HEAD^{tree}'), '-p', f.before, '-m', 'outside local commit');
  const runner: GitRunner = async (args, cwd, opts) => {
    if (args[0] === 'update-ref') {
      git(f.repo.checkout, 'update-ref', 'refs/heads/main', external, f.before);
      return { code: 1, output: 'simulated ref race' };
    }
    return f.runner(args, cwd, opts);
  };
  await assert.rejects(f.update(runner), /Branch changed/);
  assert.equal(f.repo.head(), external);
  await assert.rejects(resumeProtectedCheckout(f.repo.checkout, f.runner, f.ctx.line), /Git changed/);
  assert.equal(f.repo.head(), external);
});

for (const afterRef of [false, true]) test(`dead process lock and journal resume after real exit (ref published=${afterRef})`, async t => {
  const f = await setup(t);
  await f.put(f.repo.publisher, 'xrb-plugins.json', 'incoming\n');
  const target = await f.repo.publish(); git(f.repo.checkout, 'fetch', '-q', 'origin');
  const script = `import {checkoutFetchedCommit} from ${JSON.stringify(new URL('../src/update-checkout.ts', import.meta.url).href)};
    import {runGit} from ${JSON.stringify(new URL('../src/update.ts', import.meta.url).href)};
    await checkoutFetchedCommit(${JSON.stringify(f.repo.checkout)}, {before:${JSON.stringify(f.before)},target:${JSON.stringify(target)},branch:'main',workspace:true,
      ensureUnchanged:async()=>{},line(){},git:async(args,cwd,opts)=>{if(args[0]==='update-ref'){if(${afterRef})await runGit(args,cwd,opts);process.exit(88);}return runGit(args,cwd,opts);}});`;
  await assert.rejects(promisify(execFile)(process.execPath, ['--input-type=module', '--eval', script], { env: ENV }), error => (error as { code: number }).code === 88);
  await fs.access(path.join(f.repo.checkout, '.git/index.lock'));
  await resumeProtectedCheckout(f.repo.checkout, f.runner, f.ctx.line);
  assert.equal(f.repo.head(), target);
  assert.equal(await fs.readFile(path.join(f.repo.checkout, 'xrb-plugins.json'), 'utf8'), 'base\n');
});

test('template ignores personal settings without hiding authored projects or curated locks', async t => {
  const f = await setup(t);
  await fs.writeFile(path.join(f.repo.checkout, '.gitignore'), await fs.readFile(new URL('../../../templates/workspace/.gitignore', import.meta.url)));
  for (const file of ['xrb-plugins.json', 'xrb-panel.json', 'xrb-plugins.json.lock', 'xrb-plugins.json.write.tmp', 'xrb-panel.json.write.tmp'])
    assert.equal(git(f.repo.checkout, 'check-ignore', '--no-index', file), file);
  for (const file of ['pnpm-lock.yaml', 'projects/Unsorted/new/xrb-project.json'])
    assert.throws(() => git(f.repo.checkout, 'check-ignore', '--no-index', file));
});

test('core dependency locks are ordinary source, not workspace user-data overrides', async t => {
  const f = await setup(t);
  await f.put(f.repo.checkout, 'pnpm-lock.yaml', 'local\n'); await f.repo.publish('pnpm-lock.yaml', 'remote\n');
  await assert.rejects(f.update(f.runner, false), /pnpm-lock.yaml/);
  assert.equal(f.repo.head(), f.before);
});
