// The project list's sections, arranged by the developer (create, rename, delete, drag projects
// between them). Sections are folders: projects/<section>/<project> in the workspace; projects in no
// section are in projects/unsorted/ and show under "Unsorted". xrb-panel.json in the workspace keeps only
// what folders cannot: the order of sections and projects, colours, and where archived projects came from.
import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { HttpError } from './http.ts';
import { canonicalFuturePath } from './plugin-artifacts.ts';
import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isPlatformTabSurface, platformSlotsFor, type PlatformTabSurface } from '../ui/shared/models/platform-order.ts';
import { heldByAnotherProgram, retryHeldRename } from './held-rename.ts';
import { ARCHIVE, discoverProjects, liveFolderRefusal, liveId, moveProject, MoveRefused, PROJECTS, removeIfEmpty, replaceFile, sectionFolders, sectionNameProblem, UNSORTED, type Project } from './projects.ts';

export const LAYOUT_FILE = 'xrb-panel.json';

export interface Section {
  name: string;
  /** project ids (folder names) in display order */
  items: string[];
  /** set by the UI on a rename: the section's previous name (its folder is renamed, with everything in it) */
  from?: string;
}

/** Stripe colours a project can be given from the list's right-click menu. */
export const COLORS = ['blue', 'green', 'amber', 'red', 'purple', 'teal', 'grey'] as const;

export interface Layout {
  /** the section folders except Unsorted, in display order */
  sections: Section[];
  /** project id (live form) -> one of COLORS; projects without one keep their kind's colour */
  colors?: Record<string, string>;
  /** archived project id (live form) -> the section it was archived from */
  archivedFrom?: Record<string, string>;
  /** Legacy choice arrays and shared positions supply the existing order until a tab is dragged. */
  platformOrder?: string[];
  platformOrders?: Partial<Record<'run' | 'build' | 'publish', string[]>>;
  platformSlots?: string[];
  platformTabOrders?: Partial<Record<PlatformTabSurface, string[]>>;
  /** Source-scoped logical placement; installed folders never move. */
  embedded?: Record<string, { section: string; archived: boolean }>;
  revision?: string;
}

/** Checks a layout from the UI; returns the problem or null. */
export function validateLayout(l: unknown): string | null {
  if (!l || typeof l !== 'object' || !Array.isArray((l as Layout).sections)) return 'layout must have a sections list';
  const names = new Set<string>();
  const seen = new Set<string>();
  for (const s of (l as Layout).sections) {
    if (!s || typeof s.name !== 'string' || !s.name.trim()) return 'every section needs a name';
    if (s.name.length > 60) return `section name "${s.name.slice(0, 20)}…" is too long`;
    const problem = sectionNameProblem(s.name.trim());
    if (problem) return problem;
    const key = s.name.trim().toLowerCase();
    if (names.has(key)) return `there are two sections named "${s.name.trim()}"`;
    names.add(key);
    if (!Array.isArray(s.items) || s.items.some((i) => typeof i !== 'string')) return `section "${s.name}" has a bad item list`;
    if (s.from !== undefined && (typeof s.from !== 'string' || !s.from.trim())) return `section "${s.name}" has a bad previous name`;
    for (const i of s.items) {
      if (seen.has(i)) return `${i} is in two sections`;
      seen.add(i);
    }
  }
  const order = (l as Layout).platformOrder;
  if (order !== undefined && (!Array.isArray(order) || order.some((v) => typeof v !== 'string' || v.length > 80))) return 'platformOrder must be a list of platform choices';
  const orders = (l as Layout).platformOrders;
  if (orders !== undefined && (!orders || typeof orders !== 'object' || Array.isArray(orders)
    || Object.entries(orders).some(([surface, order]) => !['run', 'build', 'publish'].includes(surface) || !validPlatformOrder(order)))) return 'platformOrders must contain valid surface orders';
  if ((l as Layout).platformSlots !== undefined && !validPlatformSlots((l as Layout).platformSlots)) return 'platformSlots must be unique slot identities';
  const tabOrders = (l as Layout).platformTabOrders;
  if (tabOrders !== undefined && (!tabOrders || typeof tabOrders !== 'object' || Array.isArray(tabOrders)
    || Object.entries(tabOrders).some(([surface, order]) => !isPlatformTabSurface(surface) || !validPlatformOrder(order)))) return 'platformTabOrders must contain valid Run or Build orders';
  const colors = (l as Layout).colors;
  if (colors !== undefined) {
    if (!colors || typeof colors !== 'object' || Array.isArray(colors)) return 'colors must be an object';
    for (const [id, c] of Object.entries(colors)) if (!(COLORS as readonly string[]).includes(c)) return `unknown colour "${c}" for ${id}`;
  }
  return null;
}

