import fs from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';
import { containedPath } from './extension-catalog.ts';
import { HttpError } from './http.ts';
import { assertEditableProject, assertWritablePath } from './project-access.ts';
import { defaultEntry, discoverAll, isArchivedId, liveId, MANIFEST, sectionFolders, UNSORTED, validateManifest, type Manifest, type Project } from './projects.ts';
import type { IdentityField } from './packagers.ts';
import { privateSigningPath } from './private-signing-path.ts';
import { PROJECT_FOLDER } from './workspace.ts';
import { copyAppRuntime } from './app-runtime.ts';
import { buildInventory } from './embedded-inputs.ts';
import { isCoreCopyBackup } from './core-copy-backup.ts';

/** Project-owned asset/directory, including its complete parent chain. */
export async function projectPath(p: Project, relative: string): Promise<string> {
  try {
    const file = await containedPath(p.dir, relative);
    const stat = await fs.lstat(file);
    if (stat.isFile() ? stat.nlink > 1 : !stat.isDirectory()) throw new Error('Project asset must be regular and unlinked');
    return file;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw new HttpError(404, 'Project asset is unavailable');
    throw new HttpError(403, 'Project asset is outside its owner or uses a link');
  }
}

export async function projectFile(p: Project, relative: string): Promise<string> {
  const file = await projectPath(p, relative);
  if (!(await fs.stat(file)).isFile()) throw new HttpError(403, 'Project asset must be a file');
  return file;
}

/** Never execute scripts or finalize output for a bundled project. Native serving also needs the full tree checked. */
export async function packagedProjectEntry(p: Project): Promise<string> {
  if (!p.manifest) throw new HttpError(409, 'Project manifest has errors');
  const relative = p.manifest.entry ?? defaultEntry(p.manifest.kind);
  await projectFile(p, `${relative}/index.html`);
  const entry = await projectPath(p, relative);
  const visit = async (dir: string) => {
    for (const name of await fs.readdir(dir)) {
      const file = path.join(dir, name), stat = await fs.lstat(file);
      if (stat.isSymbolicLink() || stat.isFile() && stat.nlink > 1 || !stat.isFile() && !stat.isDirectory())
        throw new HttpError(403, 'Packaged project output contains a link or unsupported entry');
      if (stat.isDirectory()) await visit(file);
    }
  };
  await visit(entry);
  return entry;
}

const OMIT = new Set(['.git', '.gitmodules', '.xrb', '.xrbuild', '.artifacts', '.cache', '.vite', '.vscode', '.idea', 'node_modules', 'build', 'builds', 'coverage', 'config', 'recordings', 'screenshots', 'logs', 'third_party', '.npmrc', '.pnpmfile.cjs', 'pnpm-lock.yaml', 'package-lock.json', 'yarn.lock', 'jsconfig.json', 'xrb-panel.json', 'xrb-plugins.json', 'xrb-app-data.json', 'xrb-app.json']);
const omitted = (name: string, hasBuild: boolean) => {
  const lower = name.toLowerCase();
  return OMIT.has(lower) || isCoreCopyBackup(name) || lower === 'dist' && hasBuild || lower.startsWith('.env') || /\.(?:pem|key|pfx|p12|jks|keystore|log|zip)$/i.test(name);
};

/** Deliberately allowlist portable fields: future/unknown identity or machine fields must not leak into a new app. */
export function portableProjectManifest(source: Manifest, name: string): Manifest {
  const manifest: Manifest = { name, kind: source.kind };
  for (const key of ['description', 'entry', 'scripts', 'icon', 'iconColor', 'iconShape', 'target', 'catalog', 'componentLibrary', 'componentLibraries', 'componentSettings'] as const)
    if (source[key] !== undefined) Object.assign(manifest, { [key]: structuredClone(source[key]) });
  return manifest;
}

/** An explicit new live copy; never replaces a destination, even an empty directory. */
export async function copyBundledProject(core: string, projects: string, p: Project, folder: string, name = p.manifest?.name ?? folder): Promise<string> {
  if (p.origin !== 'bundled' || !p.manifest) throw new HttpError(409, 'Only valid bundled projects can be copied');
  checkCopyNames(folder, name);
  if ((await discoverAll(projects)).some(project => liveId(project.id).toLowerCase() === folder)) throw new HttpError(409, 'That project folder name is already in use');
  const manifest = portableProjectManifest(p.manifest, name.trim());
  return copyProjectFolder(core, projects, p, folder, manifest, UNSORTED, (_relative, entry) => omitted(entry, !!manifest.scripts?.build));
}

