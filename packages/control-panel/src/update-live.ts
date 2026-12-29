// Bringing the fetched default branch into a workspace branch that carries its own commits or uncommitted work.
// Nothing here writes the workspace: it builds a merge commit object and decides which tracked project files may follow
// the incoming change. The recoverable checkout in update-checkout.ts is what moves the branch and the files.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { GitRunner } from './update.ts';
import { commands, indexEntries, key, keptWorkspacePath, mergeIntoWorkingCopy, records, regularModes, treeEntries, type Entry } from './update-checkout.ts';

export type MergeOutcome = { conflicts: string[] } | { commit: string };

/** `git merge-tree --write-tree` merges the two commits in the object database only; exit code 1 means conflicts. */
export async function mergeFetched(dir: string, git: GitRunner, before: string, target: string, message: string): Promise<MergeOutcome> {
  const { run } = commands(dir, git);
  const merged = await run(['-c', 'core.quotepath=off', 'merge-tree', '--write-tree', '--name-only', '--no-messages', before, target]);
  const lines = merged.output.split('\n').map(line => line.trim()).filter(Boolean);
  if (merged.code === 1) return { conflicts: lines.slice(1) };
  if (merged.code || !/^[0-9a-f]{40,64}$/.test(lines[0] ?? '')) throw new Error('Git could not merge the fetched branch; update Git or merge origin yourself.');
  // commit-tree needs an identity; a workspace without one must still record the merge rather than fail the Update.
  const ident = await run(['var', 'GIT_COMMITTER_IDENT']);
  const env = ident.code === 0 ? {} : { GIT_AUTHOR_NAME: 'XR Build Update', GIT_AUTHOR_EMAIL: 'update@xrbuild.invalid',
    GIT_COMMITTER_NAME: 'XR Build Update', GIT_COMMITTER_EMAIL: 'update@xrbuild.invalid' };
  const result = await git(['commit-tree', lines[0]!, '-p', before, '-p', target, '-m', message], dir, { raw: true, env: { GIT_OPTIONAL_LOCKS: '0', ...env } });
  if (result.code || !/^[0-9a-f]{40,64}$/.test(result.output.trim())) throw new Error('Git could not record the merge commit.');
  return { commit: result.output.trim() };
}

export async function mergeFetchedTakingRemote(dir: string, git: GitRunner, before: string, target: string, files: string[], message: string): Promise<string> {
  const { run, checked } = commands(dir, git);
  const merged = await run(['-c', 'core.quotepath=off', 'merge-tree', '--write-tree', '--name-only', '--no-messages', before, target]);
  const lines = merged.output.split('\n').map(line => line.trim()).filter(Boolean);
  if (merged.code !== 1 || !/^[0-9a-f]{40,64}$/.test(lines[0] ?? '') || !files.length
    || JSON.stringify([...lines.slice(1)].sort()) !== JSON.stringify([...files].sort()))
    throw new Error('Merge conflicts changed; plan Update again');
  const scratch = await fs.mkdtemp(path.join(os.tmpdir(), 'xrb-update-resolve-'));
  try {
    const index = path.join(scratch, 'index'), temporary = commands(dir, git, index);
    await temporary.checked(['read-tree', lines[0]!]);
    await temporary.checked(['update-index', '--force-remove', '--', ...files]);
    const selected = new Set(files.map(key));
    const entries = treeEntries(await checked(['ls-tree', '-rz', target])).filter(entry => selected.has(key(entry.file)));
    if (entries.length) await temporary.checked(['update-index', '-z', '--index-info'], entries.map(entry => `${entry.mode} ${entry.oid}\t${entry.file}\0`).join(''));
    const tree = (await temporary.checked(['write-tree'])).trim();
    const ident = await run(['var', 'GIT_COMMITTER_IDENT']);
    const env = ident.code === 0 ? {} : { GIT_AUTHOR_NAME: 'XR Build Update', GIT_AUTHOR_EMAIL: 'update@xrbuild.invalid',
      GIT_COMMITTER_NAME: 'XR Build Update', GIT_COMMITTER_EMAIL: 'update@xrbuild.invalid' };
    const result = await git(['commit-tree', tree, '-p', before, '-p', target, '-m', message], dir, { raw: true, env });
    const commit = result.output.trim();
    if (result.code || !/^[0-9a-f]{40,64}$/.test(commit)) throw new Error('Could not record the Update merge');
    return commit;
  } finally {
    await fs.rm(scratch, { recursive: true, force: true });
  }
}

