// Core-provided copies in a workspace app (core-copies): the runtime (`runtime/`, `"@app/runtime": "file:./runtime"`)
// and the component libraries Copy and Duplicate vendor (`libraries/<name>`, `file:./libraries/<name>`). Rebuild
// brings every copy that differs to this core's version; a copy with the app's own edits is first moved to a backup.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { APP_RUNTIME_SOURCE, appRuntimeBytes, isRuntimeFile } from './app-runtime.ts';
import { backupStamp } from './core-copy-backup.ts';
import { buildInventory } from './embedded-inputs.ts';
import { containedPath } from './extension-catalog.ts';
import { assertWritablePath } from './project-access.ts';
import { supplyLegacyTemplateFont } from './template-assets.ts';
import { discoverAll, type Project } from './projects.ts';

/** Where a workspace app records which core content each copy came from. */
export const CORE_COPIES_RECORD = '.app-core-copies.json';
const run = promisify(execFile);
const sha256 = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex');
const gitBlob = (bytes: Buffer) => createHash('sha1').update(Buffer.concat([Buffer.from(`blob ${bytes.length}\0`), bytes])).digest('hex');
// The runtime's current three.js pin. Rebuild advances an app's legacy exact pins to it.
const THREE_PIN = '0.188.0';
// @types/three 0.188.0 is not published yet, so apps keep 0.187.0 until it is; then move this pin with the runtime.
const THREE_TYPES_PIN = '0.187.0';
const LEGACY_THREE_PINS = ['0.170.0', '0.187.0'];
const DEPENDENCY_GROUPS = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'] as const;

export interface CoreCopy {
  /** the dependency name the app declares (`@app/runtime`, a library's package name) */
  name: string;
  /** the copy's folder in the app, posix (`runtime`, `libraries/app-ui-components`) */
  folder: string;
  /** the core folder it comes from, posix relative to the core (`packages/runtime`) */
  source: string;
  /** earlier core folders of the same content, for recognising older copies */
  history: string[];
  /** the files a copy holds, posix relative to its folder, as this core supplies them */
  expected: Map<string, Buffer>;
  /** a package.json as the copy would hold it, from a core package.json */
  declaration: (pkg: Record<string, unknown>) => Record<string, unknown>;
  /** whether a file of the core folder (posix, relative to it) belongs in a copy */
  includes: (file: string) => boolean;
}

const libraryFolder = (name: string) => `libraries/${name.replace(/^@/, '').replaceAll('/', '-')}`;
/**
 * A component library's declaration as an app copy holds it: the rewrite Copy and Duplicate apply (embedded-projects.ts),
 * workspace dependencies pointed at the app's runtime/ and libraries/ copies, and only the fields a dependency needs.
 */
export function portableLibraryDeclaration(pkg: Record<string, unknown>): Record<string, unknown> {
  const out = structuredClone(pkg) as Record<string, any>;
  for (const group of DEPENDENCY_GROUPS) for (const [name, locator] of Object.entries(out[group] ?? {})) {
    if (typeof locator !== 'string' || !locator.startsWith('workspace:')) continue;
    out[group][name] = name === '@app/runtime' ? 'file:../../runtime' : `file:../../${libraryFolder(name)}`;
  }
  const { name, version, type, exports, dependencies, peerDependencies } = out;
  return JSON.parse(JSON.stringify({ name, version, type, exports, private: true, dependencies, peerDependencies }));
}

type CopySource = Pick<CoreCopy, 'name' | 'folder' | 'source'>;