function checkCopyNames(folder: unknown, name: unknown): asserts folder is string {
  if (typeof folder !== 'string' || !PROJECT_FOLDER.test(folder) || /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i.test(folder)) throw new HttpError(400, 'Choose a project folder using lowercase letters, digits and dashes');
  if (typeof name !== 'string' || !name.trim() || name.length > 200) throw new HttpError(400, 'A project name is required (at most 200 characters)');
}

/** Package identity fields a platform's packager declares, or null when the manifest section is not a platform's. */
export type IdentityFieldsOf = (platform: string) => readonly IdentityField[] | null;

/** Package IDs already used by other apps for a platform, compared in lower case. */
export type TakenIdsOf = (platform: string) => ReadonlySet<string>;

/**
 * The duplicate's manifest: the source's settings under the new name, with every per-app identity made new.
 * A platform identity section is the selected platform's, any section a packager declares fields for, or one with
 * packaging history, or any section holding an ID. Its title follows the name, packaging history goes, and its ID is re-derived by the packager's
 * title-to-ID rule (made unique against `takenIds`) or cleared, as are other fixed fields. Without packager metadata the
 * ID is cleared, never kept. The publication route and the recorded-hands file are dropped.
 */
export function duplicateManifest(source: Manifest, name: string, fieldsOf: IdentityFieldsOf, takenIds: TakenIdsOf = () => new Set()): Manifest {
  const manifest = structuredClone(source);
  manifest.name = name;
  delete manifest.publication;
  if (manifest.host?.recordHands) { delete manifest.host.recordHands; if (!Object.keys(manifest.host).length) delete manifest.host; }
  for (const [platform, section] of Object.entries(manifest.plugins ?? {})) {
    if (!section || typeof section !== 'object') continue;
    const fields = fieldsOf(platform);
    // A section without packager metadata is still an identity when it holds an ID: a platform not installed here now
    // can be later, and must not then give two apps one package identity. Its other settings stay.
    if (!fields && platform !== manifest.platform && !('lastPackaged' in section) && !('id' in section)) continue;
    delete section.lastPackaged;
    delete section.version;
    if (fields ? fields.some(field => field.key === 'title') : 'title' in section) section.title = name;
    if (!fields) { delete section.id; continue; }
    for (const field of fields) {
      if (field.key !== 'id' && !field.fixed) continue;
      if (!field.deriveStyle) { delete section[field.key]; continue; }
      const base = derivedId(field, typeof section.title === 'string' && section.title.trim() ? section.title.trim() : name);
      const taken = takenIds(platform);
      let id = base;
      for (let n = 2; taken.has(id.toLowerCase()); n++) id = `${base}${field.deriveStyle === 'filename' ? '-' : '_'}${n}`;
      section[field.key] = id;
    }
  }
  return manifest;
}

/** The packager's title-to-ID rule, as the panel applies it at build time. */
function derivedId(field: IdentityField, title: string): string {
  if (field.deriveStyle === 'filename') return `${field.prefix ?? ''}${title.replace(/[\\/:*?"<>|\x00-\x1f]/g, '-').replace(/[. ]+$/g, '')}`;
  const name = title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'app';
  return `${field.prefix ?? ''}${/^[a-z]/.test(name) ? name : `app_${name}`}`;
}

/**
 * Duplicates a live workspace or embedded app as a new workspace project in the source's section (Unsorted for none),
 * under its own folder and identity. The project appears only once complete; a failed copy removes what it reserved.
 */