export interface ProjectPlan {
  /** Tracked projects/ files the person has not changed: they take the incoming change like any source file. */
  followed: string[];
  /** Files the person changed and incoming also changed: merged into the working copy after the checkout, from the bytes it has then. */
  merges: string[];
  /** Files whose changes clash on the same lines; the workspace is held. */
  conflicts: string[];
}

const isProject = (file: string) => key(file).startsWith('projects/');

/**
 * Decides, per file the update changes, how the incoming change reaches the working copy.
 * Tracked projects/ files the person has not changed follow it; staged project edits, deliberate project deletions and paths
 * that exist untracked or ignored stay protected: the checkout keeps them. Elsewhere, a file the person edited is merged with
 * the incoming change, and an edit that cannot be (an untracked file at an incoming path, a deleted or changed-type file,
 * a same-line clash, in the working copy or in what it staged) holds the branch, so the checkout never refuses halfway.
 * `adopted` marks a move past local commits a merged pull request carries: the checkout then puts the person's staged project blob over a new HEAD that already holds the incoming lines, so a staged project edit is planned and merged like a source edit instead of kept as it is.
 * `allSource` is for a checkout that keeps no workspace data, an independent core: every changed file is source, projects/ included.
 * `projectsOnly` limits the plan to projects/ files, for a workspace on the default branch where other overlaps keep the checkout's own refusal.
 */
export async function planWorkingCopy(dir: string, git: GitRunner, before: string, landing: string, projectsOnly = false, adopted = false, allSource = false, onEdited?: (files: string[]) => void): Promise<ProjectPlan> {
  const { checked } = commands(dir, git);
  const changed = records(await checked(['diff-tree', '--no-renames', '--no-commit-id', '--name-only', '-r', '-z', before, landing]))
    .filter(file => allSource || isProject(file) || !projectsOnly && !keptWorkspacePath(file));
  const plan: ProjectPlan = { followed: [], merges: [], conflicts: [] };
  if (!changed.length) return plan;
  const edited = new Set(records(await checked(['diff', '--name-only', '-z'])).map(key));
  onEdited?.([...edited]);
  const side = async (commit: string) => new Map(treeEntries(await checked(['ls-tree', '-rz', commit])).map(entry => [key(entry.file), entry]));
  const was = await side(before), will = await side(landing);
  const staged = new Set(records(await checked(['diff', '--cached', '--name-only', '-z'])).map(key));
  const present = (file: string) => fs.lstat(path.join(dir, file)).then(() => true, error => { if (['ENOENT', 'ENOTDIR'].includes(error.code)) return false; throw error; });
  // A working path that became a link or directory is a changed type: a text merge would follow or replace it, so it is never a merge candidate.
  const plainFile = (file: string) => fs.lstat(path.join(dir, file)).then(stat => stat.isFile(), error => { if (['ENOENT', 'ENOTDIR'].includes(error.code)) return false; throw error; });
  const candidates: string[] = [];
  const planned = (file: string) => allSource || !isProject(file) || adopted && staged.has(key(file));
  const stagedEntries = await indexEntries(dir, git, changed.filter(file => planned(file) && staged.has(key(file))));
  const stagedMerges = new Map<string, Entry>();
  for (const file of changed) {
    const old = was.get(key(file)), next = will.get(key(file)), touched = staged.has(key(file)) || edited.has(key(file));
    const mergeable = !!old && !!next && old.mode === next.mode && regularModes.has(old.mode) && await plainFile(file);
    if (planned(file)) {
      if (touched && mergeable && (!staged.has(key(file)) || regularModes.has(stagedEntries.get(file)?.mode ?? ''))) {
        candidates.push(file);
        if (staged.has(key(file))) stagedMerges.set(file, stagedEntries.get(file)!);
      } else if (touched) plan.conflicts.push(file);
      else if (!old && await present(file)) plan.conflicts.push(file);
      continue;
    }
    if (staged.has(key(file))) continue;
    if (edited.has(key(file))) {
      if (mergeable) candidates.push(file);
      continue;
    }
    if (!old && await present(file)) continue;
    plan.followed.push(file);
  }
  if (!candidates.length) return plan;
  const clashed = new Set((await mergeIntoWorkingCopy(dir, git, before, landing, candidates, false, stagedMerges)).clashed);
  for (const file of candidates) (clashed.has(file) ? plan.conflicts : plan.merges).push(file);
  return plan;
}
