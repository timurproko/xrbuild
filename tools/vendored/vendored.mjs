#!/usr/bin/env node
// Vendored upstream material in third_party/<id>/ (rule and layout: manifest.mjs, docs/confidentiality.md). This tool is
// the only writer of a package folder; the name guard refuses hand edits there.
//
//   node tools/vendored/vendored.mjs verify [<id>...]                  offline: every file against its manifest
//   node tools/vendored/vendored.mjs verify --upstream [<id>...]       also byte-compare with the pinned upstream archive
//   node tools/vendored/vendored.mjs verify --upstream --changed <ref> only packages changed since <ref>
//   node tools/vendored/vendored.mjs add <id> --archive <https url> --name <name> --home <https url> --version <v>
//        --licence-id <SPDX> [--root <prefix/>] [--include <glob>]... [--licence <path>]
//   node tools/vendored/vendored.mjs update <id> --archive <https url> --version <v> [--include <glob>]... [other add options]
//   node tools/vendored/vendored.mjs remove <id>
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readArchive } from './archive.mjs';
import { AREA, FILES, MANIFEST, inArea, manifestProblems, matchesAny, packageOf, sha256, verifyArea } from './manifest.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO = path.resolve(HERE, '../..');
const git = (repo, args, input) => execFileSync('git', args, { cwd: repo, input, maxBuffer: 512 * 1024 * 1024 });

async function walk(dir, rel = '') {
  const out = [];
  let list;
  try { list = await fs.readdir(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of list) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...await walk(path.join(dir, e.name), r));
    else out.push({ rel: r, link: e.isSymbolicLink() });
  }
  return out;
}

/** Tracked area entries, `{ path, bytes, mode }`: from the index (`staged`) or the working tree. */
export function trackedAreaEntries(repo, { staged = false } = {}) {
  const rows = git(repo, ['ls-files', '-s', '-z', '--', `${AREA}/`]).toString('utf8').split('\0').filter(Boolean).map((row) => {
    const tab = row.indexOf('\t');
    const [mode, oid] = row.slice(0, tab).split(' ');
    return { path: row.slice(tab + 1), mode, oid };
  }).filter((r) => inArea(r.path));
  if (!rows.length) return [];
  if (staged) {
    const data = git(repo, ['cat-file', '--batch'], rows.map((r) => r.oid).join('\n') + '\n');
    let cursor = 0;
    return rows.map((r) => {
      const end = data.indexOf(10, cursor);
      const size = Number(data.subarray(cursor, end).toString('ascii').split(' ')[2]);
      const bytes = Buffer.from(data.subarray(end + 1, end + 1 + size));
      cursor = end + size + 2;
      return { path: r.path, mode: r.mode, bytes };
    });
  }
  return rows.map((r) => {
    let bytes = null;
    try { bytes = r.mode === '160000' ? null : readFileSync(path.join(repo, r.path)); } catch { /* missing in the working tree */ }
    return { path: r.path, mode: r.mode, bytes };
  });
}
/** Area entries of the working tree: tracked files plus every file of a folder that holds a manifest. */
export async function workingAreaEntries(repo) {
  const byPath = new Map(trackedAreaEntries(repo).map((e) => [e.path, e]));
  for (const id of await packageIds(repo)) {
    for (const f of await walk(path.join(repo, AREA, id))) {
      const p = `${AREA}/${id}/${f.rel}`;
      if (byPath.has(p)) continue;
      byPath.set(p, { path: p, mode: f.link ? '120000' : '100644', bytes: f.link ? null : await fs.readFile(path.join(repo, p)) });
    }
  }
  return [...byPath.values()];
}

/** Package folders on disk (folders of third_party/ holding a manifest). */
export async function packageIds(repo) {
  const list = await fs.readdir(path.join(repo, AREA), { withFileTypes: true }).catch(() => []);
  const out = [];
  for (const e of list) {
    if (e.isDirectory() && await fs.stat(path.join(repo, AREA, e.name, MANIFEST)).then(() => true, () => false)) out.push(e.name);
  }
  return out.sort();
}

/** Ids of packages changed since `base` (committed, staged or in the working tree) that still exist. */
export async function changedPackages(repo, base) {
  const names = [
    ...git(repo, ['diff', '--name-only', '-z', `${base}...HEAD`, '--', `${AREA}/`]).toString('utf8').split('\0'),
    ...git(repo, ['diff', '--name-only', '-z', 'HEAD', '--', `${AREA}/`]).toString('utf8').split('\0'),
  ].filter(Boolean);
  const ids = new Set(names.map(packageOf).filter(Boolean));
  const present = new Set(await packageIds(repo));
  return [...ids].filter((id) => present.has(id)).sort();
}

