import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { test } from 'node:test';
import { onTeardown } from '@xr-build/test-runner/temp';
import { freePort } from '../src/host-runner.ts';
import { HttpError } from '../src/http.ts';
import { JobCancelled } from '../src/jobs.ts';
import type { UpdateFeaturePorts } from '../src/features/update/contracts.ts';
import { reviewedCommits, UpdateFeature } from '../src/features/update/service.ts';
import { describeCommit, readIncoming } from '../src/update-incoming.ts';
import { createServer } from '../src/server.ts';
import { runUpdate, type GitRunner } from '../src/update.ts';
import { fixture, git, snapshot } from './helpers/update-fixture.ts';

// Source of every test here: the XR2-1012 plan the captain approved. Update lists what it would bring (pull request number,
// name and details, Core then Workspace) and applies exactly the reviewed commits.

const read = async (f: Awaited<ReturnType<typeof fixture>>, numbers = new Map<string, number | null>()) =>
  readIncoming(f.core.checkout, f.workspace.checkout, { git: f.runner, numbers });

test('the list names a squash commit by the number at the end of its subject, with its body as the details', async t => {
  const f = await fixture(t);
  const tip = await f.core.publish('shared.txt', 'two\n', 'fix(cart): keep the total when a line is removed (#41)\n\nThe total no longer drops.\n\nThe line order is kept.');
  const result = await read(f);
  const [core, workspace] = result.repositories;
  assert.deepEqual(result.repositories.map(repo => [repo.role, repo.roles, repo.state]), [['core', ['core'], 'ok'], ['workspace', ['workspace'], 'ok']]);
  assert.equal(core!.tip, tip);
  assert.deepEqual(core!.changes.map(({ sha, name, body, pull }) => ({ sha, name, body, pull })),
    [{ sha: tip, name: 'fix(cart): keep the total when a line is removed', body: 'The total no longer drops.\n\nThe line order is kept.', pull: 41 }]);
  assert.deepEqual(workspace!.changes, [], 'a checkout origin has nothing new for lists nothing');
  assert.equal(workspace!.tip, f.workspace.head());
});

test('the list lists newest first and names each commit even when they share a file', async t => {
  const f = await fixture(t);
  const older = await f.workspace.publish('shared.txt', 'two\n', 'feat: older change (#7)');
  const newer = await f.workspace.publish('other.txt', 'two\n', 'feat: newer change (#8)');
  const [, workspace] = (await read(f)).repositories;
  assert.deepEqual(workspace!.changes.map(change => [change.sha, change.pull]), [[newer, 8], [older, 7]]);
});

test('a merge commit of a pull request gives its number, and its title comes from the body', () => {
  assert.deepEqual(describeCommit('Merge pull request #7 from someone/branch', 'feat: the title\n\nThe description.'),
    { name: 'feat: the title', body: 'The description.', pull: 7 });
  assert.deepEqual(describeCommit('chore: no number', ''), { name: 'chore: no number', body: '', pull: null });
});

test('a squash commit without a number is named by the pull request head that makes its tree', async t => {
  const f = await fixture(t);
  const { publisher } = f.core;
  git(publisher, 'checkout', '-q', '-b', 'feature');
  await fs.writeFile(path.join(publisher, 'shared.txt'), 'from the pull request\n');
  git(publisher, 'commit', '-qam', 'work on the pull request');
  git(publisher, 'push', '-q', 'origin', 'feature:refs/pull/9/head');
  git(publisher, 'checkout', '-q', 'main');
  await f.core.publish('other.txt', 'two\n', 'chore: an unrelated change');
  git(publisher, 'merge', '--squash', 'feature');
  git(publisher, 'commit', '-qm', 'fix: squash without a number');
  git(publisher, 'push', '-q', 'origin', 'HEAD:main');
  const squash = git(publisher, 'rev-parse', 'HEAD');
  const [core] = (await read(f)).repositories;
  assert.deepEqual(core!.changes.map(change => [change.sha, change.name, change.pull]), [[squash, 'fix: squash without a number', 9], [git(publisher, 'rev-parse', 'HEAD^'), 'chore: an unrelated change', null]],
    'only the commit whose tree the head reproduces is named');
});

