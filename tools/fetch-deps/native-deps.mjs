// Where the core's fetched native dependencies live, and the one-time move out of the old third_party/ location.
// This is the only place the path is spelled in JavaScript; TypeScript callers import coreNativeDepsDir.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/** The core native dependency root of a checkout: `<repo>/.cache/native-deps` (git-ignored). */
export function coreNativeDepsDir(repo) {
  return path.join(repo, '.cache', 'native-deps');
}

/** The fetch-deps download cache inside the core native dependency root. */
export function coreDownloadsDir(repo) {
  return path.join(coreNativeDepsDir(repo), '.downloads');
}

const LEGACY = 'third_party';
// Variables that make Git use another repository than the folder it runs in; cleared so each folder answers for itself.
const REPOSITORY_SELECTORS = ['GIT_DIR', 'GIT_COMMON_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY',
  'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_NAMESPACE', 'GIT_CEILING_DIRECTORIES', 'GIT_DISCOVERY_ACROSS_FILESYSTEM',
  'GIT_CONFIG', 'GIT_CONFIG_PARAMETERS', 'GIT_CONFIG_COUNT'];
/** Git in `cwd` with the repository-selecting variables (and indexed GIT_CONFIG_KEY_n/VALUE_n entries) cleared. */
function gitIn(cwd, args) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => {
    const name = key.toUpperCase();
    return !REPOSITORY_SELECTORS.includes(name) && !/^GIT_CONFIG_(?:KEY|VALUE)_\d+$/.test(name);
  }));
  return execFileSync('git', args, { cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
}
/** The new name of a legacy third_party/ entry: the old download cache `.cache` becomes `.downloads`. */
const newName = (name) => (name === '.cache' ? '.downloads' : name);

/** Paths under third_party/ that Git tracks, as `third_party/...` with forward slashes. */
function trackedLegacyPaths(repo) {
  try {
    const out = gitIn(repo, ['ls-files', '-z', '--', LEGACY]);
    return out.split('\0').filter(Boolean);
  } catch {
    // Not a Git checkout: only the folder's README.md was ever ours.
    return [`${LEGACY}/README.md`];
  }
}

const plainTarget = (link) => fs.readlinkSync(link).replace(/^\\\\\?\\/, '');

/**
 * Moves each untracked entry of `<repo>/third_party/` (other than README.md) into `.cache/native-deps/`, renaming on
 * the same volume so nothing is downloaded again. A link (an old task worktree's junction) is recreated under the
 * new root, pointing at the linked checkout's new location. When an entry exists in both places nothing changes and a
 * warning names both. Nothing is ever deleted and tracked paths are never touched.
 */
export function migrateLegacyNativeDeps(repo, { log = console.log, warn = console.warn, depth = 0 } = {}) {
  const result = { moved: [], relinked: [], conflicts: [] };
  const legacy = path.join(repo, LEGACY);
  let entries;
  try { entries = fs.readdirSync(legacy, { withFileTypes: true }); } catch { return result; }
  entries = entries.filter((entry) => entry.name !== 'README.md');
  if (!entries.length) return result;
  const tracked = trackedLegacyPaths(repo);
  const root = coreNativeDepsDir(repo);
  for (const entry of entries) {
    const prefix = `${LEGACY}/${entry.name}`;
    if (tracked.some((file) => file === prefix || file.startsWith(`${prefix}/`))) continue;
    const from = path.join(legacy, entry.name), name = newName(entry.name), to = path.join(root, name);
    const shown = { from: `${LEGACY}/${entry.name}`, to: `.cache/native-deps/${name}` };
    if (fs.existsSync(to) || isLink(to)) {
      warn(`${shown.from} and ${shown.to} both exist; nothing was moved. Keep one of them: fetched dependencies now live in .cache/native-deps/`);
      result.conflicts.push(entry.name);
      continue;
    }
    fs.mkdirSync(root, { recursive: true });
    if (entry.isSymbolicLink()) {
      const target = relinkTarget(repo, plainTarget(from), { log, warn, depth });
      fs.symlinkSync(target, to, fs.statSync(target, { throwIfNoEntry: false })?.isFile() ? 'file' : 'junction');
      // Removes the old link itself, never what it points to.
      try { fs.unlinkSync(from); } catch { fs.rmdirSync(from); }
      log(`relinked ${shown.from} as ${shown.to}: fetched dependencies no longer live in third_party/`);
      result.relinked.push(entry.name);
      continue;
    }
    fs.renameSync(from, to);
    log(`moved ${shown.from} to ${shown.to}: fetched dependencies no longer live in third_party/`);
    result.moved.push(entry.name);
  }
  return result;
}

function isLink(file) {
  try { return fs.lstatSync(file).isSymbolicLink(); } catch { return false; }
}

/** The real path of a checkout's shared Git folder, or null when it is not a Git checkout. */
function gitCommonDir(dir) {
  try {
    const out = gitIn(dir, ['rev-parse', '--git-common-dir']).trim();
    return fs.realpathSync.native(path.resolve(dir, out)).toLowerCase();
  } catch { return null; }
}

/** A checkout of this same repository (another worktree of it, or the primary checkout), never any other folder. */
function sameRepository(repo, checkout) {
  const own = gitCommonDir(repo);
  if (!own || !fs.existsSync(path.join(checkout, '.git'))) return false;
  return gitCommonDir(checkout) === own;
}

/**
 * Where a recreated link points. A target `<checkout>/third_party/<name>` in a checkout of this same repository moves
 * with that checkout's migration; any other target (a private workspace's third_party/, any other folder) is linked as
 * it is and nothing there is touched.
 */
function relinkTarget(repo, target, { log, warn, depth }) {
  const parent = path.dirname(target);
  if (path.basename(parent).toLowerCase() !== LEGACY) return target;
  const checkout = path.dirname(parent);
  if (!sameRepository(repo, checkout)) return target;
  if (depth === 0) migrateLegacyNativeDeps(checkout, { log, warn, depth: 1 });
  const moved = path.join(coreNativeDepsDir(checkout), newName(path.basename(target)));
  return fs.existsSync(moved) ? moved : target;
}
