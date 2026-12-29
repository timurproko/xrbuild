import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { heldContents } from './update-backup.ts';
import { commands, regularModes, treeEntries } from './update-checkout.ts';
import { heldReviewToken } from './update-held.ts';
import { HELD_MARKER, type GitRunner } from './update.ts';

export interface HeldReview { token: string; branch: string; before: string; target: string; defaultBranch: string; files: string[] }
export interface HeldDiffLine { kind: 'context' | 'removed' | 'added' | 'hunk' | 'note'; text: string }

export async function readHeldReview(dir: string, git: GitRunner): Promise<HeldReview> {
  const { checked } = commands(dir, git);
  const marker = path.resolve(dir, (await checked(['rev-parse', '--git-path', HELD_MARKER])).trim());
  const raw = await fs.readFile(marker, 'utf8');
  const held = JSON.parse(raw) as { branch?: unknown; before?: unknown; target?: unknown; defaultBranch?: unknown; files?: unknown; contents?: unknown };
  if (typeof held.branch !== 'string' || typeof held.before !== 'string' || typeof held.target !== 'string' || typeof held.defaultBranch !== 'string'
    || !/^[0-9a-f]{40,64}$/.test(held.before) || !/^[0-9a-f]{40,64}$/.test(held.target)
    || !Array.isArray(held.files) || !held.files.length || !held.files.every(file => typeof file === 'string') || new Set(held.files).size !== held.files.length
    || !held.contents || typeof held.contents !== 'object' || Array.isArray(held.contents)) throw new Error('Held update needs replanning');
  const files = held.files as string[], contents = held.contents as Record<string, unknown>, current = await heldContents(dir, files);
  if ((await checked(['symbolic-ref', '-q', 'HEAD'])).trim() !== `refs/heads/${held.branch}`
    || (await checked(['rev-parse', '--verify', 'HEAD^{commit}'])).trim() !== held.before
    || Object.keys(contents).length !== files.length || files.some(file => current[file] !== contents[file])) throw new Error('Held update changed; plan Update again');
  return { token: heldReviewToken(raw), branch: held.branch, before: held.before, target: held.target, defaultBranch: held.defaultBranch, files };
}

const readWorkingFile = (dir: string, file: string) => fs.readFile(path.join(dir, file)).catch(error => {
  if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return Buffer.alloc(0);
  throw error;
});

async function diffCopies(dir: string, git: GitRunner, fromBytes: Buffer | string, toBytes: Buffer | string): Promise<HeldDiffLine[]> {
  const old = Buffer.isBuffer(fromBytes) ? fromBytes : Buffer.from(fromBytes), next = Buffer.isBuffer(toBytes) ? toBytes : Buffer.from(toBytes);
  if ([old, next].some(value => value.includes(0) || value.toString('utf8').includes('\ufffd'))) return [{ kind: 'note', text: 'Binary files differ.' }];
  const scratch = await fs.mkdtemp(path.join(os.tmpdir(), 'xrb-update-diff-'));
  try {
    const from = path.join(scratch, 'local'), to = path.join(scratch, 'incoming');
    await fs.writeFile(from, old); await fs.writeFile(to, next);
    const diff = await commands(dir, git).run(['diff', '--no-index', '--no-color', '--no-ext-diff', '--', from, to]);
    if (diff.code !== 0 && diff.code !== 1) throw new Error('Could not compare the held file');
    const result: HeldDiffLine[] = [];
    let hunk = false;
    for (const line of diff.output.split('\n')) {
      if (line.startsWith('@@ ')) { hunk = true; result.push({ kind: 'hunk', text: line }); continue; }
      if (!hunk) continue;
      if (line.startsWith('+')) result.push({ kind: 'added', text: line.slice(1) });
      else if (line.startsWith('-')) result.push({ kind: 'removed', text: line.slice(1) });
      else if (line.startsWith(' ')) result.push({ kind: 'context', text: line.slice(1) });
      else if (line.charCodeAt(0) === 92) result.push({ kind: 'note', text: line });
    }
    return result;
  } finally { await fs.rm(scratch, { recursive: true, force: true }); }
}

export async function readHeldDiff(dir: string, git: GitRunner, token: string, file: string): Promise<HeldDiffLine[]> {
  const review = await readHeldReview(dir, git);
  if (review.token !== token || !review.files.includes(file)) throw new Error('Held update changed; plan Update again');
  const { checked } = commands(dir, git);
  const entry = treeEntries(await checked(['ls-tree', '-rz', review.target])).find(item => item.file === file);
  if (entry && !regularModes.has(entry.mode)) return [{ kind: 'note', text: 'The incoming item is not a regular file.' }];
  const incoming = entry ? await checked(['cat-file', 'blob', entry.oid]) : '';
  const lines = await diffCopies(dir, git, await readWorkingFile(dir, file), incoming);
  if ((await readHeldReview(dir, git)).token !== token) throw new Error('Held update changed; plan Update again');
  return lines;
}

export async function readBackupDiff(dir: string, git: GitRunner, ref: string, file: string): Promise<HeldDiffLine[]> {
  const { checked, run } = commands(dir, git);
  if (!ref.startsWith('refs/xrb-update/backup/') || (await run(['check-ref-format', ref])).code) throw new Error('Invalid Update backup');
  const commit = (await checked(['rev-parse', '--verify', `${ref}^{commit}`])).trim();
  const message = await checked(['show', '-s', '--format=%B', commit]);
  if (!message.split('\n').includes(`Xrb-Update-Discarded: ${file}`)) throw new Error('The file is not in this Update backup');
  await heldContents(dir, [file]);
  const entry = treeEntries(await checked(['ls-tree', '-rz', commit])).find(item => item.file === file);
  if (entry && !regularModes.has(entry.mode)) throw new Error('The saved item is not a regular file');
  const saved = entry ? await checked(['cat-file', 'blob', entry.oid]) : '';
  return diffCopies(dir, git, saved, await readWorkingFile(dir, file));
}
