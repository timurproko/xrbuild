// The vendored area: third_party/ holds only README.md (ours) and package folders third_party/<id>/, each with a strict
// vendored.json manifest and a files/ folder of upstream bytes. verifyArea() proves every file against its manifest;
// the name guard, the public-history audit, `pnpm vendored` and stageVendored() all use it. Pure: no file or Git access.
import { createHash } from 'node:crypto';

export const AREA = 'third_party';
export const AREA_README = `${AREA}/README.md`;
export const MANIFEST = 'vendored.json';
export const FILES = 'files';
const MiB = 1024 * 1024;
export const LIMITS = Object.freeze({ file: 4 * MiB, package: 8 * MiB, area: 32 * MiB });
/** Permissive open-source licences only. Use SPDX IDs or a named LicenseRef for a reviewed licence without one. */
export const LICENCES = Object.freeze(['MIT', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0', 'ISC', 'Zlib', 'BSL-1.0', 'CC0-1.0',
  'CC-BY-4.0', 'OFL-1.1', 'LicenseRef-MgOpen-Font', 'Unlicense']);
/** Public hosts an upstream archive may come from. */
export const HOSTS = Object.freeze(['registry.npmjs.org', 'codeload.github.com', 'github.com', 'objects.githubusercontent.com']);
/** Hosts a pinned single upstream file (`upstream.files`) may come from: a public download host of the material and its licence text. */
export const FILE_HOSTS = Object.freeze(['dl.polyhaven.org', 'creativecommons.org']);
const ID = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
/** The one rule for a package folder name. */
export const isPackageId = (id) => typeof id === 'string' && ID.test(id) && id.length <= 40;
const HEX = /^[0-9a-f]{64}$/;

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

/** A path inside the area that is a package folder entry (not the README, not a stray top-level file). */
export const inArea = (rel) => rel.startsWith(`${AREA}/`) && rel !== AREA_README;
/** The package id of an area path, or null for a file directly in third_party/. */
export function packageOf(rel) {
  const parts = rel.split('/');
  return parts.length > 2 && parts[0] === AREA ? parts[1] : null;
}

/** A relative upstream path: forward slashes, no empty, `.` or `..` segments, no drive, no control characters. */
export function safeRelative(p) {
  return typeof p === 'string' && p.length > 0 && p.length <= 400 && !p.startsWith('/') && !/[\\:\0-\x1f\x7f]/.test(p)
    && p.split('/').every((s) => s && s !== '.' && s !== '..');
}

function exactKeys(value, keys, where, problems) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) { problems.push(`${where} must be an object`); return false; }
  for (const k of Object.keys(value)) if (!keys.includes(k)) problems.push(`${where} has unknown key "${k}"`);
  for (const k of keys) if (!(k in value)) problems.push(`${where} is missing "${k}"`);
  return true;
}
const text = (v, max) => typeof v === 'string' && v.trim().length > 0 && v.length <= max && !/[\0-\x1f\x7f]/.test(v);
function httpsUrl(v) {
  if (typeof v !== 'string') return null;
  try { const u = new URL(v); return u.protocol === 'https:' && !u.username && !u.password ? u : null; } catch { return null; }
}