/** Resolve declarations without hashing the source trees on dev startup. Only Rebuild needs the file inventory. */
async function copySources(core: string, dir: string, devScript?: string): Promise<CopySource[]> {
  const pkg = JSON.parse(await fs.readFile(path.join(dir, 'package.json'), 'utf8').catch(() => '{}'));
  if (devScript) {
    const script = pkg?.scripts?.[devScript]?.trim();
    // Don't pass Vite flags to custom servers, compound commands or scripts already selecting a config.
    if (!/^vite(?:\s|$)/.test(script) || /[&|;]|\s(?:-c|--config)(?:[=\s]|$)/.test(script)) return [];
  }
  const declared = new Map<string, string>();
  for (const group of DEPENDENCY_GROUPS) for (const [name, locator] of Object.entries(pkg?.[group] ?? {})) if (typeof locator === 'string') declared.set(name, locator);
  const names = new Set<string>();
  if (declared.get('@app/runtime') === 'file:./runtime') names.add('@app/runtime');
  for (const [name, locator] of declared) if (name !== '@app/runtime' && locator === `file:./${libraryFolder(name)}`) names.add(name);
  const sources: CopySource[] = [];
  const candidates = [...names].some(name => name !== '@app/runtime')
    ? (await discoverAll(path.join(core, 'embedded'))).filter(p => p.manifest?.componentLibrary) : [];
  for (const name of names) {
    if (name === '@app/runtime') {
      sources.push({ name, folder: 'runtime', source: APP_RUNTIME_SOURCE });
      continue;
    }
    for (const candidate of candidates) {
      const declaration = JSON.parse(await fs.readFile(path.join(candidate.dir, 'package.json'), 'utf8'));
      if (declaration.name !== name) continue;
      sources.push({ name, folder: libraryFolder(name), source: path.relative(core, candidate.dir).split(path.sep).join('/') });
      // A linked library may itself import another core package. Follow workspace edges once, respecting explicit app pins.
      if (devScript) {
        for (const group of DEPENDENCY_GROUPS) for (const [dep, ref] of Object.entries(declaration[group] ?? {})) {
          if (!declared.has(dep) && typeof ref === 'string' && ref.startsWith('workspace:')) names.add(dep);
        }
      }
      break;
    }
  }
  return sources;
}

export async function devCoreLinks(core: string, dir: string, script: string): Promise<CopySource[]> {
  const links = await copySources(core, dir, script);
  for (const link of links) link.source = await containedPath(core, link.source);
  return links;
}

/** The core copies an app declares, with what this core supplies for each. Unknown file: dependencies are the app's own. */
export async function appCoreCopies(core: string, p: Project): Promise<CoreCopy[]> {
  const copies: CoreCopy[] = [];
  for (const { name, folder, source } of await copySources(core, p.dir)) {
    const root = await containedPath(core, source), expected = new Map<string, Buffer>();
    if (folder === 'runtime') {
      const tree = await buildInventory(root, true, ['test']);
      for (const file of tree.files.filter(isRuntimeFile)) {
        const bytes = appRuntimeBytes(file, await fs.readFile(await containedPath(root, file)));
        expected.set(file, runtimeText(file) ? normalized(bytes) : bytes);
      }
      copies.push({ name, folder, source, history: [source, 'packages/sdk'], expected, includes: isRuntimeFile,
        declaration: (json) => JSON.parse(appRuntimeBytes('package.json', Buffer.from(JSON.stringify(json))).toString('utf8')) });
    } else {
      const tree = await buildInventory(root, true);
      const declaration = JSON.parse(await fs.readFile(path.join(root, 'package.json'), 'utf8'));
      for (const file of tree.files.filter((file) => file.startsWith('src/'))) expected.set(file, await fs.readFile(await containedPath(root, file)));
      expected.set('package.json', Buffer.from(JSON.stringify(portableLibraryDeclaration(declaration), null, 2) + '\n'));
      copies.push({ name, folder, source, history: [source, `packages/${path.basename(root)}`], expected, declaration: portableLibraryDeclaration,
        includes: (file) => file === 'package.json' || file.startsWith('src/') });
    }
  }
  return copies;
}

/** Files of an app's copy, posix relative to it. A link or anything not a plain file or folder is reported, not followed. */
async function copyFiles(root: string): Promise<{ files: Map<string, Buffer>; links: string[] }> {
  const files = new Map<string, Buffer>(), links: string[] = [];
  const visit = async (relative: string) => {
    for (const name of (await fs.readdir(path.join(root, relative))).sort()) {
      const next = relative ? `${relative}/${name}` : name, stat = await fs.lstat(path.join(root, next));
      if (stat.isSymbolicLink()) links.push(next);
      else if (stat.isDirectory()) { if (name !== 'node_modules') await visit(next); }
      else if (stat.isFile()) files.set(next, await fs.readFile(path.join(root, next)));
      else links.push(next);
    }
  };
  await visit('');
  return { files, links };
}

