// Read-only launch selection, also usable by shortcut bootstrap before dependencies or TypeScript are loaded.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';

export function mainCheckoutOf(dir) {
  try {
    const dotGit = path.join(dir, '.git');
    if (!fs.statSync(dotGit).isFile()) return undefined;
    const gitdir = /^gitdir:\s*(.+)$/m.exec(fs.readFileSync(dotGit, 'utf8'))?.[1]?.trim();
    if (!gitdir) return undefined;
    const own = path.resolve(dir, gitdir);
    const common = path.resolve(own, fs.readFileSync(path.join(own, 'commondir'), 'utf8').trim());
    return path.basename(common) === '.git' ? path.dirname(common) : undefined;
  } catch { return undefined; }
}

export function defaultDevSnapshotRoot(core, home = os.homedir()) {
  const resolved = path.resolve(core);
  const id = createHash('sha256').update(process.platform === 'win32' ? resolved.toLowerCase() : resolved).digest('hex').slice(0, 8);
  return path.join(home, '.xrbuild-dev', `${path.basename(resolved)}-${id}`);
}

const privateWorkspace = dir => fs.existsSync(path.join(dir, '.git'));
const fold = name => process.platform === 'win32' ? name.toLowerCase() : name;
export const sameName = (a, b) => fold(a) === fold(b);
const same = (a, b) => sameName(path.resolve(a), path.resolve(b));
export const CURRENT_SUFFIX = '.current.json';
export const GENERATION = /^(.*)\.g-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
export const LEGACY_BACKUP = /^(.*)\.backup-\d+-[0-9a-f]{8}$/;

export function snapshotMember(group, name) {
  if (!name || name === '.' || name === '..' || /[\\/:\0]/.test(name)) return null;
  if (sameName(name, group)) return 'legacy';
  const generation = GENERATION.exec(name), backup = LEGACY_BACKUP.exec(name);
  return generation && sameName(generation[1], group) ? 'generation' : backup && sameName(backup[1], group) ? 'backup' : null;
}

export function recoveryCopy(value, group, current) {
  if (value === undefined) return undefined;
  if (!value || typeof value.name !== 'string' || !snapshotMember(group, value.name) || sameName(value.name, current) || typeof value.invocation !== 'string' || !value.invocation)
    throw new Error('Invalid development snapshot recovery record');
  return { name: value.name, invocation: value.invocation };
}

const stat = file => { try { return fs.lstatSync(file, { bigint:true }); } catch (error) { if (error.code === 'ENOENT') return null; throw error; } };
function plainParents(directory) {
  const absolute = path.resolve(directory), volume = path.parse(absolute).root;
  let current = volume;
  for (const part of absolute.slice(volume.length).split(path.sep).filter(Boolean)) {
    current = path.join(current, part);
    const found = stat(current);
    if (!found) return false;
    if (!found.isDirectory() || found.isSymbolicLink()) throw Error(`Development snapshot path is not a plain directory: ${current}`);
  }
  return true;
}

/** Small, read-only and dependency-free: a missing record is different from an unsafe one. */
export function readLayoutRecord(file) {
  if (!plainParents(path.dirname(file))) return null;
  const before = stat(file);
  if (!before) return null;
  if (!before.isFile() || before.isSymbolicLink() || before.nlink !== 1n || before.size > 65536n) throw Error(`Unsafe development snapshot metadata: ${file}`);
  const input = fs.openSync(file, 'r');
  try {
    const unchanged = value => value?.isFile() && value.nlink === 1n && value.dev === before.dev && value.ino === before.ino && value.size === before.size && value.mtimeNs === before.mtimeNs && value.ctimeNs === before.ctimeNs;
    if (!unchanged(fs.fstatSync(input, { bigint:true }))) throw Error(`Development snapshot metadata changed: ${file}`);
    const bytes = Buffer.alloc(Number(before.size) + 1);
    let at = 0;
    while (at < bytes.length) { const n = fs.readSync(input, bytes, at, bytes.length - at); if (!n) break; at += n; }
    if (at !== Number(before.size) || !unchanged(stat(file)) || !unchanged(fs.fstatSync(input, { bigint:true }))) throw Error(`Development snapshot metadata changed: ${file}`);
    const value = JSON.parse(bytes.toString('utf8', 0, at));
    if (!value || typeof value !== 'object' || value.version !== 1) throw Error(`Unsupported development snapshot metadata: ${file}`);
    return value;
  } finally { fs.closeSync(input); }
}

export function readSnapshotSelection(root) {
  const record = readLayoutRecord(`${root}${CURRENT_SUFFIX}`);
  if (!record) return null;
  const group = path.basename(root), current = record.current;
  if (typeof current !== 'string' || !['legacy', 'generation'].includes(snapshotMember(group, current))) throw Error(`Invalid development snapshot selection: ${root}${CURRENT_SUFFIX}`);
  const backup = recoveryCopy(record.backup, group, current);
  return { version: 1, current, ...(backup ? { backup } : {}) };
}

/** Resolve at observation time, not when constructing the shortcut target before the first publication. */
export function selectedDevWorkspace(root) {
  const selection = readSnapshotSelection(root);
  const workspace = path.join(path.dirname(root), selection?.current ?? path.basename(root), 'workspace');
  return plainParents(workspace) ? workspace : null;
}

/** Explicit CLI source wins, then configured source, then the main checkout's private workspace. Never writes. */
export function devWorkspaceSource(core, { source, env = process.env } = {}) {
  const configured = source || env.XRB_DEV_SOURCE;
  if (configured) return path.resolve(core, configured);
  const main = mainCheckoutOf(core), inherited = main && path.join(main, '.xrbuild');
  if (inherited && privateWorkspace(inherited)) return inherited;
  const own = path.join(core, '.xrbuild');
  if (privateWorkspace(own)) return own;
  throw Error('No development workspace source. Set XRB_DEV_SOURCE=<existing-workspace> or pass --from=<existing-workspace>; nothing was copied or shared.');
}

/** Fresh repository-mode entry points delegate to the one snapshot launcher, not to the writable main workspace. */
export function automaticDevLaunch(core, args = [], env = process.env) {
  if (env.XRB_DEV_SNAPSHOT || args.includes('--auto-workspace') || args.some(a => /^--shortcut-launch=(user|auto)$/.test(a))) return null;
  const workspaces = args.filter(a => a.startsWith('--workspace='));
  if (workspaces.length !== 1 || !workspaces[0].slice(12)) return null;
  const workspace = path.resolve(core, workspaces[0].slice(12)), own = path.join(core, '.xrbuild');
  const root = defaultDevSnapshotRoot(core), snapshot = path.join(root, 'workspace');
  if (!same(workspace, own) && !same(workspace, snapshot) || privateWorkspace(own)) return null;
  const projects = args.filter(a => a.startsWith('--projects='));
  if (projects.length > 1 || projects.some(a => !same(path.resolve(core, a.slice(11)), workspace)))
    throw Error('Automatic development snapshots require projects in the copied workspace; use the development launcher or an explicit independent workspace.');
  const port = Number(env.XRB_PANEL_PORT || 5192);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('XRB_PANEL_PORT must be an integer from 1 to 65535');
  return { source: devWorkspaceSource(core, { env }), root, workspace: snapshot, port };
}
