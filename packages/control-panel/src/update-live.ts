// Bringing the fetched default branch into a workspace branch that carries its own commits or uncommitted work.
// Nothing here writes the workspace: it builds a merge commit object and decides which tracked project files may follow
// the incoming change. The recoverable checkout in update-checkout.ts is what moves the branch and the files.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { GitRunner } from './update.ts';
import { commands, key, keptWorkspacePath, records, treeEntries } from './update-checkout.ts';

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

export interface ProjectPlan {
  /** Tracked projects/ files the person has not changed: they take the incoming change like any source file. */
  followed: string[];
  /** Files the person changed and incoming also changed: merged into the working copy after the checkout, from the bytes it has then. */
  merges: string[];
  /** Files whose changes clash on the same lines; the workspace is held. */
  conflicts: string[];
}

const isProject = (file: string) => key(file).startsWith('projects/');
const regularModes = new Set(['100644', '100755']);

/**
 * Decides, per file the update changes, how the incoming change reaches the working copy.
 * Tracked projects/ files the person has not changed follow it; staged project edits, deliberate project deletions and paths
 * that exist untracked or ignored stay protected: the checkout keeps them. Elsewhere, a file the person edited is merged with
 * the incoming change, and an edit that cannot be (an untracked file at an incoming path, a deleted or changed-type file,
 * a same-line clash) holds the branch, so the checkout never refuses halfway.
 */
export async function planWorkingCopy(dir: string, git: GitRunner, before: string, landing: string): Promise<ProjectPlan> {
  const { checked } = commands(dir, git);
  const changed = records(await checked(['diff-tree', '--no-renames', '--no-commit-id', '--name-only', '-r', '-z', before, landing]))
    .filter(file => isProject(file) || !keptWorkspacePath(file));
  const plan: ProjectPlan = { followed: [], merges: [], conflicts: [] };
  if (!changed.length) return plan;
  const side = async (commit: string) => new Map(treeEntries(await checked(['ls-tree', '-rz', commit])).map(entry => [key(entry.file), entry]));
  const was = await side(before), will = await side(landing);
  const staged = new Set(records(await checked(['diff', '--cached', '--name-only', '-z'])).map(key));
  const edited = new Set(records(await checked(['diff', '--name-only', '-z'])).map(key));
  const present = (file: string) => fs.lstat(path.join(dir, file)).then(() => true, error => { if (['ENOENT', 'ENOTDIR'].includes(error.code)) return false; throw error; });
  const candidates: Array<{ file: string }> = [];
  for (const file of changed) {
    const old = was.get(key(file)), next = will.get(key(file)), touched = staged.has(key(file)) || edited.has(key(file));
    const mergeable = !!old && !!next && old.mode === next.mode && regularModes.has(old.mode) && await present(file);
    if (!isProject(file)) {
      if (touched && mergeable) candidates.push({ file });
      else if (touched) plan.conflicts.push(file);
      else if (!old && await present(file)) plan.conflicts.push(file);
      continue;
    }
    if (staged.has(key(file))) continue;
    if (edited.has(key(file))) {
      if (mergeable) candidates.push({ file });
      continue;
    }
    if (!old && await present(file)) continue;
    plan.followed.push(file);
  }
  if (!candidates.length) return plan;
  const clashed = new Set((await mergeIntoWorkingCopy(dir, git, before, landing, candidates.map(candidate => candidate.file), false)).clashed);
  for (const { file } of candidates) (clashed.has(file) ? plan.conflicts : plan.merges).push(file);
  return plan;
}

/**
 * Three-way merges `base`→`theirs` into each file's current working bytes with `git merge-file`; it exits 0 only when no
 * hunk clashes (a binary file fails too). With `write`, a clean result replaces the file atomically so an interrupted write
 * never loses the only copy of the person's edit. Running it again on an already merged file is clean and changes nothing.
 */
export async function mergeIntoWorkingCopy(dir: string, git: GitRunner, base: string, theirs: string, files: string[], write: boolean): Promise<{ merged: string[]; clashed: string[] }> {
  const result = { merged: [] as string[], clashed: [] as string[] };
  if (!files.length) return result;
  const scratch = await fs.mkdtemp(path.join(os.tmpdir(), 'xrb-update-merge-'));
  try {
    // checkout-index writes the exact bytes with the working copy's line-ending rules, which Git's blob output to a pipe would not.
    const extract = async (commit: string, name: string) => {
      const index = path.join(scratch, `${name}.index`), out = `${path.join(scratch, name)}/`;
      await commands(dir, git, index).checked(['read-tree', commit]);
      await commands(dir, git, index).checked(['checkout-index', '-f', `--prefix=${out}`, '--', ...files]);
      return out;
    };
    const baseDir = await extract(base, 'base'), theirsDir = await extract(theirs, 'theirs');
    for (const file of files) {
      const ours = path.join(scratch, 'ours', file), target = path.join(dir, file);
      await fs.mkdir(path.dirname(ours), { recursive: true });
      await fs.copyFile(target, ours);
      const merged = await commands(dir, git).run(['merge-file', ours, path.join(baseDir, file), path.join(theirsDir, file)]);
      if (merged.code !== 0) { result.clashed.push(file); continue; }
      if (write) {
        const next = `${target}.xrb-merge-${process.pid}`, mode = (await fs.stat(target)).mode;
        try { await fs.copyFile(ours, next); await fs.chmod(next, mode); await fs.rename(next, target); } finally { await fs.rm(next, { force: true }); }
      }
      result.merged.push(file);
    }
  } finally { await fs.rm(scratch, { recursive: true, force: true }); }
  return result;
}

/** Files the person edited without staging, that an interrupted Update moved from `from` to `to` and the checkout kept as they were. */
export async function interruptedProjectEdits(dir: string, git: GitRunner, from: string, to: string, retained: string[]): Promise<string[]> {
  const { checked } = commands(dir, git);
  const candidates = retained.filter(file => isProject(file) || !keptWorkspacePath(file));
  if (!candidates.length) return [];
  const tree = async (commit: string) => new Map(treeEntries(await checked(['ls-tree', '-rz', commit])).map(entry => [key(entry.file), entry]));
  const was = await tree(from), will = await tree(to);
  const staged = new Set(records(await checked(['diff', '--cached', '--name-only', '-z'])).map(key));
  const edited = new Set(records(await checked(['diff', '--name-only', '-z'])).map(key));
  return candidates.filter(file => {
    const old = was.get(key(file)), next = will.get(key(file));
    return !staged.has(key(file)) && edited.has(key(file)) && old && next && old.mode === next.mode && regularModes.has(old.mode);
  });
}
