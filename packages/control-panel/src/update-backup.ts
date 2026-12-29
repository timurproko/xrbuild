import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { backupRef, commands, treeEntries } from './update-checkout.ts';
import type { GitRunner } from './update.ts';

export type HeldContents = Record<string, string>;

async function fileDigest(dir: string, file: string): Promise<string> {
  const parts = file.split('/');
  if (!file || parts.some(part => !part || part === '.' || part === '..' || /[\\\r\n\0]/.test(part)) || parts[0]?.toLowerCase() === '.git')
    throw new Error('Unsafe held file path');
  let current = dir;
  for (const [index, part] of parts.entries()) {
    current = path.join(current, part);
    const stat = await fs.lstat(current).catch(error => {
      if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null;
      throw error;
    });
    if (!stat) return 'missing';
    if (stat.isSymbolicLink() || (index < parts.length - 1 ? !stat.isDirectory() : !stat.isFile()))
      throw new Error('A held path is not a regular file');
  }
  return createHash('sha256').update(await fs.readFile(current)).digest('hex');
}

export async function heldContents(dir: string, files: string[]): Promise<HeldContents> {
  const entries = await Promise.all(files.map(async file => [file, await fileDigest(dir, file)] as const));
  return Object.fromEntries(entries);
}

export async function saveHeldBackup(dir: string, git: GitRunner, options: {
  branch: string; before: string; target: string; files: string[]; contents: HeldContents; defaultBranch: string;
}): Promise<string> {
  const { branch, before, target, files, contents, defaultBranch } = options;
  if (!files.length || new Set(files).size !== files.length || !/^[0-9a-f]{40,64}$/.test(before) || !/^[0-9a-f]{40,64}$/.test(target))
    throw new Error('Invalid held backup inputs');
  const same = (a: HeldContents, b: HeldContents) => files.every(file => a[file] === b[file]) && Object.keys(b).length === files.length;
  if (!same(await heldContents(dir, files), contents)) throw new Error('Held files changed; plan Update again');
  const { checked, run } = commands(dir, git);
  if ((await run(['check-ref-format', `refs/heads/${defaultBranch}`])).code)
    throw new Error('Invalid remote default branch');
  if ((await checked(['symbolic-ref', '-q', 'HEAD'])).trim() !== `refs/heads/${branch}`
    || (await checked(['rev-parse', '--verify', 'HEAD^{commit}'])).trim() !== before)
    throw new Error('Workspace branch changed; plan Update again');
  const scratch = await fs.mkdtemp(path.join(os.tmpdir(), 'xrb-update-backup-'));
  try {
    const index = path.join(scratch, 'index');
    const temporary = commands(dir, git, index);
    await temporary.checked(['read-tree', before]);
    await temporary.checked(['--literal-pathspecs', 'add', '-A', '-f', '--', ...files]);
    const tree = (await temporary.checked(['write-tree'])).trim();
    if (!same(await heldContents(dir, files), contents)) throw new Error('Held files changed; plan Update again');
    const message = [`Update backup: ${files.length} files before taking origin/${defaultBranch}`, '',
      ...files.map(file => `Xrb-Update-Discarded: ${file}`), `Xrb-Update-Target: ${target}`].join('\n');
    const identity = await run(['var', 'GIT_COMMITTER_IDENT']);
    const env = identity.code === 0 ? {} : { GIT_AUTHOR_NAME: 'XR Build Update', GIT_AUTHOR_EMAIL: 'update@xrbuild.invalid',
      GIT_COMMITTER_NAME: 'XR Build Update', GIT_COMMITTER_EMAIL: 'update@xrbuild.invalid' };
    const commit = await git(['commit-tree', tree, '-p', before, '-m', message], dir, { raw: true, env });
    const sha = commit.output.trim();
    if (commit.code || !/^[0-9a-f]{40,64}$/.test(sha)) throw new Error('Could not write the Update backup commit');
    const ref = backupRef(branch, sha);
    if ((await run(['update-ref', '-m', 'XR Build Update: save held files', ref, sha, ''])).code)
      throw new Error('Could not write the Update backup ref');
    return ref;
  } finally {
    await fs.rm(scratch, { recursive: true, force: true });
  }
}

export async function verifyHeldBackup(dir: string, git: GitRunner, options: {
  ref: string; commit: string; before: string; files: string[]; contents: HeldContents;
}): Promise<void> {
  const { ref, commit, before, files, contents } = options;
  if (!ref.startsWith('refs/xrb-update/backup/') || !/^[0-9a-f]{40,64}$/.test(commit) || !/^[0-9a-f]{40,64}$/.test(before)
    || !files.length || new Set(files).size !== files.length) throw new Error('Invalid held backup');
  const current = await heldContents(dir, files);
  if (Object.keys(contents).length !== files.length || files.some(file => current[file] !== contents[file]))
    throw new Error('Held files changed; plan Update again');
  const { checked, run } = commands(dir, git);
  if ((await run(['check-ref-format', ref])).code) throw new Error('Invalid held backup');
  if ((await checked(['rev-parse', '--verify', `${ref}^{commit}`])).trim() !== commit
    || (await checked(['rev-list', '--parents', '-n1', commit])).trim() !== `${commit} ${before}`)
    throw new Error('Held-file backup changed; plan Update again');
  const entries = new Map(treeEntries(await checked(['ls-tree', '-rz', commit])).map(entry => [entry.file, entry]));
  for (const file of files) {
    const entry = entries.get(file);
    if (contents[file] === 'missing') {
      if (entry) throw new Error('Held-file backup does not match the saved copies');
      continue;
    }
    if (!entry || !['100644', '100755'].includes(entry.mode)
      || (await checked(['hash-object', '--path', file, '--', file])).trim() !== entry.oid)
      throw new Error('Held-file backup does not match the saved copies');
  }
}

export async function saveHeldBackupFromMarker(dir: string, git: GitRunner, marker: string): Promise<{
  ref: string; commit: string; branch: string; before: string; target: string; defaultBranch: string; files: string[]; contents: HeldContents;
}> {
  const value: unknown = JSON.parse(await fs.readFile(marker, 'utf8'));
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Held update needs replanning');
  const held = value as Record<string, unknown>;
  if (typeof held.branch !== 'string' || typeof held.before !== 'string' || typeof held.target !== 'string'
    || typeof held.defaultBranch !== 'string' || !Array.isArray(held.files) || !held.files.every(file => typeof file === 'string')
    || !held.contents || typeof held.contents !== 'object' || Array.isArray(held.contents)
    || !Object.values(held.contents).every(hash => typeof hash === 'string'))
    throw new Error('Held update needs replanning');
  const { checked, run } = commands(dir, git);
  if ((await run(['check-ref-format', `refs/heads/${held.defaultBranch}`])).code
    || (await checked(['rev-parse', '--verify', `refs/remotes/origin/${held.defaultBranch}^{commit}`])).trim() !== held.target)
    throw new Error('Remote update changed; plan Update again');
  const options = { branch: held.branch, before: held.before, target: held.target, defaultBranch: held.defaultBranch,
    files: held.files as string[], contents: held.contents as HeldContents };
  const ref = await saveHeldBackup(dir, git, options);
  const commit = (await checked(['rev-parse', '--verify', `${ref}^{commit}`])).trim();
  await verifyHeldBackup(dir, git, { ref, commit, before: options.before, files: options.files, contents: options.contents });
  return { ref, commit, branch: options.branch, before: options.before, target: options.target, defaultBranch: options.defaultBranch, files: options.files, contents: options.contents };
}
