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
//   node tools/vendored/vendored.mjs add|update <id> --file <name>=<https url>... --licence <name> --name <n> --home <url> --version <v>
//        --licence-id <SPDX>   (public material published only as single files; hosts: FILE_HOSTS in manifest.mjs)
//   node tools/vendored/vendored.mjs remove <id>
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readArchive } from './archive.mjs';
import { AREA, FILES, FILE_HOSTS, MANIFEST, inArea, isPackageId, manifestProblems, matchesAny, packageOf, sha256, verifyArea } from './manifest.mjs';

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

/** Fetches `url`, following up to five redirects only while every hop is https on one of `hosts`. */
async function fetchWithin(url, hosts, fetchFn) {
  let current = url;
  for (let hop = 0; hop <= 5; hop++) {
    let u;
    try { u = new URL(current); } catch { throw new Error(`not a URL: ${current}`); }
    if (u.protocol !== 'https:' || u.username || u.password || !hosts.includes(u.hostname)) throw new Error(`download host "${u.hostname}" is not allowed (${hosts.join(', ')})`);
    const res = await fetchFn(current, { redirect: 'manual' });
    const location = res.status >= 300 && res.status < 400 ? res.headers?.get?.('location') : null;
    if (!location) return res;
    current = new URL(location, current).href;
  }
  throw new Error(`too many redirects for ${url}`);
}

/** The archive's bytes, from the cache or downloaded, checked against `expected` when given. */
export async function fetchArchive(url, expected, { cacheDir = path.join(REPO, '.cache', 'vendored'), fetchFn = fetch, log = () => {}, hosts = null } = {}) {
  if (expected) {
    const cached = await fs.readFile(path.join(cacheDir, expected)).catch(() => null);
    if (cached && sha256(cached) === expected) return cached;
  }
  log(`downloading ${url}`);
  const res = await (hosts ? fetchWithin(url, hosts, fetchFn) : fetchFn(url, { redirect: 'follow' }));
  if (!res.ok) throw new Error(`download failed: HTTP ${res.status} for ${url}`);
  const bytes = Buffer.from(await res.arrayBuffer());
  const actual = sha256(bytes);
  if (expected && actual !== expected) throw new Error(`archive SHA-256 ${actual} differs from the pinned ${expected}`);
  await fs.mkdir(cacheDir, { recursive: true });
  await fs.writeFile(path.join(cacheDir, actual), bytes);
  return bytes;
}

/** Failures of a package of pinned single files: each file's upstream bytes must equal the manifest's size and hash. */
async function fileFailures(id, manifest, options) {
  const out = [];
  for (const [name, want] of Object.entries(manifest.files)) {
    const p = `${AREA}/${id}/${FILES}/${name}`;
    try {
      const bytes = await fetchArchive(manifest.upstream.files[name], want.sha256, { ...options, hosts: FILE_HOSTS });
      if (bytes.length !== want.size || sha256(bytes) !== want.sha256) out.push({ path: p, reason: 'differs from the upstream file' });
    } catch (e) { out.push({ path: p, reason: e.message }); }
  }
  return out;
}

/** Failures of one verified package against its upstream archive: [{ path, reason }]. */
export async function upstreamFailures(repo, id, manifest, options = {}) {
  if (manifest.upstream.files) return fileFailures(id, manifest, options);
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
  const tmp = path.join(repo, AREA, `.${id}.partial`), old = path.join(repo, AREA, `.${id}.previous`);
  await recoverPrevious(repo, id);
  await fs.rm(tmp, { recursive: true, force: true });
  for (const [p, b] of bytes) {
    const to = path.join(tmp, FILES, ...p.split('/'));
    await fs.mkdir(path.dirname(to), { recursive: true });
    await fs.writeFile(to, b);
  }
  await fs.writeFile(path.join(tmp, MANIFEST), `${JSON.stringify(manifest, null, 2)}\n`);
  // The replacement must verify where it was written, before anything existing is touched.
  const { failures } = verifyArea((await walk(tmp)).map((f) => ({
    path: `${AREA}/${id}/${f.rel}`, mode: f.link ? '120000' : '100644', bytes: f.link ? null : readFileSync(path.join(tmp, ...f.rel.split('/'))),
  })));
  if (failures.length) {
    await fs.rm(tmp, { recursive: true, force: true });
    throw new Error(`written package does not verify:\n${failures.map((f) => `${f.path}: ${f.reason}`).join('\n')}`);
  }
  if (exists) await fs.rename(dir, old);
  try { await fs.rename(tmp, dir); } catch (e) {
    if (exists) await fs.rename(old, dir);
    throw e;
  }
  await fs.rm(old, { recursive: true, force: true });
}

