// A fingerprint of the browser files the panel serves: its ui folder and the modules it serves from elsewhere (the SDK,
// the chart library, the three.js and React vendor packages, and the browser files of loaded panel extensions). A page that survives a panel restart compares the value from before
// and after: equal means the page it already runs is what the new server would serve.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

interface Listed { file: string; size: number; mtimeMs: number }
const cache = new Map<string, { stamp: string; revision: string }>();

function list(dir: string, base = dir, out: Listed[] = []): Listed[] {
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name < b.name ? -1 : 1)) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) list(file, base, out);
    else if (entry.isFile()) { const st = statSync(file); out.push({ file: path.relative(base, file).split(path.sep).join('/'), size: st.size, mtimeMs: st.mtimeMs }); }
  }
  return out;
}

/**
 * Hash of every file's path and bytes. The bytes are read again only when a file's size or modification time moved, so
 * a ping polled during a restart costs one directory walk; a file touched without changing keeps the same revision.
 */
export function uiRevision(uiDir: string, served: readonly string[] = []): string {
  const files = list(uiDir);
  // Served files outside the ui folder are named by their absolute path; one that is missing contributes nothing.
  const outside: Listed[] = [];
  for (const file of served) { try { const st = statSync(file); if (st.isFile()) outside.push({ file, size: st.size, mtimeMs: st.mtimeMs }); } catch { /* not served */ } }
  const key = `${uiDir}\0${served.join('\0')}`;
  const stamp = [...files, ...outside].map(f => `${f.file}\0${f.size}\0${f.mtimeMs}`).join('\n');
  const held = cache.get(key);
  if (held?.stamp === stamp) return held.revision;
  const hash = createHash('sha256');
  for (const f of files) hash.update(f.file).update('\0').update(readFileSync(path.join(uiDir, f.file))).update('\0');
  for (const f of outside) hash.update(f.file).update('\0').update(readFileSync(f.file)).update('\0');
  const revision = hash.digest('hex').slice(0, 16);
  cache.set(key, { stamp, revision });
  return revision;
}