const sameJson = (a: unknown, b: unknown): boolean => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
function sorted(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sorted);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sorted((value as Record<string, unknown>)[key])]));
  return value;
}
const parse = (bytes: Buffer): unknown => { try { return JSON.parse(bytes.toString('utf8')); } catch { return undefined; } };
const normalized = (bytes: Buffer) => Buffer.from(bytes.toString('latin1').replace(/\r\n/g, '\n'), 'latin1');
// Only text owned by the runtime copy is EOL-insensitive. Other files (including future binary assets) stay byte-exact.
const runtimeText = (file: string) => file === 'package.json' || file === 'README.md' || /\.[cm]?[jt]sx?$/.test(file);
const copyBytes = (copy: CoreCopy, file: string, bytes: Buffer) => copy.folder === 'runtime' && runtimeText(file) ? normalized(bytes) : bytes;
const matchesExpected = (copy: CoreCopy, file: string, bytes: Buffer, expected: Buffer) => copyBytes(copy, file, bytes).equals(expected);
const matchesRecord = (copy: CoreCopy, file: string, bytes: Buffer, recorded: string | undefined) => {
  if (recorded === sha256(bytes)) return true;
  if (copy.folder !== 'runtime' || !runtimeText(file)) return false;
  // Older runtimes were hashed as written. Try uniform LF and uniform CRLF when the raw hash differs.
  const lf = normalized(bytes);
  return recorded === sha256(lf) || recorded === sha256(Buffer.from(lf.toString('latin1').replace(/\n/g, '\r\n'), 'latin1'));
};
const copyIsCurrent = (copy: CoreCopy, files: Map<string, Buffer>, links: string[]) => !links.length && files.size === copy.expected.size
  && [...copy.expected].every(([file, expected]) => files.has(file) && matchesExpected(copy, file, files.get(file)!, expected));

const git = async (core: string, args: string[], maxBuffer = 64 * 1024 * 1024) => (await run('git', ['-C', core, ...args], { maxBuffer, windowsHide: true })).stdout;

/**
 * Whether `files` is exactly one version of `copy` from this core's history: at some commit, the copy's files under one
 * of its history folders were these paths with these contents (CRLF-normalised; package.json compared as rewritten).
 * A deleted, added, moved or changed file therefore never matches. Returns the files that differ from the closest
 * version (empty: matched), or null when the core has no git history.
 */