/** The archive's bytes, from the cache or downloaded, checked against `expected` when given. */
export async function fetchArchive(url, expected, { cacheDir = path.join(REPO, '.cache', 'vendored'), fetchFn = fetch, log = () => {} } = {}) {
  if (expected) {
    const cached = await fs.readFile(path.join(cacheDir, expected)).catch(() => null);
    if (cached && sha256(cached) === expected) return cached;
  }
  log(`downloading ${url}`);
  const res = await fetchFn(url, { redirect: 'follow' });
  if (!res.ok) throw new Error(`download failed: HTTP ${res.status} for ${url}`);
  const bytes = Buffer.from(await res.arrayBuffer());
  const actual = sha256(bytes);
  if (expected && actual !== expected) throw new Error(`archive SHA-256 ${actual} differs from the pinned ${expected}`);
  await fs.mkdir(cacheDir, { recursive: true });
  await fs.writeFile(path.join(cacheDir, actual), bytes);
  return bytes;
}

/** Failures of one verified package against its upstream archive: [{ path, reason }]. */
export async function upstreamFailures(repo, id, manifest, options = {}) {
  const a = manifest.upstream.archive;
  let entries;
  try { entries = readArchive(await fetchArchive(a.url, a.sha256, options)); }
  catch (e) { return [{ path: `${AREA}/${id}/${MANIFEST}`, reason: e.message }]; }
  const out = [];
  for (const [name, want] of Object.entries(manifest.files)) {
    const p = `${AREA}/${id}/${FILES}/${name}`;
    const upstream = entries.get(a.root + name);
    if (!upstream) out.push({ path: p, reason: `not in the upstream archive at "${a.root}${name}"` });
    else if (sha256(upstream) !== want.sha256) out.push({ path: p, reason: 'differs from the upstream archive' });
  }
  return out;
}

/** Offline (and with `upstream`, online) verification. Returns the failures; logs a summary. */
export async function verify(repo, { ids = [], upstream = false, changed = null, log = console.log, ...options } = {}) {
  const { failures, packages } = verifyArea(await workingAreaEntries(repo));
  let selected = ids.length ? ids : [...packages.keys()];
  if (changed) selected = (await changedPackages(repo, changed)).filter((id) => !ids.length || ids.includes(id));
  for (const id of ids) if (!packages.has(id) && !failures.some((f) => packageOf(f.path) === id)) failures.push({ path: `${AREA}/${id}`, reason: 'no such package' });
  if (upstream) {
    for (const id of selected) {
      const m = packages.get(id);
      if (!m) continue; // its offline failures are already listed
      failures.push(...await upstreamFailures(repo, id, m, { log, ...options }));
    }
  }
  if (failures.length) log(`vendored: ${failures.length} problem(s):\n${failures.map((f) => `${f.path}: ${f.reason}`).join('\n')}`);
  else log(`vendored: ${packages.size} package(s) verified${upstream ? ` (${selected.length} against upstream)` : ''}`);
  return failures;
}

function licenceGuess(names) {
  return names.filter((n) => !n.includes('/') && /^(licen[cs]e|copying)(\.|$|-)/i.test(n)).sort()[0];
}

/** Builds the manifest and file set for a package from an archive. */
export function selectFromArchive(entries, { id, root = '', include = ['**'], licence, licenceId, name, home, version, archiveUrl, archiveSha }) {
  if (root && !root.endsWith('/')) root += '/';
  const under = new Map();
  for (const [p, bytes] of entries) if (p.startsWith(root)) under.set(p.slice(root.length), bytes);
  const lic = licence ?? licenceGuess([...under.keys()]);
  if (!lic || !under.has(lic)) throw new Error(`licence file ${lic ? `"${lic}" ` : ''}not found under "${root}"; pass --licence <path>`);
  const chosen = [...under.keys()].filter((p) => p === lic || matchesAny(p, include)).sort();
  const files = {};
  for (const p of chosen) files[p] = { size: under.get(p).length, sha256: sha256(under.get(p)) };
  const manifest = {
    version: 1, id,
    upstream: { name, url: home, version, archive: { url: archiveUrl, sha256: archiveSha, root } },
    licence: { id: licenceId, file: lic },
    files,
  };
  const problems = manifestProblems(manifest, id);
  if (problems.length) throw new Error(problems.join('\n'));
  return { manifest, bytes: new Map(chosen.map((p) => [p, under.get(p)])) };
}