const validPlatformOrder = (order: unknown): order is string[] => Array.isArray(order) && order.length <= 128 && new Set(order).size === order.length
  && order.every(value => typeof value === 'string' && value.length <= 80 && /^(?:host|webxr):[a-z0-9-]*$/.test(value));

const validPlatformSlots = (slots: unknown): slots is string[] => Array.isArray(slots) && slots.length <= 128 && new Set(slots).size === slots.length
  && slots.every(slot => typeof slot === 'string' && slot.length <= 80 && /^[a-z0-9][a-z0-9._:-]*$/.test(slot));

export async function readSavedLayout(ws: string): Promise<Layout> {
  try {
    const file = path.join(ws, LAYOUT_FILE), stat = await fs.lstat(file);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1 || stat.size > 1024 * 1024) throw new Error('Unsafe layout file');
    const l = JSON.parse((await fs.readFile(file, 'utf8')).replace(/^﻿/, '')) as Layout;
    if (validateLayout(l)) throw new Error('Invalid layout');
    if (l.archivedFrom !== undefined && (!l.archivedFrom || typeof l.archivedFrom !== 'object' || Array.isArray(l.archivedFrom)
      || Object.values(l.archivedFrom).some(section => typeof section !== 'string' || section !== UNSORTED && sectionNameProblem(section)))) throw new Error('Invalid archive origins');
    if (l.embedded !== undefined && (!l.embedded || Array.isArray(l.embedded) || typeof l.embedded !== 'object'
      || Object.entries(l.embedded).some(([key, value]) => !/^[a-f0-9]{24}$/.test(key) || !value || typeof value.archived !== 'boolean'
        || typeof value.section !== 'string' || value.section !== UNSORTED && sectionNameProblem(value.section)))) throw new Error('Invalid embedded placement');
    return { ...l, colors: { ...(l.colors ?? {}) }, archivedFrom: { ...(l.archivedFrom ?? {}) } };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw new HttpError(409, `Project layout is invalid or linked; review ${path.join(ws, LAYOUT_FILE)}`);
    return { sections: [], colors: {}, archivedFrom: {} };
  }
}
const readSaved = readSavedLayout;
const revisionOf = (l: Layout) => createHash('sha256').update(JSON.stringify({ ...l, revision: undefined })).digest('hex');
export const embeddedPlacementKey = (p: Project) => {
  const source = canonicalFuturePath(p.productDir ?? p.dir);
  return createHash('sha256').update(`${path.dirname(path.dirname(path.dirname(source)))}\0${path.basename(source)}`).digest('hex').slice(0, 24);
};
export function withEmbeddedPlacement(p: Project, saved: Layout): Project {
  const placement = saved.embedded?.[embeddedPlacementKey(p)];
  const archived = placement?.archived ?? p.section === null;
  return { ...p, key: liveId(p.key ?? p.id), id: `${archived ? 'bundled:archive/' : 'bundled:'}${liveId(p.id).replace(/^bundled:/, '')}`,
    section: archived ? null : placement?.section ?? p.section, organizationRevision: revisionOf(saved) };
}
async function withLayoutWrite<T>(ws: string, expected: string | undefined, work: () => Promise<T>): Promise<T> {
  // Serialize cooperating processes; never remove a foreign/stale lock.
  await fs.mkdir(ws, { recursive: true });
  const file = path.join(ws, '.xrb-layout.lock');
  const lock = await fs.open(file, 'wx').catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'EEXIST') throw new HttpError(409, 'Project organization is being saved; verify the previous writer before recovery'); throw error;
  });
  try {
    await lock.writeFile(JSON.stringify({ pid: process.pid, started: new Date().toISOString() }));
    if (expected !== undefined && expected !== revisionOf(await readSaved(ws))) throw new HttpError(409, 'Project organization changed; reload before saving');
    return await work();
  } finally { await lock.close(); await fs.unlink(file); }
}