test('a commit no pull request names has none, and the proof runs once per commit', async t => {
  const f = await fixture(t);
  const lone = await f.workspace.publish('shared.txt', 'two\n', 'chore: direct push');
  const numbers = new Map<string, number | null>();
  const first = await read(f, numbers);
  assert.equal(first.repositories[1]!.changes[0]!.pull, null);
  assert.equal(numbers.get(`${f.workspace.checkout}\0${lone}`), null, 'the answer is kept so the next read does not prove it again');
  const calls = f.calls.length;
  await read(f, numbers);
  assert.equal(f.calls.slice(calls).some(call => call.args[0] === 'ls-remote' && call.args.includes('refs/pull/*/head')), false);
});

test('nothing new lists nothing for either checkout', async t => {
  const f = await fixture(t);
  const result = await read(f);
  assert.deepEqual(result.repositories.map(repo => [repo.state, repo.changes.length, repo.tip]), [['ok', 0, f.core.head()], ['ok', 0, f.workspace.head()]]);
});

test('reading changes no branch, index or file in either checkout', async t => {
  const f = await fixture(t);
  await f.core.publish('shared.txt', 'two\n', 'feat: something (#3)');
  await f.workspace.publish('shared.txt', 'two\n', 'feat: something else');
  const before = [await snapshot(f.core.checkout), await snapshot(f.workspace.checkout)];
  await read(f);
  assert.deepEqual([await snapshot(f.core.checkout), await snapshot(f.workspace.checkout)], before);
});

test('an unreachable origin fails that checkout alone', async t => {
  const f = await fixture(t);
  await f.core.publish('shared.txt', 'two\n', 'feat: core change (#5)');
  git(f.workspace.checkout, 'remote', 'set-url', 'origin', path.join(f.root, 'missing.git'));
  const [core, workspace] = (await read(f)).repositories;
  assert.deepEqual([core!.state, core!.changes.length], ['ok', 1]);
  assert.deepEqual([workspace!.state, workspace!.error, workspace!.tip], ['failed', 'Origin did not answer.', null]);
});

// Source: a bug the Update review's browser test met on a slower runner. Closing the review while it checked and opening it
// again joined the read the close had stopped, so the reopened review said it could not check, with "cancelled".
test('closing the review while it checks and opening it again reads afresh instead of answering cancelled', async t => {
  const f = await fixture(t);
  await f.core.publish('shared.txt', 'two\n', 'feat: core change (#5)');
  let release!: () => void, first = true;
  const gate = new Promise<void>(resolve => release = resolve);
  // The first Git call is still running when the review closes, the way a slow fetch is; it ends as a stopped process does.
  const git: GitRunner = async (args, cwd, opts) => {
    if (first) { first = false; await gate; if (opts?.signal?.aborted) throw new Error('cancelled'); }
    return f.runner(args, cwd, opts);
  };
  const feature = new UpdateFeature({ repo: f.core.checkout, workspace: f.workspace.checkout, deps: () => ({ git }),
    jobs: { active: () => [] }, restartPending: () => false } as unknown as UpdateFeaturePorts);
  let close!: () => void;
  const closed = feature.readIncoming(stop => close = stop);
  close();
  const reopened = feature.readIncoming(() => {});
  release();
  await assert.rejects(closed, /cancelled/);
  const [core] = (await reopened).repositories;
  assert.deepEqual([core!.state, core!.changes.map(change => change.pull)], ['ok', [5]]);
});

// Source: the owner's ask that a list read whose request the browser dropped leave the panel log clean, while a real
// failure is still logged. A read that ends in an error while its dialog still waits, a cancellation the dialog did not ask
// for included, stays a logged server error.
test('a list read that fails while its dialog still waits answers 500 and is logged', async t => {
  const f = await fixture(t);
  const server = createServer({ repo: f.core.checkout, workspace: f.workspace.checkout, port: await freePort() });
  onTeardown(t, () => server.close());
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  // The panel writes its log through console.log: the test keeps each line and still prints it.
  const logged: string[] = [], print = console.log;
  t.mock.method(console, 'log', (...line: unknown[]) => { logged.push(line.join(' ')); print(...line); });
  for (const failure of [new Error('Could not read the checkout'), new JobCancelled()]) {
    server.panel.updateFeature.readIncoming = async () => { throw failure; };
    // A route that swallowed the failure would never answer; the time limit makes that a failure of its own.
    const response = await fetch(new URL('/api/update/incoming', server.url), { method: 'POST', headers: { origin: new URL(server.url).origin }, signal: AbortSignal.timeout(10_000) });
    assert.deepEqual([response.status, (await response.json()).error], [500, failure.message]);
    assert.equal(logged.filter(line => line.includes(`[http] POST /api/update/incoming: Error: ${failure.message}`)).length, 1, `${failure.message}: logged once`);
  }
});