async function writePackage(repo, id, { manifest, bytes }, { replace = false } = {}) {
  const dir = path.join(repo, AREA, id);
  const exists = await fs.stat(dir).then(() => true, () => false);
  if (exists && !replace) throw new Error(`${AREA}/${id} exists; use update`);
  if (!exists && replace) throw new Error(`${AREA}/${id} does not exist; use add`);
  const tmp = path.join(repo, AREA, `.${id}.partial`);
  await fs.rm(tmp, { recursive: true, force: true });
  for (const [p, b] of bytes) {
    const to = path.join(tmp, FILES, ...p.split('/'));
    await fs.mkdir(path.dirname(to), { recursive: true });
    await fs.writeFile(to, b);
  }
  await fs.writeFile(path.join(tmp, MANIFEST), `${JSON.stringify(manifest, null, 2)}\n`);
  if (exists) await fs.rm(dir, { recursive: true });
  await fs.rename(tmp, dir);
  const { failures } = verifyArea((await walk(dir)).map((f) => ({
    path: `${AREA}/${id}/${f.rel}`, mode: '100644', bytes: readFileSync(path.join(dir, ...f.rel.split('/'))),
  })));
  if (failures.length) throw new Error(`written package does not verify:\n${failures.map((f) => `${f.path}: ${f.reason}`).join('\n')}`);
}

/** `add` (new package) or `update` (re-vendor an existing one from a new archive). */
export async function vendor(repo, id, opts, { update = false, ...options } = {}) {
  let previous = null;
  if (update) {
    const raw = await fs.readFile(path.join(repo, AREA, id, MANIFEST), 'utf8').catch(() => null);
    if (!raw) throw new Error(`${AREA}/${id} has no ${MANIFEST}; use add`);
    previous = JSON.parse(raw);
  } else if (await fs.stat(path.join(repo, AREA, id)).then(() => true, () => false)) {
    throw new Error(`${AREA}/${id} exists; use update`);
  }
  const archiveUrl = opts.archive;
  if (!archiveUrl) throw new Error('--archive <https url> is required');
  const archive = await fetchArchive(archiveUrl, null, options);
  const entries = readArchive(archive);
  const keep = (key, fallback) => opts[key] ?? fallback;
  const selection = {
    id,
    root: keep('root', previous?.upstream.archive.root ?? ''),
    include: opts.include?.length ? opts.include : previous ? Object.keys(previous.files) : ['**'],
    licence: keep('licence', previous?.licence.file),
    licenceId: keep('licenceId', previous?.licence.id),
    name: keep('name', previous?.upstream.name),
    home: keep('home', previous?.upstream.url),
    version: opts.version,
    archiveUrl,
    archiveSha: sha256(archive),
  };
  if (!selection.version) throw new Error('--version <published version> is required');
  const result = selectFromArchive(entries, selection);
  if (previous && !opts.include?.length) {
    const missing = Object.keys(previous.files).filter((p) => !result.manifest.files[p]);
    if (missing.length) throw new Error(`the new archive lacks previously vendored files: ${missing.join(', ')}; pass --include`);
  }
  await writePackage(repo, id, result, { replace: update });
  return result.manifest;
}

export async function remove(repo, id) {
  const dir = path.join(repo, AREA, id);
  if (!await fs.stat(path.join(dir, MANIFEST)).then(() => true, () => false)) throw new Error(`${AREA}/${id} is not a vendored package`);
  await fs.rm(dir, { recursive: true });
}

export function parseArgs(argv) {
  const opts = { include: [], ids: [] };
  const flags = { '--archive': 'archive', '--root': 'root', '--licence': 'licence', '--licence-id': 'licenceId', '--name': 'name',
    '--home': 'home', '--version': 'version', '--changed': 'changed' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--upstream') opts.upstream = true;
    else if (a === '--include') opts.include.push(argv[++i]);
    else if (flags[a]) opts[flags[a]] = argv[++i];
    else if (a.startsWith('--')) throw new Error(`unknown option ${a}`);
    else opts.ids.push(a);
  }
  return opts;
}

async function main([cmd, ...rest]) {
  const opts = parseArgs(rest);
  if (cmd === 'verify') return (await verify(REPO, opts)).length ? 1 : 0;
  if ((cmd === 'add' || cmd === 'update') && opts.ids.length === 1) {
    const m = await vendor(REPO, opts.ids[0], opts, { update: cmd === 'update', log: console.log });
    console.log(`vendored: wrote ${AREA}/${m.id} (${Object.keys(m.files).length} files, ${m.licence.id}); review and commit it`);
    return 0;
  }
  if (cmd === 'remove' && opts.ids.length === 1) {
    await remove(REPO, opts.ids[0]);
    console.log(`vendored: removed ${AREA}/${opts.ids[0]}; commit the removal`);
    return 0;
  }
  console.error('usage: vendored verify [--upstream] [--changed <ref>] [<id>...] | add <id> --archive <url> --name <n> --home <url> '
    + '--version <v> --licence-id <SPDX> [--root <prefix/>] [--include <glob>]... [--licence <path>] | update <id> --archive <url> '
    + '--version <v> [...] | remove <id>');
  return 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (e) => {
    console.error(`vendored: ${e.message}`);
    process.exitCode = 1;
  });
}