/** Problems of a parsed manifest for package folder `id` (empty when valid). */
export function manifestProblems(m, id) {
  const problems = [];
  if (!exactKeys(m, ['version', 'id', 'upstream', 'licence', 'files'], 'manifest', problems)) return problems;
  if (m.version !== 1) problems.push('version must be 1');
  if (m.id !== id) problems.push(`id must equal the folder name "${id}"`);
  // An upstream is one pinned archive, or (for public material published only as single files) one pinned https URL per file.
  const source = m.upstream && typeof m.upstream === 'object' && 'files' in m.upstream ? 'files' : 'archive';
  if (exactKeys(m.upstream, ['name', 'url', 'version', source], 'upstream', problems)) {
    if (!text(m.upstream.name, 200)) problems.push('upstream.name must be a non-empty string');
    if (!httpsUrl(m.upstream.url)) problems.push('upstream.url must be an https URL');
    if (!text(m.upstream.version, 100)) problems.push('upstream.version must be a non-empty string');
    if (source === 'files') {
      const urls = m.upstream.files;
      if (exactKeys(urls, Object.keys(urls ?? {}), 'upstream.files', problems)) {
        const listed = Object.keys(m.files ?? {});
        for (const name of listed) if (!(name in urls)) problems.push(`upstream.files is missing the URL of "${name}"`);
        for (const [name, url] of Object.entries(urls)) {
          if (!listed.includes(name)) problems.push(`upstream.files lists "${name}", which files does not`);
          const u = httpsUrl(url);
          if (!u) problems.push(`upstream.files["${name}"] must be an https URL`);
          else if (!FILE_HOSTS.includes(u.hostname)) problems.push(`upstream.files["${name}"] host "${u.hostname}" is not allowed (${FILE_HOSTS.join(', ')})`);
        }
      }
    } else if (exactKeys(m.upstream.archive, ['url', 'sha256', 'root'], 'upstream.archive', problems)) {
      const a = m.upstream.archive, u = httpsUrl(a.url);
      if (!u) problems.push('upstream.archive.url must be an https URL');
      else if (!HOSTS.includes(u.hostname)) problems.push(`upstream.archive.url host "${u.hostname}" is not allowed (${HOSTS.join(', ')})`);
      if (typeof a.sha256 !== 'string' || !HEX.test(a.sha256)) problems.push('upstream.archive.sha256 must be 64 lower-case hex digits');
      if (typeof a.root !== 'string' || (a.root !== '' && !(a.root.endsWith('/') && safeRelative(a.root.slice(0, -1))))) {
        problems.push('upstream.archive.root must be "" or a relative folder ending in "/"');
      }
    }
  }
  if (exactKeys(m.files, Object.keys(m.files ?? {}), 'files', problems)) {
    const names = Object.keys(m.files);
    if (!names.length) problems.push('files must list at least the licence file');
    for (const name of names) {
      if (!safeRelative(name)) { problems.push(`files key "${name}" is not a safe relative path`); continue; }
      const f = m.files[name];
      if (exactKeys(f, ['size', 'sha256'], `files["${name}"]`, problems)) {
        if (!Number.isSafeInteger(f.size) || f.size < 0) problems.push(`files["${name}"].size must be a whole number`);
        if (typeof f.sha256 !== 'string' || !HEX.test(f.sha256)) problems.push(`files["${name}"].sha256 must be 64 lower-case hex digits`);
      }
    }
  }
  if (exactKeys(m.licence, ['id', 'file'], 'licence', problems)) {
    if (!LICENCES.includes(m.licence.id)) problems.push(`licence.id "${m.licence.id}" is not allowed (${LICENCES.join(', ')})`);
    if (typeof m.licence.file !== 'string' || !m.files || typeof m.files !== 'object' || !Object.hasOwn(m.files, m.licence.file)) {
      problems.push('licence.file must be one of the listed files');
    }
  }
  return problems;
}

/**
 * Verifies the area. `entries`: [{ path, bytes, mode }] for every tracked path under third_party/ (repository-relative,
 * forward slashes; `bytes` null when the file is missing; `mode` a Git mode such as '100644', '120000', '160000').
 * Returns { verified: Set of paths whose bytes are proven, failures: [{ path, reason }], packages: Map id -> manifest }.
 */
