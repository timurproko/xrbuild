import fs from 'node:fs/promises';
import path from 'node:path';
import type { EventEmitter } from 'node:events';
import type { Job } from './jobs.ts';
import type { PackagerSetupStatus } from '../ui/shared/models/package-setup.ts';

type Identity = Readonly<Record<string, string>> | undefined;

/**
 * Headset setup's rows for Debug Tests' Prerequisites, read again only when something they depend on may have changed.
 * The Java JDK, Android SDK, Gradle, helper and library rows check thousands of files, and every Prerequisites read (on
 * load, on focus, every few seconds while a row is not ready, and at Play) used to repeat them. What they depend on is
 * written to the plugin's config folder when a tool is installed or configured, and a signing key is made by a panel
 * job, so an answer stays while that folder's files are the same and no job has ended since. An answer that could not
 * read the setup is never kept. `fresh` reads it again, as a running test does to learn whether a tool went missing since Play.
 */
export function setupReads({ read, folder, jobs }: { read(identity: Identity): Promise<PackagerSetupStatus>; folder: string; jobs: EventEmitter }) {
  let ended = 0;
  const kept = new Map<string, { stamp: string; status: Promise<PackagerSetupStatus> }>();
  jobs.on('change', (job: Job) => { if (job.state !== 'running' && job.state !== 'queued') ended++; });
  const stamp = async () => {
    const names = await fs.readdir(folder).catch(() => [] as string[]);
    const files = await Promise.all(names.sort().map(async name => {
      const stat = await fs.stat(path.join(folder, name)).catch(() => null);
      return stat ? `${name}:${stat.size}:${stat.mtimeMs}` : name;
    }));
    return `${ended}|${files.join('|')}`;
  };
  return async (identity: Identity, fresh = false): Promise<PackagerSetupStatus> => {
    const key = JSON.stringify(identity ?? null), now = await stamp(), entry = kept.get(key);
    if (!fresh && entry?.stamp === now) return entry.status;
    const status = read(identity);
    kept.set(key, { stamp: now, status });
    status.then(answer => { if (answer.state === 'unavailable' && kept.get(key)?.status === status) kept.delete(key); },
      () => { if (kept.get(key)?.status === status) kept.delete(key); });
    return status;
  };
}
