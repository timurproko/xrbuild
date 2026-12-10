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
const same = (a, b) => process.platform === 'win32' ? path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase() : path.resolve(a) === path.resolve(b);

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