async function matchHistory(core: string, copy: CoreCopy, files: Map<string, Buffer>): Promise<string[] | null> {
  const ids = (bytes: Buffer) => [gitBlob(bytes), gitBlob(normalized(bytes))];
  const relative = (full: string) => {
    for (const folder of copy.history) if (full.startsWith(`${folder}/`)) { const file = full.slice(folder.length + 1); return copy.includes(file) ? file : null; }
    return null;
  };
  let log: string;
  try { log = await git(core, ['log', '--all', '--format=commit %H', '--raw', '--no-abbrev', '--', ...copy.history]); }
  catch { return null; }
  // Quick path-aware check: every file (but package.json) must have had its content at its own path at some time.
  const seen = new Map<string, Set<string>>(), commits: string[] = [];
  for (const line of log.split('\n')) {
    if (line.startsWith('commit ')) { commits.push(line.slice(7).trim()); continue; }
    const match = /^:\d+ \d+ [0-9a-f]+ ([0-9a-f]{40}) \S+\t(.+)$/.exec(line.trim());
    const file = match && relative(match[2]);
    if (file && !/^0+$/.test(match![1])) (seen.get(file) ?? seen.set(file, new Set()).get(file)!).add(match![1]);
  }
  const unknown = [...files].filter(([file, bytes]) => file !== 'package.json' && !ids(bytes).some((id) => seen.get(file)?.has(id))).map(([file]) => file);
  if (unknown.length) return unknown;
  // Then the whole set: some commit's version of the copy must hold exactly these files.
  const declarations = new Map<string, unknown>();
  const declaration = async (blob: string) => {
    if (!declarations.has(blob)) declarations.set(blob, parse(Buffer.from(await git(core, ['cat-file', 'blob', blob], 1024 * 1024))));
    return declarations.get(blob);
  };
  let best: string[] | null = null;
  for (let i = 0; i < commits.length; i += 8) {
    const trees = await Promise.all(commits.slice(i, i + 8).map((commit) => git(core, ['ls-tree', '-r', commit, '--', ...copy.history]).catch(() => '')));
    // Each history folder at each commit is one candidate version (never a mix of two folders).
    const versions: Map<string, string>[] = [];
    for (const tree of trees) {
      const byFolder = new Map<string, Map<string, string>>();
      for (const line of tree.split('\n')) {
        const match = /^\d+ blob ([0-9a-f]{40})\t(.+)$/.exec(line.trim());
        const folder = match && copy.history.find((candidate) => match[2].startsWith(`${candidate}/`));
        if (!folder) continue;
        const file = match![2].slice(folder.length + 1);
        if (copy.includes(file)) (byFolder.get(folder) ?? byFolder.set(folder, new Map()).get(folder)!).set(file, match![1]);
      }
      versions.push(...byFolder.values());
    }
    for (const version of versions) {
      const differ: string[] = [];
      for (const [file, bytes] of files) {
        const blob = version.get(file);
        if (!blob) differ.push(file);
        else if (file === 'package.json') { const json = await declaration(blob); if (!json || !sameJson(copy.declaration(json as Record<string, unknown>), parse(bytes))) differ.push(file); }
        else if (!ids(bytes).includes(blob)) differ.push(file);
      }
      for (const file of version.keys()) if (!files.has(file)) differ.push(`${file} (deleted)`);
      if (!differ.length) return [];
      if (!best || differ.length < best.length) best = differ;
    }
  }
  return best ?? [...files.keys()];
}

export interface CopyStatus {
  copy: CoreCopy;
  /** current: as this core supplies it; stale: an unedited older copy; edited: holds the app's own changes; missing: absent */
  state: 'current' | 'stale' | 'edited' | 'missing';
  /** edited: the files that differ from every core version (posix, relative to the copy) */
  edited: string[];
}

/**
 * The app's record: per copy, the file hashes the last refresh wrote; and, until the install after a refresh succeeds,
 * `pendingInstall` (with `unfrozen` when the copies' declared dependencies changed), so an interrupted Rebuild is repaired.
 */
interface CoreCopiesRecord { copies: Record<string, { source: string; files: Record<string, string> }>; pendingInstall?: { unfrozen: boolean } }
async function readRecord(p: Project): Promise<CoreCopiesRecord> {
  const json = parse(await fs.readFile(path.join(p.dir, CORE_COPIES_RECORD)).catch(() => Buffer.from(''))) as Partial<CoreCopiesRecord> | undefined;
  const entry = (value: unknown): value is CoreCopiesRecord['copies'][string] => !!value && typeof value === 'object'
    && typeof (value as { source?: unknown }).source === 'string' && !!(value as { files?: unknown }).files && typeof (value as { files?: unknown }).files === 'object';
  const copies = json && typeof json === 'object' && json.copies && typeof json.copies === 'object' && !Array.isArray(json.copies) ? json.copies
    // The first record format kept each copy at the top level (`{ "runtime": { source, files } }`): still the app's record.
    : json && typeof json === 'object' && !Array.isArray(json) ? Object.fromEntries(Object.entries(json as Record<string, unknown>).filter(([, value]) => entry(value))) as CoreCopiesRecord['copies'] : {};
  return { copies, ...(json?.pendingInstall && typeof json.pendingInstall === 'object' ? { pendingInstall: { unfrozen: json.pendingInstall.unfrozen === true } } : {}) };
}
async function writeRecord(core: string, owner: string, p: Project, record: CoreCopiesRecord): Promise<void> {
  // Written as a new file and renamed over the old record, so a hard-linked record is replaced, never written through.
  const file = path.join(p.dir, CORE_COPIES_RECORD), temporary = `${file}.${randomUUID().slice(0, 8)}.tmp`;
  assertWritablePath(core, owner, temporary);
  await fs.writeFile(temporary, JSON.stringify(record, null, 2) + '\n', { flag: 'wx' });
  await fs.rename(temporary, file);
}

