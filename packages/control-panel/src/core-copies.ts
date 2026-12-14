// Core-provided copies in a workspace app (core-copies): the runtime (`runtime/`, `"@app/runtime": "file:./runtime"`)
// and the component libraries Copy and Duplicate vendor (`libraries/<name>`, `file:./libraries/<name>`). Rebuild
// refreshes a stale copy from this core; a copy with the app's own edits is never overwritten unless the person asks.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { appRuntimeBytes, isRuntimeFile } from './app-runtime.ts';
import { buildInventory } from './embedded-inputs.ts';
import { containedPath } from './extension-catalog.ts';
import { assertWritablePath } from './project-access.ts';
import { discoverAll, type Project } from './projects.ts';

/** Where a workspace app records which core content each copy came from (file hashes as written). */
export const CORE_COPIES_RECORD = '.app-core-copies.json';
const run = promisify(execFile);
const sha256 = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex');
const gitBlob = (bytes: Buffer) => createHash('sha1').update(Buffer.concat([Buffer.from(`blob ${bytes.length}\0`), bytes])).digest('hex');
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

/** The core copies an app declares, with what this core supplies for each. Unknown file: dependencies are the app's own. */
export async function appCoreCopies(core: string, p: Project): Promise<CoreCopy[]> {
  const pkg = JSON.parse(await fs.readFile(path.join(p.dir, 'package.json'), 'utf8').catch(() => '{}'));
  const declared = new Map<string, string>();
  for (const group of DEPENDENCY_GROUPS) for (const [name, locator] of Object.entries(pkg?.[group] ?? {})) if (typeof locator === 'string') declared.set(name, locator);
  const copies: CoreCopy[] = [];
  if (declared.get('@app/runtime') === 'file:./runtime') {
    const source = await containedPath(core, 'packages/runtime'), tree = await buildInventory(source, true, ['test']);
    const expected = new Map<string, Buffer>();
    for (const file of tree.files.filter(isRuntimeFile)) expected.set(file, appRuntimeBytes(file, await fs.readFile(await containedPath(source, file))));
    copies.push({ name: '@app/runtime', folder: 'runtime', source: 'packages/runtime', history: ['packages/runtime', 'packages/sdk'], expected,
      declaration: (json) => JSON.parse(appRuntimeBytes('package.json', Buffer.from(JSON.stringify(json))).toString('utf8')) });
  }
  const libraries = [...declared].filter(([name, locator]) => locator === `file:./${libraryFolder(name)}`);
  if (libraries.length) {
    const candidates = (await discoverAll(path.join(core, 'embedded'))).filter((candidate) => candidate.manifest?.componentLibrary);
    for (const [name] of libraries) {
      for (const candidate of candidates) {
        const declaration = JSON.parse(await fs.readFile(path.join(candidate.dir, 'package.json'), 'utf8'));
        if (declaration.name !== name) continue;
        const tree = await buildInventory(candidate.dir, true), expected = new Map<string, Buffer>();
        for (const file of tree.files.filter((file) => file.startsWith('src/'))) expected.set(file, await fs.readFile(await containedPath(candidate.dir, file)));
        expected.set('package.json', Buffer.from(JSON.stringify(portableLibraryDeclaration(declaration), null, 2) + '\n'));
        const source = path.relative(core, candidate.dir).split(path.sep).join('/');
        copies.push({ name, folder: libraryFolder(name), source, history: [source, `packages/${path.basename(candidate.dir)}`], expected, declaration: portableLibraryDeclaration });
        break;
      }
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

/** Every content the core's history held under `paths`: blob ids, and its package.json declarations. Null without git. */
async function coreHistory(core: string, paths: string[]): Promise<{ blobs: Set<string>; declarations: unknown[] } | null> {
  try {
    const { stdout } = await run('git', ['-C', core, 'log', '--all', '--format=', '--raw', '--no-abbrev', '--', ...paths], { maxBuffer: 64 * 1024 * 1024, windowsHide: true });
    const blobs = new Set<string>(), declarationBlobs = new Set<string>();
    for (const line of stdout.split('\n')) {
      const match = /^:\d+ \d+ [0-9a-f]+ ([0-9a-f]{40}) \S+\t(.+)$/.exec(line.trim());
      if (!match || /^0+$/.test(match[1])) continue;
      blobs.add(match[1]);
      if (match[2].endsWith('/package.json')) declarationBlobs.add(match[1]);
    }
    const declarations: unknown[] = [];
    for (const blob of declarationBlobs) {
      const { stdout: text } = await run('git', ['-C', core, 'cat-file', 'blob', blob], { maxBuffer: 1024 * 1024, windowsHide: true });
      const json = parse(Buffer.from(text));
      if (json) declarations.push(json);
    }
    return { blobs, declarations };
  } catch { return null; }
}

export interface CopyStatus {
  copy: CoreCopy;
  /** current: as this core supplies it; stale: an unedited older copy; edited: holds the app's own changes; missing: absent */
  state: 'current' | 'stale' | 'edited' | 'missing';
  /** edited: the files that differ from every core version (posix, relative to the copy) */
  edited: string[];
}

type CoreCopiesRecord = Record<string, { source: string; files: Record<string, string> }>;
async function readRecord(p: Project): Promise<CoreCopiesRecord> {
  const json = parse(await fs.readFile(path.join(p.dir, CORE_COPIES_RECORD)).catch(() => Buffer.from('')));
  return json && typeof json === 'object' && !Array.isArray(json) ? json as CoreCopiesRecord : {};
}

/**
 * Whether each copy is current, an unedited older core copy (safe to refresh) or holds edits. A copy counts as
 * unedited when it matches what the app's record says was written, or else when every file is content this core's
 * history held at that folder (package.json: a historical declaration, rewritten as copies hold it).
 */
export async function coreCopyStatus(core: string, p: Project, copies: CoreCopy[]): Promise<CopyStatus[]> {
  const record = await readRecord(p), out: CopyStatus[] = [];
  for (const copy of copies) {
    const root = path.join(p.dir, ...copy.folder.split('/'));
    if (!await fs.lstat(root).then((stat) => stat.isDirectory(), () => false)) { out.push({ copy, state: 'missing', edited: [] }); continue; }
    const { files, links } = await copyFiles(root);
    const current = !links.length && files.size === copy.expected.size && [...copy.expected].every(([file, bytes]) => files.get(file)?.equals(bytes));
    if (current) { out.push({ copy, state: 'current', edited: [] }); continue; }
    const recorded = record[copy.folder]?.files;
    if (recorded && !links.length && Object.keys(recorded).length === files.size && [...files].every(([file, bytes]) => recorded[file] === sha256(bytes))) {
      out.push({ copy, state: 'stale', edited: [] }); continue;
    }
    const history = await coreHistory(core, copy.history);
    const edited = [...links];
    for (const [file, bytes] of files) {
      if (copy.expected.get(file)?.equals(bytes)) continue;
      if (history?.blobs.has(gitBlob(bytes)) || history?.blobs.has(gitBlob(normalized(bytes)))) continue;
      if (file === 'package.json' && history?.declarations.some((json) => sameJson(copy.declaration(json as Record<string, unknown>), parse(bytes)))) continue;
      edited.push(file);
    }
    out.push({ copy, state: edited.length ? 'edited' : 'stale', edited });
  }
  return out;
}

const dependencyGroups = (bytes: Buffer | undefined) => { const json = bytes && parse(bytes) as Record<string, unknown> | undefined; return JSON.stringify(sorted(DEPENDENCY_GROUPS.map((group) => json?.[group] ?? null))); };

export interface RefreshResult { refreshed: string[]; dependenciesChanged: boolean }
/**
 * Refreshes stale (and, with `replace`, edited) copies from this core. Each copy is written as new files in a fresh
 * folder beside it and swapped in by renaming, so nothing is written through a hard link into the old copy or into
 * node_modules. Edited copies refuse the whole refresh before any write unless `replace` is set.
 */
export async function refreshCoreCopies(core: string, owner: string, p: Project, log: (line: string) => void, { replace = false } = {}): Promise<RefreshResult> {
  const copies = await appCoreCopies(core, p), status = await coreCopyStatus(core, p, copies);
  const edited = status.filter((item) => item.state === 'edited');
  if (edited.length && !replace) {
    const detail = edited.map((item) => `${item.copy.folder}/ (${item.edited.slice(0, 5).join(', ')}${item.edited.length > 5 ? `, and ${item.edited.length - 5} more` : ''})`).join('; ');
    throw Object.assign(new Error(`This app's copy of the core ${edited.map((item) => item.copy.folder).join(' and ')} has changes of its own: ${detail}. Rebuild left it as it is. To discard those changes and use this core's version, choose Replace with core runtime in the app's menu.`), { status: 409, code: 'core-copy-edited' });
  }
  const record = await readRecord(p), refreshed: string[] = [];
  let dependenciesChanged = false;
  for (const item of status) {
    const { copy } = item;
    if (item.state === 'current') { log(`${copy.folder}/ is current with this core.`); record[copy.folder] = { source: copy.source, files: Object.fromEntries([...copy.expected].map(([file, bytes]) => [file, sha256(bytes)])) }; continue; }
    if (item.state === 'missing') { log(`${copy.folder}/ is missing; Rebuild does not create it (declared as ${copy.name}).`); continue; }
    const root = path.join(p.dir, ...copy.folder.split('/')), stamp = randomUUID().slice(0, 8);
    const fresh = `${root}.refresh-${stamp}`, old = `${root}.old-${stamp}`;
    assertWritablePath(core, owner, root); assertWritablePath(core, owner, fresh); assertWritablePath(core, owner, old);
    const before = await copyFiles(root);
    dependenciesChanged ||= dependencyGroups(before.files.get('package.json')) !== dependencyGroups(copy.expected.get('package.json'));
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
    await fs.rm(old, { recursive: true, force: true });
    const added = [...copy.expected.keys()].filter((file) => !before.files.has(file)).length;
    const removed = [...before.files.keys()].filter((file) => !copy.expected.has(file)).length;
    const changed = [...copy.expected].filter(([file, bytes]) => before.files.has(file) && !before.files.get(file)!.equals(bytes)).length;
    log(`Refreshed ${copy.folder}/ from this core's ${copy.source} (${item.state === 'edited' ? 'replacing the app\'s changes to ' + item.edited.length + ' files, ' : ''}${changed} changed, ${added} added, ${removed} removed).`);
    record[copy.folder] = { source: copy.source, files: Object.fromEntries([...copy.expected].map(([file, bytes]) => [file, sha256(bytes)])) };
    refreshed.push(copy.folder);
  }
  if (status.length) {
    // Written as a new file and renamed over the old record, so a hard-linked record is replaced, never written through.
    const file = path.join(p.dir, CORE_COPIES_RECORD), temporary = `${file}.${randomUUID().slice(0, 8)}.tmp`;
    assertWritablePath(core, owner, temporary);
    await fs.writeFile(temporary, JSON.stringify(record, null, 2) + '\n', { flag: 'wx' });
    await fs.rename(temporary, file);
  }
  return { refreshed, dependenciesChanged };
}