/**
 * A swap interrupted between moving the old folder aside and moving the new one in leaves the only copy as `.<id>.previous`:
 * it is put back before anything else, and a leftover beside a present folder is never deleted unseen.
 */
async function recoverPrevious(repo, id) {
  const dir = path.join(repo, AREA, id), old = path.join(repo, AREA, `.${id}.previous`);
  if (!await fs.stat(old).then(() => true, () => false)) return;
  if (!await fs.stat(dir).then(() => true, () => false)) { await fs.rename(old, dir); return; }
  throw new Error(`${AREA}/.${id}.previous is left from an interrupted update of ${AREA}/${id}; check it and remove it, then retry`);
}

/** An update may replace only a package folder that verifies as it stands. */
async function requireVerifiedPackage(repo, id) {
  const entries = (await workingAreaEntries(repo)).filter((e) => packageOf(e.path) === id);
  const { failures, packages } = verifyArea(entries);
  if (failures.length || !packages.has(id)) {
    throw new Error(`${AREA}/${id} does not verify, so it is not replaced:\n${failures.map((f) => `${f.path}: ${f.reason}`).join('\n')}`);
  }
  return packages.get(id);
}

/** `add` (new package) or `update` (re-vendor an existing one from a new archive). */
export async function vendor(repo, id, opts, { update = false, ...options } = {}) {
  let previous = null;
  if (!isPackageId(id)) throw new Error(`"${id}" is not a package id (lower-case letters, digits and hyphens, starting with a letter, at most 40 characters)`);
  await recoverPrevious(repo, id);
  if (update) {
    if (!await fs.stat(path.join(repo, AREA, id, MANIFEST)).then(() => true, () => false)) throw new Error(`${AREA}/${id} has no ${MANIFEST}; use add`);
    previous = await requireVerifiedPackage(repo, id);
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
    root: keep('root', previous?.upstream.archive?.root ?? ''),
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

/**
 * `add` or `update` a package of single upstream files: `opts.file` maps each file name to its https URL and `opts.licence`
 * names the licence file among them. Each file is downloaded; the manifest pins its size and SHA-256.
 */
export async function vendorFiles(repo, id, opts, { update = false, ...options } = {}) {
  // Everything that can be judged without the network or the disk is judged first.
  if (!isPackageId(id)) throw new Error(`"${id}" is not a package id (lower-case letters, digits and hyphens, starting with a letter, at most 40 characters)`);
  const urls = opts.file ?? {};
  if (!Object.keys(urls).length) throw new Error('--file <name>=<https url> is required');
  const pin = { size: 0, sha256: '0'.repeat(64) };
  const draft = {
    version: 1, id,
    upstream: { name: opts.name, url: opts.home, version: opts.version, files: { ...urls } },
    licence: { id: opts.licenceId, file: opts.licence },
    files: Object.fromEntries(Object.keys(urls).map((n) => [n, pin])),
  };
  const early = manifestProblems(draft, id);
  if (early.length) throw new Error(early.join('\n'));
  await recoverPrevious(repo, id);
  const exists = await fs.stat(path.join(repo, AREA, id)).then(() => true, () => false);
  if (exists && !update) throw new Error(`${AREA}/${id} exists; use update`);
  if (!exists && update) throw new Error(`${AREA}/${id} does not exist; use add`);
  if (update) await requireVerifiedPackage(repo, id);
  const bytes = new Map(), files = {};
  for (const name of Object.keys(urls).sort()) {
    const data = await fetchArchive(urls[name], null, { ...options, hosts: FILE_HOSTS });
    bytes.set(name, data);
    files[name] = { size: data.length, sha256: sha256(data) };
  }
  const manifest = {
    version: 1, id,
    upstream: { name: opts.name, url: opts.home, version: opts.version, files: Object.fromEntries(Object.keys(files).map((n) => [n, urls[n]])) },
    licence: { id: opts.licenceId, file: opts.licence },
    files,
  };
  const problems = manifestProblems(manifest, id);
  if (problems.length) throw new Error(problems.join('\n'));
  await writePackage(repo, id, { manifest, bytes }, { replace: update });
  return manifest;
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
    else if (a === '--file') {
      const [name, ...url] = String(argv[++i]).split('=');
      (opts.file ??= {})[name] = url.join('=');
    }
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
    const m = await (opts.file ? vendorFiles : vendor)(REPO, opts.ids[0], opts, { update: cmd === 'update', log: console.log });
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
