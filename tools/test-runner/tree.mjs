// Removal of test-owned output. Test trees legitimately hold package-manager hard links, internal and external links
// and read-only files (Git objects). Deleting a name never changes another name's data, so this remover unlinks links
// and hard-linked names without following them, clears the read-only bit of a file it is about to delete, and reports
// what it could not remove. It is only for folders a test run created; sandbox storage uses the owned-storage remover.
import fs from 'node:fs/promises';
import path from 'node:path';

/** Logical bytes and files below `dir`, without following links (a link counts as itself). Missing: zero. */
export async function measureTestTree(dir) {
  let bytes = 0, files = 0;
  const walk = async target => {
    let stat;
    try { stat = await fs.lstat(target); } catch (error) { if (error.code === 'ENOENT') return; throw error; }
    if (stat.isDirectory()) { for (const name of await fs.readdir(target)) await walk(path.join(target, name)); }
    else { bytes += stat.size; files++; }
  };
  await walk(dir);
  return { bytes, files };
}

/** The newest modification time (ms) of `dir` or anything below it, without following links; 0 when missing. */
export async function newestTestTreeChange(dir) {
  let newest = 0;
  const walk = async target => {
    let stat;
    try { stat = await fs.lstat(target); } catch (error) { if (error.code === 'ENOENT') return; throw error; }
    newest = Math.max(newest, stat.mtimeMs);
    if (stat.isDirectory()) for (const name of await fs.readdir(target)) await walk(path.join(target, name));
  };
  await walk(dir);
  return newest;
}

/**
 * Removes `dir` and everything below it without following links. Read-only entries are made writable first.
 * Returns the bytes removed and every path that could not be removed (with its error code); never throws for those.
 * `last` names an entry of `dir` that is removed only after everything else in it was: a run keeps its marker, and so
 * stays recognizable, when the rest of it cannot be removed. An aborted `signal` stops before the next entry
 * ('stopped'), leaving the rest in place.
 */
export async function removeTestTree(dir, { retries = 5, last, signal } = {}) {
  const errors = [];
  let removedBytes = 0, stopped = false;
  const unlink = async (target, stat) => {
    try { await fs.unlink(target); }
    catch (error) {
      if (error.code === 'ENOENT') return;
      if (error.code !== 'EPERM' && error.code !== 'EACCES') throw error;
      if (!stat.isSymbolicLink()) await fs.chmod(target, stat.mode | 0o200);
      await fs.unlink(target);
    }
    if (!stat.isSymbolicLink()) removedBytes += stat.size;
  };
  const visit = async (target, top = false) => {
    if (signal?.aborted) { stopped = true; return; }
    let stat;
    try { stat = await fs.lstat(target); } catch (error) { if (error.code === 'ENOENT') return; errors.push({ path: target, code: error.code ?? 'ERROR', error: error.message }); return; }
    try {
      if (stat.isDirectory()) {
        const names = await fs.readdir(target), kept = top && last !== undefined && names.includes(last);
        for (const name of names) if (!kept || name !== last) await visit(path.join(target, name));
        if (stopped || kept && errors.length) return;
        if (kept) await visit(path.join(target, last));
        if (stopped) return;
        for (let attempt = 0; ; attempt++) {
          try { await fs.rmdir(target); break; }
          catch (error) {
            if (error.code === 'ENOENT') break;
            if (error.code === 'EPERM' && attempt === 0) { await fs.chmod(target, stat.mode | 0o200).catch(() => {}); continue; }
            // A file handle still closing (antivirus, indexer) releases shortly: retry, then report.
            if (!['EBUSY', 'ENOTEMPTY', 'EPERM'].includes(error.code) || attempt >= retries) throw error;
            await new Promise(resolve => setTimeout(resolve, 100 * (attempt + 1)));
          }
        }
      } else await unlink(target, stat);
    } catch (error) { errors.push({ path: target, code: error.code ?? 'ERROR', error: error.message }); }
  };
  await visit(path.resolve(dir), true);
  return { result: stopped ? 'stopped' : errors.length ? 'failed' : 'removed', removedBytes, errors };
}
