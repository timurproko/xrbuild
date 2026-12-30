import fs from 'node:fs/promises';
import path from 'node:path';
import { fastForward, runUpdate, WORKSPACE_MARKER, type GitRunner } from '../src/update.ts';
import type { Reach } from '../src/update-adopt.ts';
import { fixture, git } from './helpers/update-fixture.ts';

// The scenario shared by the update-adopt-merged-pr*.test.ts files. Their tests are split by theme into several files because
// one file holding them all came close to the test runner's per-file deadline in hosted CI; keep each file well under it.

export type Fixture = Awaited<ReturnType<typeof fixture>>;
export const topic = 'crew/live-branch';
export const file = 'projects/app/edited.txt';
export const base = 'a\nb\nc\nd\ne\n';
export const backupOf = (before: string, branch = 'main') => `refs/xrb-update/backup/${branch}-${before.slice(0, 12)}`;

export const write = (f: Fixture, name: string, text: string) => fs.mkdir(path.dirname(path.join(f.workspace.checkout, name)), { recursive: true })
  .then(() => fs.writeFile(path.join(f.workspace.checkout, name), text));
export const read = (f: Fixture, name: string) => fs.readFile(path.join(f.workspace.checkout, name), 'utf8');
export const commit = async (f: Fixture, name: string, text: string, message: string) => {
  await write(f, name, text); git(f.workspace.checkout, 'add', '.'); git(f.workspace.checkout, 'commit', '-qm', message);
  return git(f.workspace.checkout, 'rev-parse', 'HEAD');
};
export const update = (f: Fixture) => runUpdate(f.workspace.checkout, f.ctx, { core: f.core.checkout, git: f.runner, rebuild: async () => [] });
export const forward = (f: Fixture, reach?: Reach, runner: GitRunner = f.runner, role: 'core' | 'workspace' = 'workspace') => fastForward(f.workspace.checkout, f.ctx,
  { role, lfs: role === 'core' ? 'optional' : 'required', marker: role === 'core' ? 'xrb-core-update' : WORKSPACE_MARKER, git: runner, reach });
export const refs = (f: Fixture) => git(f.workspace.checkout, 'for-each-ref', 'refs/xrb-update');

export const seed = async (f: Fixture, branch?: string) => {
  const dir = f.workspace.publisher;
  await fs.mkdir(path.join(dir, 'projects/app'), { recursive: true });
  await fs.writeFile(path.join(dir, file), base);
  git(dir, 'add', '.'); git(dir, 'commit', '-qm', 'app'); git(dir, 'push', '-q', 'origin', 'HEAD:main');
  git(f.workspace.checkout, 'pull', '-q', '--ff-only');
  if (branch) git(f.workspace.checkout, 'switch', '-q', '--track', '-c', branch, 'origin/main');
};
/** The pull request: its head holds `ahead` (what the person committed) plus optional later commits; main gets one squash of it. */
export const squash = async (f: Fixture, options: { later?: boolean; lateFile?: string; subject?: string; pull?: number; altered?: boolean } = {}) => {
  const dir = f.workspace.checkout, pull = options.pull ?? 41, current = git(dir, 'rev-parse', '--abbrev-ref', 'HEAD');
  if (options.later) {
    git(dir, 'switch', '-qc', 'pr-later');
    const late = options.lateFile ?? file;
    await commit(f, late, (await read(f, late)).replace('e\n', 'E-later\n'), 'later commit on the pull request');
  }
  git(dir, 'push', '-q', 'origin', `HEAD:refs/pull/${pull}/head`);
  if (options.later) { git(dir, 'switch', '-q', current); git(dir, 'branch', '-qD', 'pr-later'); }
  const pub = f.workspace.publisher;
  git(pub, 'pull', '-q', '--ff-only', 'origin', 'main'); git(pub, 'fetch', '-q', 'origin', `refs/pull/${pull}/head`);
  git(pub, 'merge', '--squash', 'FETCH_HEAD');
  if (options.altered) await fs.writeFile(path.join(pub, file), 'a\nOTHER\nc\nd\ne\n');
  git(pub, 'add', '.'); git(pub, 'commit', '-qm', options.subject ?? `feat: tweak the app (#${pull})`); git(pub, 'push', '-q', 'origin', 'HEAD:main');
  return git(pub, 'rev-parse', 'HEAD');
};
export const logs = (f: Fixture) => f.lines.join('\n');
export const source = 'shared.txt';
export const seedSource = async (f: Fixture) => { await seed(f); await f.workspace.publish(source, base); git(f.workspace.checkout, 'pull', '-q', '--ff-only'); };
