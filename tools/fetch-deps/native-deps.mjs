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
const VENDORED_MANIFEST = 'vendored.json';
// Variables that make Git use another repository than the folder it runs in; cleared so each folder answers for itself.
// Configuration passed through the environment (GIT_CONFIG_PARAMETERS, GIT_CONFIG_COUNT with GIT_CONFIG_KEY_n/VALUE_n,
// for example a safe.directory) is kept: dropping it can make Git refuse the checkout.
const REPOSITORY_SELECTORS = ['GIT_DIR', 'GIT_COMMON_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY',
  'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_NAMESPACE', 'GIT_CEILING_DIRECTORIES', 'GIT_DISCOVERY_ACROSS_FILESYSTEM'];
/** The environment Git runs with here: `env` without the repository-selecting variables. */
export function gitEnv(env = process.env) {
  return Object.fromEntries(Object.entries(env).filter(([key]) => !REPOSITORY_SELECTORS.includes(key.toUpperCase())));
}
function gitIn(cwd, args) {
  return execFileSync('git', args, { cwd, env: gitEnv(), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
}
/** The new name of a legacy third_party/ entry: the old download cache `.cache` becomes `.downloads`. */
const newName = (name) => (name === '.cache' ? '.downloads' : name);

/**
 * Paths under third_party/ that Git tracks, as `third_party/...` with forward slashes. Without a `.git` the folder is
 * not a checkout and only its README.md was ever ours. With a `.git` that Git cannot read, null: nothing is known.
 */
function trackedLegacyPaths(repo) {
  if (!fs.existsSync(path.join(repo, '.git'))) return [`${LEGACY}/README.md`];
  try {
    const out = gitIn(repo, ['ls-files', '-z', '--', LEGACY]);
    return out.split('\0').filter(Boolean);
  } catch {
    return null;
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
  const result = { moved: [], relinked: [], conflicts: [], failed: false };
  const legacy = path.join(repo, LEGACY);
  let entries;
  try { entries = fs.readdirSync(legacy, { withFileTypes: true }); } catch { return result; }
  entries = entries.filter((entry) => entry.name !== 'README.md');
  if (!entries.length) return result;
  // Committed upstream material (a folder with a manifest, tools/vendored) is never fetched output, whatever Git says.
  entries = entries.filter((entry) => !fs.existsSync(path.join(legacy, entry.name, VENDORED_MANIFEST)));
  if (!entries.length) return result;
  const tracked = trackedLegacyPaths(repo);
  if (!tracked) {
    warn(`Git could not list the tracked files of ${LEGACY}/ in ${repo}; nothing was moved. Fix the checkout (for example safe.directory) and run pnpm fetch-deps again.`);
    result.failed = true;
    return result;
  }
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