export async function duplicateProject(core: string, projects: string, p: Project, folder: string, name: string, taken: string[], fieldsOf: IdentityFieldsOf, takenIds?: TakenIdsOf, reserved?: (directory: string) => Promise<void>): Promise<string> {
  if (!p.manifest || isArchivedId(p.id)) throw new HttpError(409, 'Only live projects with a valid manifest can be duplicated');
  checkCopyNames(folder, name);
  if (p.origin !== 'bundled') assertEditableProject(core, projects, p);
  if (taken.some(id => id.replace(/^(?:bundled|workspace):/, '').toLowerCase() === folder)) throw new HttpError(409, `a project named ${folder} already exists`);
  const wanted = p.section ?? UNSORTED;
  const section = (await sectionFolders(projects)).find(existing => existing.toLowerCase() === wanted.toLowerCase()) ?? wanted;
  const manifest = duplicateManifest(p.manifest, name.trim(), fieldsOf, takenIds);
  return copyProjectFolder(core, projects, p, folder, manifest, section, duplicateSkip(p.manifest), true, reserved);
}

// Duplicate keeps every authored file and leaves out only generated or private state (Copy's portable policy is broader).
const GENERATED_ANYWHERE = new Set(['node_modules', '.git', '.cache', '.vite', '.xrb', '.artifacts']);
const GENERATED_AT_ROOT = new Set(['build', 'builds', 'coverage', 'recordings', 'screenshots', 'logs', '.xrbuild']);

/** What Duplicate skips: dependencies, caches, logs, env and key files, core-copy backups, and a build-backed app's declared output. */
export function duplicateSkip(manifest: Manifest): (relative: string, name: string) => boolean {
  const built = !!manifest.scripts?.build;
  const output = built ? path.posix.normalize((manifest.entry ?? defaultEntry(manifest.kind)).replaceAll('\\', '/')).replace(/\/+$/, '').toLowerCase() : null;
  return (relative, name) => {
    const lower = name.toLowerCase(), next = (relative ? `${relative}/${name}` : name).toLowerCase();
    return GENERATED_ANYWHERE.has(lower) || isCoreCopyBackup(name) || !relative && (GENERATED_AT_ROOT.has(lower) || built && lower === 'dist')
      || lower.startsWith('.env') || /\.(?:log|pem|key|pfx|p12)$/i.test(name)
      || !!output && output !== '.' && next === output;
  };
}

