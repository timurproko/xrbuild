// stageVendored(): the only way a build copies vendored files. It verifies the package, copies the selected listed files
// and always the licence file, and writes a generated notice next to them. Nothing is written unless the package verifies.
import { readFileSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { AREA, FILES, MANIFEST, matchesAny, sha256, verifyArea } from './manifest.mjs';
import { REPO } from './vendored.mjs';

export const NOTICE = 'VENDORED-NOTICE.txt';

async function walk(dir, rel = '') {
  const out = [];
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...await walk(path.join(dir, e.name), r));
    else out.push({ rel: r, link: e.isSymbolicLink() });
  }
  return out;
}

export function noticeText(m) {
  return [
    `${m.upstream.name} ${m.upstream.version}`,
    m.upstream.url,
    `Licence: ${m.licence.id} (see ${m.licence.file})`,
    'Included unmodified, byte for byte as published.',
    '',
  ].join('\n');
}

/**
 * Copies package `id` into `destination`. `include`: globs over paths under the package's files/ (default all).
 * `require`: exact paths under files/ that must be present in the verified package, or nothing is written.
 * Returns [{ path, size, sha256 }] relative to `destination`, the notice included.
 */
export async function stageVendored(id, destination, { include = ['**'], require = [], repo = REPO } = {}) {
  const dest = path.resolve(destination);
  if (dest.split(path.sep).some((s) => s.toLowerCase() === AREA)) throw new Error(`staging destination must not contain a "${AREA}" folder: ${dest}`);
  const dir = path.join(repo, AREA, id);
  const listing = await walk(dir).catch(() => { throw new Error(`no vendored package "${id}"`); });
  const entries = listing.map((f) => ({
    path: `${AREA}/${id}/${f.rel}`, mode: f.link ? '120000' : '100644', bytes: f.link ? null : readFileSync(path.join(dir, ...f.rel.split('/'))),
  }));
  const { failures, packages } = verifyArea(entries);
  const m = packages.get(id);
  if (failures.length || !m) {
    throw new Error(`vendored package "${id}" does not verify:\n${(failures.length ? failures : [{ path: `${AREA}/${id}/${MANIFEST}`, reason: 'missing' }])
      .map((f) => `${f.path}: ${f.reason}`).join('\n')}`);
  }
  const absent = require.filter((p) => !Object.hasOwn(m.files, p));
  if (absent.length) throw new Error(`vendored package "${id}" lacks ${absent.join(', ')}`);
  const chosen = Object.keys(m.files).filter((p) => p === m.licence.file || matchesAny(p, include)).sort();
  if (chosen.includes(NOTICE)) throw new Error(`package "${id}" already has a file named ${NOTICE}`);
  const byPath = new Map(entries.map((e) => [e.path, e.bytes]));
  const plan = chosen.map((p) => ({ path: p, bytes: byPath.get(`${AREA}/${id}/${FILES}/${p}`) }));
  plan.push({ path: NOTICE, bytes: Buffer.from(noticeText(m)) });
  for (const f of plan) {
    if (await fs.lstat(path.join(dest, ...f.path.split('/'))).then(() => true, () => false)) throw new Error(`staging would overwrite ${f.path} in ${dest}`);
  }
  const out = [];
  for (const f of plan) {
    const to = path.join(dest, ...f.path.split('/'));
    await fs.mkdir(path.dirname(to), { recursive: true });
    await fs.writeFile(to, f.bytes, { flag: 'wx' });
    out.push({ path: f.path, size: f.bytes.length, sha256: sha256(f.bytes) });
  }
  return out;
}