// Source: the owner's ask that Update show only once the list it opens is read, so a click opens that list at once, and
// the earlier ask that Update return after its job while the commits are still new.
test('an Update that fails before it moves either checkout keeps the list read before it ready, and its offer up', async t => {
  const f = await fixture(t);
  const tip = await f.core.publish('shared.txt', 'two\n', 'feat(core): list the incoming changes (#41)');
  const before = { core: f.core.head(), workspace: f.workspace.head() };
  let offline = false;
  const runner: GitRunner = async (args, cwd, opts) => offline && args[0] === 'fetch'
    ? { code: 128, output: 'fatal: unable to access origin: Could not resolve host' } : f.runner(args, cwd, opts);
  const server = createServer({ askOrigin: true, repo: f.core.checkout, workspace: f.workspace.checkout, port: await freePort() });
  onTeardown(t, () => server.close());
  server.panel.updateDeps = { git: runner, outputsReady: async () => true };
  await server.panel.remoteUpdates.check();
  assert.deepEqual([server.panel.remoteUpdates.status.core?.tip, server.panel.updateFeature.incoming()?.ready], [tip, true], 'the offer waited for its list');
  offline = true;
  const job = server.panel.updateFeature.startUpdateJob();
  await server.panel.jobs.wait(job);
  assert.equal(job.state, 'failed', 'origin cannot be fetched');
  assert.deepEqual({ core: f.core.head(), workspace: f.workspace.head() }, before, 'the Update moved neither checkout');
  assert.deepEqual([server.panel.remoteUpdates.status.available, server.panel.updateFeature.incoming()?.ready], [true, true],
    'Update stays offered and still opens the list read before it');
});

// Source: a defect this change brought and fixed. The background list read and a held review's replan both fetch the
// workspace's tracking ref, and Git refuses the second fetch while the first runs: the conflict review then showed "Could not
// safely replan Update".
test('the conflict review\'s replan stops the background list read and waits for its Git before fetching', async t => {
  const f = await fixture(t);
  await f.workspace.publish('shared.txt', 'two\n', 'chore(gitignore): drop rules for recordings kept outside the repo (#139)');
  // The list read gives each Git command its stop signal; the replan's commands carry none.
  let listing = 0;
  const overlapped: string[] = [];
  const runner: GitRunner = async (args, cwd, opts) => {
    if (!opts?.signal) {
      if (listing) overlapped.push(args.join(' '));
      return f.runner(args, cwd, opts);
    }
    listing++;
    try {
      // Origin is slow: the list read's fetch of origin's default branch ends only when its read is stopped.
      if (args[0] === 'fetch') await new Promise(resolve => opts.signal!.addEventListener('abort', resolve, { once: true }));
      return await f.runner(args, cwd, opts);
    } finally { listing--; }
  };
  const server = createServer({ askOrigin: true, repo: f.core.checkout, workspace: f.workspace.checkout, port: await freePort() });
  onTeardown(t, () => server.close());
  server.panel.updateDeps = { git: runner, outputsReady: async () => true };
  // Listening starts the check XR Build runs at start, which reads the list before it offers the change.
  await new Promise<void>(resolve => server.server.listen(server.port, '127.0.0.1', resolve));
  for (const end = Date.now() + 20_000; !listing; await sleep(50)) if (Date.now() > end) assert.fail('the list read fetches');
  const response = await fetch(new URL('/api/update/conflict/replan', server.url), { method: 'POST', headers: { origin: new URL(server.url).origin }, signal: AbortSignal.timeout(20_000) });
  assert.equal(response.status, 200, 'the replan reads');
  assert.deepEqual(overlapped, [], 'none of its Git ran while the list read fetched');
});