/** Called after the install that follows a refresh succeeded: the pending install is done. */
export async function completeCoreCopiesInstall(core: string, owner: string, p: Project): Promise<void> {
  const record = await readRecord(p);
  if (!record.pendingInstall) return;
  delete record.pendingInstall;
  await writeRecord(core, owner, p, record);
}

/**
 * Whether each copy is current, an unedited older core copy (safe to refresh) or holds edits. With a record for the copy,
 * only the record decides: unedited means the recorded files and contents, regardless of runtime text line endings.
 * Without one (a copy made before
 * records), the copy must equal one whole version of it from this core's history (matchHistory).
 */
export async function coreCopyStatus(core: string, p: Project, copies: CoreCopy[]): Promise<CopyStatus[]> {
  const record = await readRecord(p), out: CopyStatus[] = [];
  for (const copy of copies) {
    const root = path.join(p.dir, ...copy.folder.split('/'));
    if (!await fs.lstat(root).then((stat) => stat.isDirectory(), () => false)) { out.push({ copy, state: 'missing', edited: [] }); continue; }
    const { files, links } = await copyFiles(root);
    if (copyIsCurrent(copy, files, links)) { out.push({ copy, state: 'current', edited: [] }); continue; }
    const recorded = record.copies[copy.folder]?.files;
    if (recorded) {
      const edited = [...links, ...[...files].filter(([file, bytes]) => !matchesRecord(copy, file, bytes, recorded[file])).map(([file]) => file),
        ...Object.keys(recorded).filter((file) => !files.has(file)).map((file) => `${file} (deleted)`)];
      out.push({ copy, state: edited.length ? 'edited' : 'stale', edited }); continue;
    }
    const edited = links.length ? links : await matchHistory(core, copy, files) ?? [...files.keys()];
    out.push({ copy, state: edited.length ? 'edited' : 'stale', edited });
  }
  return out;
}

export const copyDifference = (folder: string) => `${folder}/ differs from this core`;

/** The core copies holding the app's own changes: an automatic Rebuild leaves them as they are. */
export async function editedCoreCopies(core: string, p: Project): Promise<string[]> {
  return (await coreCopyStatus(core, p, await appCoreCopies(core, p))).filter(item => item.state === 'edited').map(item => item.copy.folder);
}

/**
 * Why Rebuild would change an app's core copies, without classifying edits (no history walk): each present copy that
 * differs from what this core supplies, and an install left pending by an interrupted Rebuild. Empty when current.
 */
export async function coreCopiesOutOfDate(core: string, p: Project): Promise<string[]> {
  const reasons: string[] = [];
  for (const copy of await appCoreCopies(core, p)) {
    const root = path.join(p.dir, ...copy.folder.split('/'));
    if (!await fs.lstat(root).then((stat) => stat.isDirectory(), () => false)) continue;
    const { files, links } = await copyFiles(root);
    if (!copyIsCurrent(copy, files, links)) reasons.push(copyDifference(copy.folder));
  }
  if ((await readRecord(p)).pendingInstall) reasons.push('an earlier install did not finish');
  return reasons;
}

const dependencyGroups = (bytes: Buffer | undefined) => { const json = bytes && parse(bytes) as Record<string, unknown> | undefined; return JSON.stringify(sorted(DEPENDENCY_GROUPS.map((group) => json?.[group] ?? null))); };

