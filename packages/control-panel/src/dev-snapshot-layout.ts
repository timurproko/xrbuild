// The group key is stable across the plain legacy tree and all sibling generations.
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { plainDirectoryParents } from './private-storage.ts';

import { readLayoutRecord, sameName, snapshotMember } from '@xr-build/panel-bootstrap/selection';
export { CURRENT_SUFFIX, GENERATION, LEGACY_BACKUP, readLayoutRecord, readSnapshotSelection, recoveryCopy, sameName, snapshotMember, type SnapshotSelection, type RecoveryCopy } from '@xr-build/panel-bootstrap/selection';

export const SNAPSHOT_RECEIPT = 'snapshot.json';
export const OWNER_SUFFIX = '.owner.json';
const missing = (e: NodeJS.ErrnoException) => { if (e.code === 'ENOENT') return null; throw e; };

/** Same-directory, synced temporary file followed by a single atomic publication. */
export async function writeLayoutRecord(file: string, value: object): Promise<void> {
  await plainDirectoryParents(path.dirname(file));
  const temporary = `${file}.${randomUUID().slice(0, 8)}.tmp`;
  const output = await fs.open(temporary, 'wx', 0o600);
  try {
    try { await output.writeFile(JSON.stringify(value)); await output.sync(); } finally { await output.close(); }
    await fs.rename(temporary, file);
  } catch (error) {
    await fs.unlink(temporary).catch(() => {});
    throw error;
  }
}

export interface SnapshotMemberOwner { version: 1; group: string; name: string; directory: string; worktree?: string }
const dirIdentity = (stat: { ino: bigint; dev: bigint }) => `${stat.dev}:${stat.ino}`;

/** This sidecar survives partial tree deletion, and never authorizes deleting a later replacement at the same name. */
export async function recordSnapshotMember(root: string, name: string, worktree?: string): Promise<SnapshotMemberOwner> {
  const group = path.basename(root);
  if (!snapshotMember(group, name)) throw new Error('Invalid development snapshot member');
  const member = path.join(path.dirname(root), name);
  await plainDirectoryParents(member);
  const stat = await fs.lstat(member, { bigint: true });
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error(`Unsafe development snapshot member: ${member}`);
  const value: SnapshotMemberOwner = { version: 1, group, name, directory: dirIdentity(stat), ...(worktree ? { worktree } : {}) };
  await writeLayoutRecord(`${member}${OWNER_SUFFIX}`, value);
  return value;
}

export async function readSnapshotMemberOwner(root: string, name: string): Promise<{ owner: SnapshotMemberOwner; present: boolean } | null> {
  const group = path.basename(root);
  if (!snapshotMember(group, name)) throw new Error('Invalid development snapshot member');
  const member = path.join(path.dirname(root), name);
  const record = readLayoutRecord(`${member}${OWNER_SUFFIX}`);
  if (!record) return null;
  if (typeof record.group !== 'string' || !sameName(record.group, group) || typeof record.name !== 'string' || !sameName(record.name, name) || typeof record.directory !== 'string' || !/^\d+:\d+$/.test(record.directory) || record.worktree !== undefined && (typeof record.worktree !== 'string' || !path.isAbsolute(record.worktree)))
    throw new Error(`Invalid development snapshot owner record: ${member}${OWNER_SUFFIX}`);
  const stat = await fs.lstat(member, { bigint: true }).catch(missing);
  if (stat && (!stat.isDirectory() || stat.isSymbolicLink() || dirIdentity(stat) !== record.directory)) throw new Error(`Development snapshot member no longer matches its owner record: ${member}`);
  return { owner: record as unknown as SnapshotMemberOwner, present: !!stat };
}