test('Update lands exactly the reviewed commit and leaves a later one for the next Update', async t => {
  const f = await fixture(t);
  const deps = { core: f.core.checkout, git: f.runner, coreHostCurrent: async () => true, rebuild: async () => [] as string[] };
  const reviewed = await f.core.publish('shared.txt', 'two\n', 'feat: reviewed (#1)');
  const later = await f.core.publish('other.txt', 'two\n', 'feat: merged after the review (#2)');
  const result = await runUpdate(f.workspace.checkout, f.ctx, { ...deps, reviewed: { core: reviewed } });
  assert.equal(f.core.head(), reviewed, 'the checkout stops at the reviewed commit');
  assert.equal(result.repositories[0]!.to, reviewed);
  assert.match(f.lines.join('\n'), /Core: origin\/main is 1 commit past the list you reviewed; Update applies .{7} and leaves that commit for the next Update\./);
  const next = (await read(f)).repositories[0]!;
  assert.deepEqual(next.changes.map(change => [change.sha, change.pull]), [[later, 2]], 'the next review lists what was left');
});

test('Update refuses a reviewed commit that origin no longer has in its history', async t => {
  const f = await fixture(t);
  const deps = { core: f.core.checkout, git: f.runner, coreHostCurrent: async () => true, rebuild: async () => [] as string[] };
  const before = f.core.head();
  await f.core.publish('shared.txt', 'two\n', 'feat: something (#1)');
  const stranger = git(f.core.publisher, 'commit-tree', 'HEAD^{tree}', '-m', 'not in main');
  await assert.rejects(runUpdate(f.workspace.checkout, f.ctx, { ...deps, reviewed: { core: stranger } }), (error: Error & { result?: { repositories: Array<{ error: string | null }> } }) =>
    /The remote branch history changed; reconcile the branch manually before retrying Update\./.test(error.result?.repositories[0]?.error ?? ''));
  assert.equal(f.core.head(), before, 'nothing moved');
});

test('a reviewed commit must be a Git object name per checkout', () => {
  const sha = 'a'.repeat(40);
  assert.deepEqual(reviewedCommits({ core: sha, workspace: 'b'.repeat(64) }), { core: sha, workspace: 'b'.repeat(64) });
  assert.equal(reviewedCommits(undefined), undefined);
  assert.throws(() => reviewedCommits({ core: '--upload-pack=evil' }), (error: unknown) => error instanceof HttpError && error.status === 400);
});

// Source: the ask to restart once the connected pages confirm they hold their reads, with the 900 ms wait kept as the limit.
test('the Update restart goes when every connected page holds its reads, and at the limit for a page that never answers', async () => {
  const run = async (pages: string[], acknowledge: string[], busy: string[] = []) => {
    let began = 0;
    const feature = new UpdateFeature({ repo: '', workspace: '', restartPending: () => false, restartPreparing: () => false, instanceId: () => 'i',
      activationState: () => ({}), emit: () => {}, maintenanceActivity: () => busy, connectedPages: () => pages, beginRestart: () => { began = Date.now(); } } as unknown as UpdateFeaturePorts);
    const start = Date.now();
    feature.queueUpdateActivation(7, { repositories: [] } as never);
    for (const page of acknowledge) feature.acknowledgeHold(page, 7);
    feature.acknowledgeHold('stranger', 7);
    feature.acknowledgeHold(acknowledge[0] ?? 'a', 8);
    await sleep(60);
    const early = began > 0;
    await sleep(1300);
    feature.disposeActivation();
    return { early, at: began - start, began: began > 0 };
  };
  assert.equal((await run(['a', 'b'], ['a', 'b'])).early, true, 'all pages confirmed');
  assert.equal((await run(['a', 'b'], ['a'])).early, false, 'one page is still unconfirmed');
  const silent = await run(['a'], []);
  assert.ok(!silent.early && silent.at >= 900 && silent.at < 1400, 'a silent page waits out the limit');
  assert.equal((await run(['a'], ['a'], ['job'])).began, false, 'maintenance work refuses the restart');
});
