import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import fs from 'node:fs/promises';

interface Known { size: number; mtimeMs: number; hash: string }
const known = new Map<string, Known>();
const LIMIT = 100_000;
/**
 * A file edited within this window of being read keeps its old size and time on a coarse file system clock, so a hash taken
 * then is not trusted: the same path, size and time could still hold other bytes.
 */
const SETTLE_MS = 2000;

function remember(file: string, size: number, mtimeMs: number, hash: string): string {
  if (Date.now() - mtimeMs > SETTLE_MS) {
    if (known.size >= LIMIT) known.clear();
    known.set(file, { size, mtimeMs, hash });
  }
  return hash;
}
const sha = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

/** The SHA-256 of a file's bytes; repeat reads reuse it while the file's path, size and time are unchanged. */
export async function hashFile(file: string): Promise<string> {
  const before = await fs.stat(file), hit = known.get(file);
  if (hit && hit.size === before.size && hit.mtimeMs === before.mtimeMs) return hit.hash;
  const hash = sha(await fs.readFile(file));
  const after = await fs.stat(file);
  return after.size === before.size && after.mtimeMs === before.mtimeMs ? remember(file, after.size, after.mtimeMs, hash) : hash;
}

export function hashFileSync(file: string): string {
  const before = statSync(file), hit = known.get(file);
  if (hit && hit.size === before.size && hit.mtimeMs === before.mtimeMs) return hit.hash;
  const hash = sha(readFileSync(file));
  const after = statSync(file);
  return after.size === before.size && after.mtimeMs === before.mtimeMs ? remember(file, after.size, after.mtimeMs, hash) : hash;
}
