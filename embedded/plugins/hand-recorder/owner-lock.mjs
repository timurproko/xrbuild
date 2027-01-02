import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { UUID } from './format.mjs';
import { boundedJSON } from './capture-journal.mjs';

const BIG = { bigint: true };
const JOURNAL_LOCK = '.recovery.lock';
const sameFile = (a, b) => a && b && a.dev === b.dev && a.ino === b.ino;

export function processIsAlive(pid) {
  try { process.kill(pid, 0); return true; }
  catch (error) { if (error.code === 'ESRCH') return false; throw new Error('Owner liveness is unknown'); }
}

export async function endedLock(file, label, checkTake) {
  const unknown = `The ${label.toLowerCase()} lock has an owner that cannot be checked; it is left for investigation`;
  let stat, note;
  try {
    stat = await fs.lstat(file, BIG);
    note = await boundedJSON(file, 4096);
    if (!sameFile(stat, await fs.lstat(file, BIG))) throw new Error(unknown);
  } catch (error) { if (!stat && error.code === 'ENOENT') return null; throw new Error(unknown); }
  const { value, hash } = note, owner = value?.owner;
  if (value?.version !== 1 || typeof value.id !== 'string' || !UUID.test(value.id) || !Number.isSafeInteger(owner?.pid) || owner.pid <= 0 || typeof owner.startedAt !== 'string' || owner.host !== os.hostname()) throw new Error(unknown);
  let live;
  try { live = processIsAlive(owner.pid); } catch { throw new Error(unknown); }
  if (live) throw new Error(`${label} is busy; retry`);
  checkTake(value.id);
  const check = async () => {
    const now = await boundedJSON(file, 4096).catch(() => null);
    if (now?.hash !== hash || !sameFile(stat, await fs.lstat(file, BIG).catch(() => null))) throw new Error(`The ${label.toLowerCase()} lock changed during recovery`);
  };
  return { value, check, async release() { await check(); await fs.unlink(file); } };
}

export function endedJournalClaim(dir, id) {
  return endedLock(path.join(dir, JOURNAL_LOCK), 'Recording recovery', take => {
    if (take !== id) throw new Error('The recording recovery lock names another take; it is left for investigation');
  });
}

export async function claimJournal(dir, id) {
  const file = path.join(dir, JOURNAL_LOCK), handle = await fs.open(file, 'wx');
  let held;
  const release = async () => {
    if (sameFile(held, await fs.lstat(file, BIG).catch(() => null))) await fs.unlink(file);
  };
  try {
    held = await handle.stat(BIG);
    await handle.writeFile(JSON.stringify({ version: 1, id, owner: { pid: process.pid, startedAt: new Date(performance.timeOrigin).toISOString(), host: os.hostname() } }));
    return { close: () => handle.close(), release };
  } catch (error) { await handle.close(); await release(); throw error; }
}