async function save(ws: string, l: Layout): Promise<void> {
  const order = l.platformSlots !== undefined ? { platformSlots: l.platformSlots } : {
    ...(l.platformOrder?.length ? { platformOrder: l.platformOrder } : {}),
    ...(l.platformOrders && Object.keys(l.platformOrders).length ? { platformOrders: l.platformOrders } : {}),
  };
  const clean: Layout = { sections: l.sections.map((s) => ({ name: s.name.trim(), items: s.items })), colors: l.colors ?? {}, archivedFrom: l.archivedFrom ?? {}, ...order,
    ...(l.platformTabOrders ? { platformTabOrders: l.platformTabOrders } : {}), ...(l.embedded ? { embedded: l.embedded } : {}) };
  const file = path.join(ws, LAYOUT_FILE), temp = `${file}.${randomUUID()}.tmp`;
  const handle = await fs.open(temp, 'wx', 0o600);
  try {
    try { await handle.writeFile(JSON.stringify(clean, null, 2) + '\n'); await handle.sync(); }
    finally { await handle.close(); }
    await replaceFile(temp, file);
  } finally { await fs.unlink(temp).catch((error: NodeJS.ErrnoException) => { if (error.code !== 'ENOENT') throw error; }); }
}

/** Orders `names` like `order` (known ones first, in that order), the rest alphabetically after them. */
function ordered(names: string[], order: string[]): string[] {
  const rank = new Map(order.map((n, i) => [n.toLowerCase(), i]));
  return [...names].sort((a, b) => (rank.get(a.toLowerCase()) ?? 1e9) - (rank.get(b.toLowerCase()) ?? 1e9) || a.localeCompare(b));
}

/**
 * The layout as the folders are: one section per section folder (Unsorted excluded: its projects show as
 * "Unsorted"), with the saved order of sections and projects, colours and archive origins.
 */
export async function readLayout(ws: string, live: Project[]): Promise<Layout> {
  const saved = await readSaved(ws);
  const occupied = new Set(live.map((project) => project.section?.toLowerCase()).filter((name): name is string => !!name));
  const savedNames = new Set(saved.sections.map((section) => section.name.toLowerCase()));
  const folders = (await sectionFolders(ws)).filter((folder) => folder.toLowerCase() !== UNSORTED
    && (occupied.has(folder.toLowerCase()) || savedNames.has(folder.toLowerCase())));
  // Section identity is case-insensitive across origins, just like saved layout validation.
  // Keep the first folder spelling for display without renaming anything during discovery.
  const names = new Map<string, string>();
  for (const name of [...folders, ...live.filter(p => p.origin === 'bundled' && p.section).map(p => p.section!)]) {
    const key = name.toLowerCase();
    if (key !== UNSORTED && !names.has(key)) names.set(key, name);
  }
  const sections = ordered([...names.values()], saved.sections.map((s) => s.name)).map((name) => {
    const items = live.filter((p) => p.section?.toLowerCase() === name.toLowerCase()).map((p) => p.id);
    const savedItems = saved.sections.find((s) => s.name.toLowerCase() === name.toLowerCase())?.items ?? [];
    return { name, items: ordered(items, savedItems) };
  });
  return { sections, colors: saved.colors, archivedFrom: saved.archivedFrom, platformOrder: saved.platformOrder, platformOrders: saved.platformOrders,
    platformSlots: saved.platformSlots, platformTabOrders: saved.platformTabOrders, embedded: saved.embedded, revision: revisionOf(saved) };
}

/** Small authoritative snapshot: no project discovery or project-description work. */
export async function readPlatformSlots(ws: string) {
  const saved = await readSaved(ws);
  return { platformSlots: platformSlotsFor(saved), platformTabOrders: saved.platformTabOrders ?? {}, revision: revisionOf(saved) };
}

export async function savePlatformSlots(ws: string, revision: unknown, surface: unknown, order: unknown) {
  if (typeof revision !== 'string' || !/^[a-f0-9]{64}$/.test(revision)) throw new HttpError(400, 'The current project layout revision is required');
  if (!isPlatformTabSurface(surface)) throw new HttpError(400, 'Platform tab order must belong to Run or Build');
  if (!validPlatformOrder(order)) throw new HttpError(400, 'Platform tab order must contain unique platform choices');
  return withLayoutWrite(ws, revision, async () => {
    const saved = await readSaved(ws);
    await save(ws, { ...saved, platformTabOrders: { ...saved.platformTabOrders, [surface]: order } });
    return readPlatformSlots(ws);
  });
}