export interface RefreshResult { refreshed: string[]; dependenciesChanged: boolean; backups: string[] }
const listed = (files: string[]) => `${files.slice(0, 8).join(', ')}${files.length > 8 ? `, and ${files.length - 8} more` : ''}`;
/** A free backup folder beside `root`: `<root>.backup-YYYYMMDD-HHMMSS`, with `-2`, `-3`… when that name is taken. */
async function backupFolder(root: string): Promise<string> {
  const base = `${root}.backup-${backupStamp()}`;
  for (let n = 1; ; n++) {
    const candidate = n === 1 ? base : `${base}-${n}`;
    if (!await fs.lstat(candidate).then(() => true, () => false)) return candidate;
  }
}
/**
 * Brings every copy that differs from this core to this core's version (Rebuild always does). Each copy is written as
 * new files in a fresh folder beside it and swapped in by renaming, so nothing is written through a hard link into the
 * old copy or into node_modules. A copy holding the app's own edits is not discarded: the old folder is kept as a
 * timestamped backup beside it (core-copy-backup.ts), and the log names the edited files and the backup.
 */
export async function refreshCoreCopies(core: string, owner: string, p: Project, log: (line: string) => void, options: { keepEdited?: boolean } = {}): Promise<RefreshResult> {
  const copies = await appCoreCopies(core, p), all = await coreCopyStatus(core, p, copies);
  // An automatic refresh leaves a copy with the app's own changes alone (one line); only a person's Rebuild backs it up and replaces it.
  const status = options.keepEdited ? all.filter(item => item.state !== 'edited') : all;
  if (options.keepEdited) for (const item of all) if (item.state === 'edited')
    log(`${item.copy.folder}/ has changes of its own (${listed(item.edited)}); left as it is. Rebuild replaces it with this core's version and keeps a backup.`);
  const record = await readRecord(p), refreshed: string[] = [], backups: string[] = [];
  let saved = JSON.stringify(record);
  const save = async () => {
    const next = JSON.stringify(record);
    if (next !== saved) { await writeRecord(core, owner, p, record); saved = next; }
  };
  // An earlier refresh whose install did not finish: install again, unfrozen if that one needed it.
  let dependenciesChanged = record.pendingInstall?.unfrozen ?? false;
  if (record.pendingInstall) log('An earlier Rebuild refreshed the core copies but its install did not finish; installing again.');
  // Before any copy changes, the record says an install is pending (unfrozen if any copy's dependencies change), so a
  // failure partway (a copy in use) still installs, unfrozen, on the next Rebuild even if the copies are current by then.
  const changing = status.filter((item) => item.state === 'stale' || item.state === 'edited');
  // Rebuild previously refreshed the runtime peer but left template-authored pins in the consuming app.
  // Advance only the known old pins of apps with a managed runtime; custom ranges and independent apps keep ownership.
  const runtime = status.find(({ copy, state }) => copy.name === '@app/runtime' && state !== 'missing');
  const manifest = path.join(p.dir, 'package.json');
  const threePin = (runtime && JSON.parse(runtime.copy.expected.get('package.json')!.toString()).peerDependencies?.three) as string | undefined;
  const nextManifest = threePin === THREE_PIN ? JSON.parse(await fs.readFile(manifest, 'utf8')) : undefined;
  const advanced = new Set<string>();
  if (nextManifest) for (const group of DEPENDENCY_GROUPS) for (const key of ['three', '@types/three']) {
    const current = nextManifest[group]?.[key], target = key === 'three' ? threePin : THREE_TYPES_PIN;
    if (!LEGACY_THREE_PINS.includes(current) || current === target) continue;
    nextManifest[group][key] = target;
    advanced.add(key);
  }
  if (advanced.size) assertWritablePath(core, owner, manifest);
  if (advanced.has('three') && await supplyLegacyTemplateFont(core, owner, p.dir))
    log('Supplied the checked starter font for legacy Vite imports (no scene edits).');
  if (changing.length || advanced.size) {
    dependenciesChanged ||= advanced.size > 0;
    for (const item of changing) {
      const before = await fs.readFile(path.join(p.dir, ...item.copy.folder.split('/'), 'package.json')).catch(() => undefined);
      dependenciesChanged ||= dependencyGroups(before) !== dependencyGroups(item.copy.expected.get('package.json'));
    }
    record.pendingInstall = { unfrozen: dependenciesChanged || record.pendingInstall?.unfrozen === true };
    await save();
  }
  if (advanced.size) {
    const temporary = `${manifest}.${randomUUID().slice(0, 8)}.tmp`;
    assertWritablePath(core, owner, manifest);
    assertWritablePath(core, owner, temporary);
    await fs.writeFile(temporary, JSON.stringify(nextManifest, null, 2) + '\n', { flag: 'wx' });
    try { await fs.rename(temporary, manifest); }
    catch (error) { await fs.rm(temporary, { force: true }); throw error; }
    log(`Aligned app package.json ${[...advanced].join(' and ')} with the managed runtime (${threePin}).`);
  }
  for (const item of status) {
    const { copy } = item;
    const currentRecord = () => ({ source: copy.source, files: Object.fromEntries([...copy.expected].map(([file, bytes]) => [file, sha256(bytes)])) });
    if (item.state === 'current') {
      log(`${copy.folder}/ is current with this core.`);
      const recorded = record.copies[copy.folder];
      if (recorded?.source !== copy.source || !recorded.files || typeof recorded.files !== 'object' || Array.isArray(recorded.files)
        || Object.keys(recorded.files).length !== copy.expected.size
        || ![...copy.expected].every(([file, bytes]) => matchesRecord(copy, file, bytes, recorded.files[file]))) {
        record.copies[copy.folder] = currentRecord();
      }
      continue;
    }
    if (item.state === 'missing') { log(`${copy.folder}/ is missing; Rebuild does not create it (declared as ${copy.name}).`); continue; }
    const root = path.join(p.dir, ...copy.folder.split('/')), stamp = randomUUID().slice(0, 8);
    const edited = item.state === 'edited';
    const fresh = `${root}.refresh-${stamp}`, old = edited ? await backupFolder(root) : `${root}.old-${stamp}`;
    assertWritablePath(core, owner, root); assertWritablePath(core, owner, fresh); assertWritablePath(core, owner, old);
    if (edited) log(`${copy.folder}/ has changes of its own (${listed(item.edited)}); replacing it with this core's version and keeping the old copy as ${path.relative(p.dir, old).split(path.sep).join('/')}/.`);
    const before = await copyFiles(root);
    await fs.mkdir(fresh);
    try {
      for (const [file, bytes] of copy.expected) {
        const to = path.join(fresh, ...file.split('/'));
        await fs.mkdir(path.dirname(to), { recursive: true });
        await fs.writeFile(to, bytes, { flag: 'wx' });
      }
      await fs.rename(root, old);
      try { await fs.rename(fresh, root); } catch (error) { await fs.rename(old, root); throw error; }
    } catch (error) {
      await fs.rm(fresh, { recursive: true, force: true });
      const code = (error as NodeJS.ErrnoException).code;
      throw code === 'EPERM' || code === 'EBUSY' || code === 'EACCES'
        ? Object.assign(new Error(`${copy.folder}/ is in use (${code}); stop the app and close programs using its files, then Rebuild again.`), { status: 409 }) : error;
    }
    // The backup keeps the app's files; its installed dependencies are generated and left out.
    if (edited) { await fs.rm(path.join(old, 'node_modules'), { recursive: true, force: true }); backups.push(path.relative(p.dir, old).split(path.sep).join('/')); }
    else await fs.rm(old, { recursive: true, force: true });
    const added = [...copy.expected.keys()].filter((file) => !before.files.has(file)).length;
    const removed = [...before.files.keys()].filter((file) => !copy.expected.has(file)).length;
    const changed = [...copy.expected].filter(([file, bytes]) => before.files.has(file) && !matchesExpected(copy, file, before.files.get(file)!, bytes)).length;
    log(`Refreshed ${copy.folder}/ from this core's ${copy.source} (${changed} changed, ${added} added, ${removed} removed).`);
    if (edited) log(`Backup of ${copy.folder}/ with the app's own changes: ${backups.at(-1)}/ (Rebuild, Duplicate and packages leave it out; copy back what you need, then delete it).`);
    record.copies[copy.folder] = currentRecord();
    refreshed.push(copy.folder);
    // Each published copy is recorded at once, so a later failure leaves an accurate record (and the pending install).
    await save();
  }
  if (refreshed.length || record.pendingInstall) record.pendingInstall = { unfrozen: dependenciesChanged };
  if (status.length) await save();
  return { refreshed, dependenciesChanged, backups };
}
