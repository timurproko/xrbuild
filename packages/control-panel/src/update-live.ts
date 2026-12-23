// Bringing the fetched default branch into a workspace branch that carries its own commits or uncommitted work.
// Nothing here writes the workspace: it builds a merge commit object and decides which tracked project files may follow
// the incoming change. The recoverable checkout in update-checkout.ts is what moves the branch and the files.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { GitRunner } from './update.ts';
import { commands, key, records, treeEntries, type Entry } from './update-checkout.ts';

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

export interface ProjectMerge { file: string; content: Buffer; original: Buffer }
export interface ProjectPlan {
  /** Tracked projects/ files the person has not changed: they take the incoming change like any source file. */
  followed: string[];
  /** Files the person changed and incoming also changed, merged cleanly into the working copy after the checkout. */
  merges: ProjectMerge[];
  /** Files whose changes clash on the same lines; the workspace is held. */
  conflicts: string[];
}

const isProject = (file: string) => key(file).startsWith('projects/');
const regularModes = new Set(['100644', '100755']);

/**
 * Decides, per tracked file under projects/ that the update changes, whether it follows the incoming change.
 * Staged edits, deliberate deletions and paths that exist untracked or ignored stay protected: the checkout keeps them.
 */
export async function planProjectFiles(dir: string, git: GitRunner, before: string, landing: string): Promise<ProjectPlan> {
  const { checked } = commands(dir, git);
  const changed = records(await checked(['diff-tree', '--no-renames', '--no-commit-id', '--name-only', '-r', '-z', before, landing])).filter(isProject);
  const plan: ProjectPlan = { followed: [], merges: [], conflicts: [] };
  if (!changed.length) return plan;
  const side = async (commit: string) => new Map(treeEntries(await checked(['ls-tree', '-rz', commit, '--', 'projects'])).map(entry => [key(entry.file), entry]));
  const was = await side(before), will = await side(landing);
  const staged = new Set(records(await checked(['diff', '--cached', '--name-only', '-z'])).map(key));
  const edited = new Set(records(await checked(['diff', '--name-only', '-z'])).map(key));
  const present = (file: string) => fs.lstat(path.join(dir, file)).then(() => true, error => { if (['ENOENT', 'ENOTDIR'].includes(error.code)) return false; throw error; });
  const candidates: Array<{ file: string; base: Entry; theirs: Entry }> = [];
  for (const file of changed) {
    const old = was.get(key(file)), next = will.get(key(file));
    if (staged.has(key(file))) continue;
    if (edited.has(key(file))) {
      if (old && next && old.mode === next.mode && regularModes.has(old.mode) && await present(file)) candidates.push({ file, base: old, theirs: next });
      continue;
    }
    if (!old && await present(file)) continue;
    plan.followed.push(file);
  }
  if (!candidates.length) return plan;
  const scratch = await fs.mkdtemp(path.join(os.tmpdir(), 'xrb-update-merge-'));
  try {
    // checkout-index writes the exact bytes with the working copy's line-ending rules, which Git's blob output to a pipe would not.
    const extract = async (commit: string, name: string) => {
      const index = path.join(scratch, `${name}.index`), out = `${path.join(scratch, name)}/`;
      await commands(dir, git, index).checked(['read-tree', commit]);
      await commands(dir, git, index).checked(['checkout-index', '-f', `--prefix=${out}`, '--', ...candidates.map(candidate => candidate.file)]);
      return out;
    };
    const base = await extract(before, 'base'), theirs = await extract(landing, 'theirs');
    for (const { file } of candidates) {
      const ours = path.join(scratch, 'ours', file), original = await fs.readFile(path.join(dir, file));
      await fs.mkdir(path.dirname(ours), { recursive: true });
      await fs.writeFile(ours, original);
      // git merge-file edits the first file in place and exits 0 only when no hunk clashes; a binary file fails too.
      const merged = await commands(dir, git).run(['merge-file', ours, path.join(base, file), path.join(theirs, file)]);
      if (merged.code === 0) plan.merges.push({ file, content: await fs.readFile(ours), original });
      else plan.conflicts.push(file);
    }
  } finally { await fs.rm(scratch, { recursive: true, force: true }); }
  return plan;
}

/** Writes the clean merges into the working copy; a file edited since the plan was made is left as the person has it. */
export async function applyProjectMerges(dir: string, merges: ProjectMerge[]): Promise<{ merged: string[]; skipped: string[] }> {
  const merged: string[] = [], skipped: string[] = [];
  for (const merge of merges) {
    const file = path.join(dir, merge.file);
    const current = await fs.readFile(file).catch(() => null);
    if (!current?.equals(merge.original)) { skipped.push(merge.file); continue; }
    await fs.writeFile(file, merge.content);
    merged.push(merge.file);
  }
  return { merged, skipped };
}