export function verifyArea(entries) {
  const verified = new Set(), failures = [], packages = new Map();
  const fail = (p, reason) => failures.push({ path: p, reason });
  const byPackage = new Map();
  for (const e of entries) {
    if (!inArea(e.path)) continue;
    const id = packageOf(e.path);
    if (!id) { fail(e.path, `only ${AREA_README} and package folders ${AREA}/<id>/ belong in ${AREA}/`); continue; }
    if (!byPackage.has(id)) byPackage.set(id, []);
    byPackage.get(id).push(e);
  }
  let areaBytes = 0;
  for (const [id, list] of [...byPackage].sort(([a], [b]) => a.localeCompare(b))) {
    const base = `${AREA}/${id}/`;
    const manifestPath = base + MANIFEST;
    if (!ID.test(id) || id.length > 40) {
      for (const e of list) fail(e.path, `package folder "${id}" is not a neutral id (lower-case words joined by "-", at most 40 characters)`);
      continue;
    }
    const files = new Map();
    let manifestEntry = null;
    for (const e of list) {
      if (e.mode === '120000' || e.mode === '160000') { fail(e.path, 'links and submodules are not allowed in the vendored area'); continue; }
      const inner = e.path.slice(base.length);
      if (inner === MANIFEST) manifestEntry = e;
      else if (inner.startsWith(`${FILES}/`)) files.set(inner.slice(FILES.length + 1), e);
      else fail(e.path, `only ${MANIFEST} and ${FILES}/ belong in a package folder; our own files never live in ${AREA}/`);
    }
    if (!manifestEntry || !manifestEntry.bytes) {
      fail(manifestPath, `package "${id}" has no ${MANIFEST}`);
      for (const [, e] of files) fail(e.path, `package "${id}" has no ${MANIFEST}`);
      continue;
    }
    let m;
    try { m = JSON.parse(manifestEntry.bytes.toString('utf8')); } catch { m = undefined; }
    const problems = m === undefined ? [`${MANIFEST} is not valid JSON`] : manifestProblems(m, id);
    if (problems.length) {
      for (const p of problems) fail(manifestPath, p);
      for (const [, e] of files) fail(e.path, `package "${id}" has an invalid ${MANIFEST}`);
      continue;
    }
    packages.set(id, m);
    let ok = true, total = 0;
    for (const [name, e] of files) {
      const want = m.files[name];
      if (!want) { ok = false; fail(e.path, `not listed in ${manifestPath}`); continue; }
      if (!e.bytes) { ok = false; fail(e.path, 'listed file is missing'); continue; }
      if (e.bytes.length !== want.size) { ok = false; fail(e.path, `size ${e.bytes.length} differs from the manifest (${want.size})`); continue; }
      if (e.bytes.length > LIMITS.file) { ok = false; fail(e.path, `file is larger than ${LIMITS.file / MiB} MiB; keep it a fetched dependency`); continue; }
      if (sha256(e.bytes) !== want.sha256) { ok = false; fail(e.path, 'SHA-256 differs from the manifest'); continue; }
      total += e.bytes.length;
      verified.add(e.path);
    }
    for (const name of Object.keys(m.files)) {
      if (!files.has(name)) { ok = false; fail(`${base}${FILES}/${name}`, 'listed file is missing'); }
    }
    if (total > LIMITS.package) { ok = false; fail(manifestPath, `package is larger than ${LIMITS.package / MiB} MiB; keep it a fetched dependency`); }
    areaBytes += total;
    if (ok) verified.add(manifestPath);
  }
  if (areaBytes > LIMITS.area) fail(AREA, `the vendored area is larger than ${LIMITS.area / MiB} MiB; keep large material fetched`);
  return { verified, failures, packages };
}

/** A glob (`*`, `**`, `?`) over forward-slash paths as a RegExp. */
export function globRegex(glob) {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*' && glob[i + 1] === '*') {
      i++;
      if (glob[i + 1] === '/') { i++; re += '(?:.*/)?'; } else re += '.*';
    } else if (c === '*') re += '[^/]*';
    else if (c === '?') re += '[^/]';
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${re}$`);
}
export const matchesAny = (p, globs) => globs.some((g) => globRegex(g).test(p));