/**
 * Applies a layout from the UI to the folders: renames the folder of a renamed section (`from`), creates new
 * section folders, moves each live project into the folder of the section that lists it (Unsorted when none
 * does), and removes the folders of deleted sections (left-over files go to the Recycle Bin). Then saves the
 * order and colours.
 */
export async function applyLayout(ws: string, l: Layout, live: Project[], recycle: (dir: string) => Promise<void> = recycleFolder): Promise<void> {
  return withLayoutWrite(ws, l.revision, () => applyLayoutUnlocked(ws, l, live, recycle));
}
async function applyLayoutUnlocked(ws: string, l: Layout, live: Project[], recycle: (dir: string) => Promise<void>): Promise<void> {
  const saved = await readSaved(ws);
  // Section folders are lower case: a name with capitals is saved lower case, and its folder renamed to match.
  l = { ...l, sections: l.sections.map((s) => {
    const name = s.name.trim().toLowerCase();
    return name === s.name.trim() ? s : { ...s, name, from: s.from ?? s.name.trim() };
  }) };
  // A section that held projects disappears when this layout moves all of them elsewhere. A deliberately created
  // empty section has no occupied source and remains available as a drop target.
  const occupiedBefore = new Set(live.map((project) => project.section?.toLowerCase()).filter((name): name is string => !!name));
  l.sections = l.sections.filter((section) => section.items.length > 0
    || !occupiedBefore.has((section.from ?? section.name).trim().toLowerCase()));
  // Reject conflicts before any mixed-origin folder or metadata changes.
  const wanted = new Map(l.sections.flatMap(section => section.items.map(id => [id, section.name] as const)));
  for (const p of live.filter(project => project.origin !== 'bundled')) {
    const target = path.join(ws, PROJECTS, wanted.get(p.id) ?? UNSORTED, path.basename(p.dir));
    if (existsSync(target) && canonicalFuturePath(target) !== canonicalFuturePath(p.dir)) throw new MoveRefused(`destination already exists: ${target}`);
    // A live delivery folder keeps its path: neither a move to another section nor a rename of its section.
    const renamed = l.sections.some(section => section.from && section.from.trim() !== section.name && section.from.trim().toLowerCase() === p.section?.toLowerCase());
    const refusal = renamed || canonicalFuturePath(target) !== canonicalFuturePath(p.dir) ? await liveFolderRefusal(p) : null;
    if (refusal) throw new MoveRefused(refusal);
  }
  // A rename moves the whole folder (projects and any other files in it), unless the new name's folder exists.
  let renamed = false;
  for (const s of l.sections) {
    const from = s.from?.trim();
    if (!from || from === s.name.trim()) continue;
    const src = path.join(ws, PROJECTS, from);
    const dst = path.join(ws, PROJECTS, s.name.trim());
    const caseOnly = from.toLowerCase() === s.name.trim().toLowerCase();
    if (!existsSync(src) || (!caseOnly && existsSync(dst))) continue;
    try { await retryHeldRename(src, dst); }
    catch (error) {
      // Still held after the bounded retry, such as by a terminal, editor or dev server open in the folder; the folder
      // is left where it was and the layout is not saved.
      if (!heldByAnotherProgram(error)) throw error;
      throw new MoveRefused(`Another program is using the ${from} section folder (a dev server, terminal or editor). Close it and try again.`);
    }
    renamed = true;
  }
  if (renamed) live = [...await discoverProjects(ws), ...live.filter(p => p.origin === 'bundled')];
  const sectionOf = new Map<string, string>();
  for (const s of l.sections) for (const id of s.items) sectionOf.set(id, s.name.trim());
  for (const s of l.sections) {
    const dir = path.join(ws, PROJECTS, s.name.trim());
    await fs.mkdir(dir, { recursive: true });
    // An empty section folder stays in git only with a file in it.
    if (!(await fs.readdir(dir)).length) await fs.writeFile(path.join(dir, '.gitkeep'), '');
  }
  const embedded = { ...saved.embedded };
  for (const p of live) {
    const want = sectionOf.get(p.id) ?? UNSORTED;
    if (p.origin === 'bundled') embedded[embeddedPlacementKey(p)] = { section: want, archived: false };
    else if (p.section?.toLowerCase() !== want.toLowerCase()) await moveProject(ws, p, want);
  }
  const keep = new Set([...l.sections.map((s) => s.name.trim().toLowerCase()), UNSORTED.toLowerCase()]);
  for (const f of await sectionFolders(ws)) {
    if (keep.has(f.toLowerCase())) continue;
    // A deleted section: its projects moved to Unsorted above; other files in it (a README) go to the Recycle Bin.
    const dir = path.join(ws, PROJECTS, f);
    await removeIfEmpty(dir);
    if (existsSync(dir)) await recycle(dir);
  }
  await removeIfEmpty(path.join(ws, PROJECTS, UNSORTED));
  await save(ws, { ...saved, sections: l.sections, colors: l.colors ?? saved.colors, platformOrder: l.platformOrder ?? saved.platformOrder,
    platformOrders: l.platformOrders ?? saved.platformOrders, platformSlots: l.platformSlots ?? saved.platformSlots, embedded });
}

