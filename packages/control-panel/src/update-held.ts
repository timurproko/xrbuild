import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { throwIfJobCancelled, type JobContext } from './jobs.ts';
import { heldContents, saveHeldBackupFromMarker } from './update-backup.ts';
import { checkoutFetchedCommit, commands, key, operationPaths, CHECKOUT_JOURNAL } from './update-checkout.ts';
import { mergeFetched, mergeFetchedTakingRemote, planWorkingCopy } from './update-live.ts';
import { HELD_MARKER, WORKSPACE_MARKER, type GitRunner } from './update.ts';

export const heldReviewToken = (marker: string) => createHash('sha256').update(marker).digest('hex');

/** Apply only the exact held choice reviewed by the person; every changing input is checked again before checkout. */
export async function applyHeldUpdate(dir: string, ctx: JobContext, runner: GitRunner, token: string): Promise<{ backup: string; before: string; target: string; files: string[] }> {
  const git: GitRunner = async (args, cwd, options) => {
    throwIfJobCancelled(ctx);
    const result = await runner(args, cwd, { ...options, signal: ctx.signal });
    throwIfJobCancelled(ctx);
    return result;
  };
  const { checked, run } = commands(dir, git);
  const location = async (name: string) => path.resolve(dir, (await checked(['rev-parse', '--git-path', name])).trim());
  const marker = await location(HELD_MARKER);
  const raw = await fs.readFile(marker, 'utf8');
  if (!/^[0-9a-f]{64}$/.test(token) || heldReviewToken(raw) !== token) throw new Error('Held update changed; plan Update again');
  const snapshot = JSON.parse(raw) as { branch?: unknown; before?: unknown; target?: unknown; defaultBranch?: unknown; files?: unknown; contents?: unknown };
  if (typeof snapshot.branch !== 'string' || typeof snapshot.before !== 'string' || typeof snapshot.target !== 'string'
    || typeof snapshot.defaultBranch !== 'string' || !/^[0-9a-f]{40,64}$/.test(snapshot.before) || !/^[0-9a-f]{40,64}$/.test(snapshot.target)
    || !Array.isArray(snapshot.files) || !snapshot.files.length || !snapshot.files.every(file => typeof file === 'string')
    || !snapshot.contents || typeof snapshot.contents !== 'object' || Array.isArray(snapshot.contents)) throw new Error('Held update needs replanning');
  const { branch, before, target, defaultBranch } = snapshot, files = snapshot.files as string[], contents = snapshot.contents as Record<string, string>;
  const selected = new Set(files.map(key));
  if (selected.size !== files.length || (await run(['check-ref-format', `refs/heads/${defaultBranch}`])).code) throw new Error('Held update needs replanning');
  // Git keeps these where it keeps them for the whole Update, so they are located once, not before each step.
  const operations = await operationPaths(dir, checked, ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'rebase-merge', 'rebase-apply', 'sequencer', 'BISECT_START', CHECKOUT_JOURNAL]);
  const ensureUnchanged = async () => {
    if ((await checked(['symbolic-ref', '-q', 'HEAD'])).trim() !== `refs/heads/${branch}`
      || (await checked(['rev-parse', '--verify', 'HEAD^{commit}'])).trim() !== before
      || await fs.readFile(marker, 'utf8') !== raw) throw new Error('Workspace changed; plan Update again');
    const current = await heldContents(dir, files);
    if (Object.keys(contents).length !== files.length || files.some(file => current[file] !== contents[file])) throw new Error('Held files changed; plan Update again');
    for (const file of operations) {
      if (await fs.lstat(file).then(() => true, error => { if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return false; throw error; }))
        throw new Error('Another Git operation is in progress; finish it and plan Update again');
    }
  };
  await ensureUnchanged();
  ctx.line('step fetch');
  const advertised = await run(['ls-remote', '--symref', 'origin', 'HEAD']);
  if (advertised.code || !advertised.output.split(/\r?\n/).includes(`ref: refs/heads/${defaultBranch}\tHEAD`))
    throw new Error('Remote default branch changed; plan Update again');
  const fetched = await run(['fetch', '--no-tags', '--no-recurse-submodules', 'origin', `refs/heads/${defaultBranch}:refs/remotes/origin/${defaultBranch}`]);
  if (fetched.code || (await checked(['rev-parse', '--verify', 'FETCH_HEAD^{commit}'])).trim() !== target)
    throw new Error('Remote update changed; plan Update again');
  let landing = target;
  if ((await run(['merge-base', '--is-ancestor', before, target])).code !== 0) {
    const message = `Merge origin/${defaultBranch} into ${branch}`;
    const merge = await mergeFetched(dir, git, before, target, message);
    if ('conflicts' in merge) {
      if (JSON.stringify([...merge.conflicts].map(key).sort()) !== JSON.stringify([...selected].sort())) throw new Error('Merge conflicts changed; plan Update again');
      landing = await mergeFetchedTakingRemote(dir, git, before, target, files, message);
    } else landing = merge.commit;
  }
  if (landing === before) throw new Error('Held update changed; plan Update again');
  const plan = await planWorkingCopy(dir, git, before, landing);
  if (plan.conflicts.some(file => !selected.has(key(file)))) throw new Error('Conflicting files changed; plan Update again');
  await ensureUnchanged();
  ctx.line('step lfs');
  if ((await run(['lfs', 'version'])).code || (await run(['lfs', 'fetch', 'origin', target])).code) throw new Error('Could not download LFS files; retry Update');
  await ensureUnchanged();
  ctx.line('Saving held copies before updating.');
  const backup = await saveHeldBackupFromMarker(dir, git, marker);
  ctx.line(`Saved held copies: ${backup.ref}`);
  ctx.line(`Restore a file with git restore --source=${backup.ref} --worktree -- <path>`);
  await ensureUnchanged();
  const updateMarker = await location(WORKSPACE_MARKER);
  try { await fs.writeFile(updateMarker, `${JSON.stringify({ from: before })}\n`, { flag: 'wx' }); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; }
  ctx.line('step pull');
  await checkoutFetchedCommit(dir, { git, workspace: true, workspaceLock: true, before, target: landing, branch,
    followed: plan.followed.filter(file => !selected.has(key(file))), merged: plan.merges.filter(file => !selected.has(key(file))),
    heldBackup: { ref: backup.ref, commit: backup.commit, files, contents }, ensureUnchanged, line: ctx.line });
  await fs.rm(marker, { force: true });
  return { backup: backup.ref, before, target: landing, files };
}