async function copyProjectFolder(core: string, projects: string, p: Project, folder: string, manifest: Manifest, section: string, skip: (relative: string, name: string) => boolean, removeOnFailure = false, reserved?: (directory: string) => Promise<void>): Promise<string> {
  if (p.workingRoot) assertEditableProject(core, projects, p);
  const bundled = p.origin === 'bundled';
  const owner = bundled ? p.workingRoot ?? await fs.realpath(path.join(core, 'embedded')) : await fs.realpath(projects);
  const source = await containedPath(owner, path.relative(owner, await fs.realpath(p.dir)).split(path.sep).join('/'));
  const destination = path.join(projects, 'projects', section, folder);
  assertWritablePath(core, projects, destination);
  const errors = validateManifest(manifest, destination);
  if (errors.length) throw new HttpError(409, 'The portable project manifest is invalid', errors);
  // Bundled sources keep Copy's unlinked-only rule. A workspace source is only read, so its hard-linked files (left by
  // dedupe or checkout tools) copy as new files; symbolic links and junctions outside skipped folders still refuse.
  const sourcePath = async (relative: string) => {
    if (bundled) return projectPath(p, relative);
    try { return await containedPath(p.dir, relative); }
    catch { throw new HttpError(409, `Project source contains a linked or unsupported entry: ${relative}`); }
  };
  const sourceFile = async (relative: string) => {
    const file = await sourcePath(relative);
    if (!(await fs.lstat(file)).isFile()) throw new HttpError(409, `Project source entry is not a file: ${relative}`);
    return file;
  };
  const files: string[] = [];
  const scan = async (relative = '') => {
    for (const entry of await fs.readdir(path.join(source, relative), { withFileTypes: true })) {
      if (skip(relative, entry.name) || [MANIFEST, 'xrb-project.json'].includes(entry.name.toLowerCase()) && !relative) continue;
      const next = relative ? `${relative}/${entry.name}` : entry.name;
      if (privateSigningPath(next)) continue;
      if (p.manifest?.host?.recordHands && path.resolve(source, next) === path.resolve(source, p.manifest.host.recordHands)) continue;
      const file = await sourcePath(next), stat = await fs.lstat(file);
      if (stat.isFile() && (stat.nlink === 1 || !bundled)) files.push(next);
      else if (stat.isDirectory()) await scan(next);
      else throw new HttpError(409, `${bundled ? 'Bundled source' : 'Project source'} contains a linked or unsupported entry`);
    }
  };
  await scan(); // Validate everything before reserving any destination.
  if (manifest.icon && !files.includes(path.posix.normalize(manifest.icon))) delete manifest.icon;
  let packageText: string | undefined;
  let needsRuntime = false;
  const libraries = new Map<string, { source: string; files: string[]; declaration: any; folder: string }>();
  const portableDependencies = async (declaration: any, base: string) => {
    for (const group of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']) {
      for (const [name, locator] of Object.entries(declaration[group] ?? {})) {
        if (typeof locator !== 'string' || !locator.startsWith('workspace:')) continue;
        if (name === '@app/runtime') { needsRuntime = true; declaration[group][name] = `file:${base}runtime`; continue; }
        let library = libraries.get(name);
        if (!library) {
          for (const candidate of await discoverAll(p.workingRoot ?? path.join(core, 'embedded'))) {
            if (!candidate.manifest?.componentLibrary) continue;
            const pkg = JSON.parse(await fs.readFile(await projectFile(candidate, 'package.json'), 'utf8'));
            if (pkg.name !== name) continue;
            const tree = await buildInventory(candidate.dir, true);
            const folder = `libraries/${name.replace(/^@/, '').replaceAll('/', '-')}`;
            library = { source: candidate.dir, files: tree.files.filter(file => file.startsWith('src/')), declaration: pkg, folder };
            libraries.set(name, library);
            await portableDependencies(pkg, '../../');
            break;
          }
          if (!library) throw new HttpError(409, `Cannot copy undeclared app library ${name}`);
        }
        declaration[group][name] = `file:${base}${library.folder}`;
      }
    }
  };
  const packageFile = files.find(file => file.toLowerCase() === 'package.json');
  if (packageFile) {
    let declaration;
    try { declaration = JSON.parse(await fs.readFile(await sourceFile(packageFile), 'utf8')); }
    catch { throw new HttpError(409, 'Invalid project package declaration'); }
    if (!declaration || typeof declaration !== 'object' || Array.isArray(declaration)) throw new HttpError(409, 'Invalid project package declaration');
    declaration.name = folder;
    if (bundled) {
      delete declaration.publishConfig;
      declaration.private = true;
      await portableDependencies(declaration, './');
    }
    packageText = JSON.stringify(declaration, null, 2) + '\n';
  }
  assertWritablePath(core, projects, destination);
  await fs.mkdir(path.dirname(destination), { recursive: true });
  try { await fs.mkdir(destination); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw new HttpError(409, 'The destination already exists'); throw error; }
  // Copy leaves an interrupted, reserved folder for inspection; Duplicate removes the folder it reserved, which has no manifest yet.
  try {
  await reserved?.(destination);
  for (const relative of files) {
    const from = await sourceFile(relative), to = path.join(destination, relative);
    assertWritablePath(core, projects, to);
    await fs.mkdir(path.dirname(to), { recursive: true });
    if (relative === packageFile) await fs.writeFile(to, packageText!, { flag: 'wx' });
    else await fs.copyFile(from, to, constants.COPYFILE_EXCL);
  }
  if (needsRuntime) await copyAppRuntime(core, projects, path.join(destination, 'runtime'));
  for (const library of libraries.values()) {
    const target = path.join(destination, library.folder);
    assertWritablePath(core, projects, target); await fs.mkdir(target, { recursive: true });
    for (const relative of library.files) {
      const from = await projectFile({ ...p, dir: library.source }, relative), to = path.join(target, relative);
      assertWritablePath(core, projects, to); await fs.mkdir(path.dirname(to), { recursive: true }); await fs.copyFile(from, to, constants.COPYFILE_EXCL);
    }
    const { name, version, type, exports, dependencies, peerDependencies } = library.declaration;
    await fs.writeFile(path.join(target, 'package.json'), JSON.stringify({ name, version, type, exports, private: true, dependencies, peerDependencies }, null, 2) + '\n', { flag: 'wx' });
  }
  assertWritablePath(core, projects, path.join(destination, MANIFEST));
  await fs.writeFile(path.join(destination, MANIFEST), JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
  } catch (error) {
    if (removeOnFailure) await fs.rm(destination, { recursive: true, force: true });
    throw error;
  }
  return folder;
}