/** Archives a live project into projects/archive/, remembering its section for unarchive. */
export async function archiveProject(ws: string, p: Project, others: Project[] = []): Promise<string> {
  return withLayoutWrite(ws, p.organizationRevision, async () => {
    const to = p.origin === 'bundled' ? p.dir : await moveProject(ws, p, ARCHIVE);
    const saved = await readSaved(ws);
    for (const other of others.filter(item => item.origin === 'bundled' && item.section !== null))
      (saved.embedded ??= {})[embeddedPlacementKey(other)] = { section: other.section!, archived: false };
    if (p.origin === 'bundled') (saved.embedded ??= {})[embeddedPlacementKey(p)] = { section: p.section ?? UNSORTED, archived: true };
    saved.archivedFrom = { ...saved.archivedFrom, [p.id]: p.section ?? UNSORTED };
    await pruneEmptySection(ws, p.section, saved);
    await save(ws, saved);
    return to;
  });
}

async function pruneEmptySection(ws: string, section: string | null, saved: Layout): Promise<boolean> {
  if (!section || section.toLowerCase() === UNSORTED.toLowerCase() || section.toLowerCase() === ARCHIVE) return false;
  if ((await discoverProjects(ws)).some((project) => project.section?.toLowerCase() === section.toLowerCase())
    || Object.values(saved.embedded ?? {}).some(placement => !placement.archived && placement.section.toLowerCase() === section.toLowerCase())) return false;
  const dir = path.join(ws, PROJECTS, section);
  await removeIfEmpty(dir);
  if (existsSync(dir)) return false;
  const before = saved.sections.length;
  saved.sections = saved.sections.filter((item) => item.name.toLowerCase() !== section.toLowerCase());
  return saved.sections.length !== before;
}

/** Removes saved layout state after an external lifecycle action deleted a section's final project. */
export async function removeEmptyProjectSection(ws: string, section: string | null, others: Project[] = []): Promise<boolean> {
  if (section && others.some(p => p.section?.toLowerCase() === section.toLowerCase())) return false;
  return withLayoutWrite(ws, undefined, async () => {
    const saved = await readSaved(ws);
    const removed = await pruneEmptySection(ws, section, saved);
    if (removed) await save(ws, saved);
    return removed;
  });
}

/** Moves an archived project back into the section it came from (Unsorted when that is gone or unknown). */
export async function unarchiveProject(ws: string, p: Project): Promise<string> {
  return withLayoutWrite(ws, p.organizationRevision, async () => {
    const id = liveId(p.id);
    const saved = await readSaved(ws);
    const from = saved.archivedFrom?.[id];
    const sections = [...new Set([...await sectionFolders(ws), ...saved.sections.map(section => section.name)])];
    // Matched without case: a section's folder may have been renamed to lower case since the project was archived.
    const back = from ? sections.find((s) => s.toLowerCase() === from.toLowerCase()) : undefined;
    const to = p.origin === 'bundled' ? p.dir : await moveProject(ws, p, back ?? UNSORTED);
    if (p.origin === 'bundled') (saved.embedded ??= {})[embeddedPlacementKey(p)] = { section: back ?? UNSORTED, archived: false };
    delete saved.archivedFrom?.[id];
    await save(ws, saved);
    return to;
  });
}

/** Moves a folder to the Recycle Bin (recycle.ps1), so a deleted section's leftover files can be restored. */
export function recycleFolder(dir: string): Promise<void> {
  const script = path.join(path.dirname(fileURLToPath(import.meta.url)), 'recycle.ps1');
  return new Promise((resolve, reject) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, '-Path', dir],
      { windowsHide: true }, (err, _out, stderr) => (err ? reject(new Error(`could not move ${path.basename(dir)} to the Recycle Bin: ${stderr.trim() || err.message}`)) : resolve()));
  });
}
