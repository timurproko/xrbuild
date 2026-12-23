// One-time migration of test folders that older repository tests left in the system temp folder, before every test
// allocated below its managed run. Only folders named by a fixed reviewed table of literal prefixes (each proven in
// this repository's source at f65c6f0c, plus the historical `finalize-` fixture) followed by exactly six generated
// characters are candidates, and only when their content has the shape a test fixture leaves: no links, no KEEP
// marker, no private key material, no Git repository (except the finalize fixture's own signature), and nothing
// written recently. Everything else is named and left. A checked receipt records a completed pass.
import fs from 'node:fs/promises';
import path from 'node:path';
import { measureTestTree, removeTestTree } from './tree.mjs';

/** Literal prefixes passed to mkdtemp with the system temp parent in f65c6f0c (see temp-call-sites.md). */
export const LEGACY_PREFIXES = Object.freeze([
  'adjustment-layout-', 'adjustments-', 'adjustments-api-', 'adjustment-ui-', 'app-jsx-', 'app-manifest-', 'app-migration-', 'azure-version-',
  'cal-discovery-', 'controller-models-', 'controller-models-stage-', 'debug-native-', 'delivery-', 'desktop-archive-', 'desktop-online-',
  'desktop-package-', 'fetch-deps-', 'fetch-deps-default-', 'fetch-deps-repo-', 'fetch-deps-ws-', 'flat-package-', 'fresh-project-hands-', 'gates-',
  'hand-context-', 'hand-input-save-', 'hand-lease-cancel-', 'hand-lease-runner-', 'hand-policy-package-', 'hand-review-', 'hand-runtime-',
  'hands-app-', 'hands-delivery-', 'hand-session-select-', 'hands-http-', 'hands-native-ack-', 'hands-ordering-', 'hands-review-ui-', 'hands-state-',
  'hands-target-acks-', 'headset-identity-', 'headset-input-', 'headset-pipeline-', 'headset-stamp-', 'hosted-artifact-', 'host-start-cleanup-',
  'module-boundaries-', 'name-guard-', 'name-guard-vendored-', 'native-deps-', 'native-deps-plain-', 'panel-auto-live-', 'panel-auto-refresh-',
  'panel-auto-source-', 'panel-auto-target-', 'panel-cameras-', 'panel-empty-', 'panel-entry-', 'panel-freshness-', 'panel-host-', 'panel-hostbuild-',
  'panel-hostbuild-ws-', 'panel-layout-', 'panel-other-workspace-', 'panel-out-', 'panel-packager-', 'panel-packager-core-', 'panel-parallel-workspace-',
  'panel-projects-', 'panel-releases-', 'panel-repository-workspace-', 'panel-server-', 'panel-shortcut-', 'panel-split-integration-',
  'panel-split-projects-', 'panel-store-', 'panel-template-', 'panel-tool-failure-', 'panel-tool-shared-', 'panel-worktree-', 'payload-',
  'platform-target-', 'plugin-api-context-', 'plugin-api-paths-', 'raw-host-', 'run-decl-', 'sdk-icon-', 'setup-help-', 'target-access-long-directory-',
  'target-tools-', 'triage-', 'update-scope-', 'update-tools-', 'vendored-', 'vendored-staging-', 'workspace-pins-', 'workspace-resolution-',
  'worktree-', 'worktree-repo-', 'xrb-azure-', 'xrb-browser-build-', 'xrb-default-off-', 'xrb-default-update-', 'xrb-dev-home-',
  'xrb-disabled-fallback-', 'xrb-followup-', 'xrb-hidden-plugin-', 'xrb-host-locales-', 'xrb-mesh-input-', 'xrb-mesh-setup-', 'xrb-mesh-stale-',
  'xrb-packager-manager-', 'xrb-plugin-in-use-', 'xrb-plugin-manager-', 'xrb-post-processing-manager-', 'xrb-pub-', 'xrb-py-progress-', 'xrb-python-',
  'xrb-python-home-', 'xrb-python-runtime-', 'xrb-ws-', 'zip-long-path-',
  // Historical: tools/pr-automation/finalize.test.mjs at 8ab6265e (removed in c4071fb2); admitted only with its signature.
  'finalize-',
]);
const SUFFIX = /^[A-Za-z0-9_]{6}$/;
const PRIVATE = /\.(?:keystore|jks|pem|key|p12|pfx)$|secret|credential|password/i;
const KEEP = /^\.?keep$/i;
/**
 * The receipt stays out of `.xrb/maintenance`: the cleanup ledger must create that folder private itself, and a plain
 * mkdir there gave it inherited access (below a second NTFS drive's root, every signed-in user may modify it).
 */
export const RECEIPT = path.join('.xrb', 'state', 'test-temp-migration-v1.json');
/** Where earlier versions recorded a completed pass: still honoured, never written. */
export const LEGACY_RECEIPT = path.join('.xrb', 'maintenance', 'test-temp-migration-v1.json');
const FINALIZE_SPEC = 'A demo capability that the finalization test archives a change into.';

/** The longest table prefix that, with exactly six generated characters, makes up `name`; otherwise null. */
export function legacyPrefix(name) {
  let best = null;
  for (const prefix of LEGACY_PREFIXES) if (name.startsWith(prefix) && SUFFIX.test(name.slice(prefix.length)) && (!best || prefix.length > best.length)) best = prefix;
  return best;
}

/** The historical finalize fixture: a Git repository with exactly its synthetic OpenSpec demo files. */
async function finalizeSignature(dir) {
  try {
    const config = await fs.readFile(path.join(dir, 'openspec', 'config.yaml'), 'utf8');
    const spec = await fs.readFile(path.join(dir, 'openspec', 'specs', 'demo', 'spec.md'), 'utf8');
    return config.trim() === 'schema: spec-driven' && spec.includes(FINALIZE_SPEC) && (await fs.lstat(path.join(dir, '.git'))).isDirectory();
  } catch { return false; }
}

/** The reason a candidate's content is not a recognizable test fixture, or null. Never follows links. */
async function shapeProblem(dir, { allowGit, quietSince }) {
  const walk = async (target, depth) => {
    for (const entry of await fs.readdir(target, { withFileTypes: true })) {
      const file = path.join(target, entry.name);
      if (entry.isSymbolicLink()) return `contains a link (${path.relative(dir, file)})`;
      if (KEEP.test(entry.name)) return 'has a KEEP marker';
      if (entry.name === '.git' && !(allowGit && depth === 0)) return 'contains a Git repository';
      if (PRIVATE.test(entry.name)) return `contains private-looking material (${path.relative(dir, file)})`;
      const stat = await fs.lstat(file);
      if (stat.mtimeMs > quietSince) return 'was written recently (may still be in use)';
      if (entry.isDirectory()) { const nested = await walk(file, depth + 1); if (nested) return nested; }
      else if (!entry.isFile()) return `contains a special entry (${path.relative(dir, file)})`;
    }
    return null;
  };
  try { return await walk(dir, 0); } catch (error) { return `could not be inspected (${error.code ?? error.message})`; }
}

/**
 * Lists candidates in `tempRoot` (no other folder names are listed) and the named reason each refused one stays.
 * `quietMs`: anything modified more recently is left as possibly in use.
 */
export async function legacyTempCandidates(tempRoot, { now = Date.now(), quietMs = 15 * 60_000 } = {}) {
  const root = path.resolve(tempRoot);
  const candidates = [], refused = [];
  let entries;
  try { entries = await fs.readdir(root, { withFileTypes: true }); } catch (error) { if (error.code === 'ENOENT') return { root, candidates, refused }; throw error; }
  for (const entry of entries) {
    const prefix = legacyPrefix(entry.name);
    if (!prefix) continue;
    const dir = path.join(root, entry.name);
    if (entry.isSymbolicLink() || !entry.isDirectory()) { refused.push({ name: entry.name, reason: 'is a link or a file, not a fixture folder' }); continue; }
    const stat = await fs.lstat(dir);
    if (stat.mtimeMs > now - quietMs) { refused.push({ name: entry.name, reason: 'was written recently (may still be in use)' }); continue; }
    const historical = prefix === 'finalize-';
    if (historical && !await finalizeSignature(dir)) { refused.push({ name: entry.name, reason: 'does not have the historical finalize fixture signature' }); continue; }
    const problem = await shapeProblem(dir, { allowGit: historical, quietSince: now - quietMs });
    if (problem) { refused.push({ name: entry.name, reason: problem }); continue; }
    const size = await measureTestTree(dir);
    candidates.push({ name: entry.name, path: dir, prefix, bytes: size.bytes, files: size.files, identity: `${stat.dev}:${stat.ino}:${stat.birthtimeMs}` });
  }
  return { root, candidates, refused };
}

async function readReceipt(file) {
  try {
    const stat = await fs.lstat(file);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 1024 * 1024) return null;
    const value = JSON.parse(await fs.readFile(file, 'utf8'));
    return value?.purpose === 'xr-build-test-temp-migration' && value.version === 1 && value.status === 'complete' ? value : null;
  } catch { return null; }
}

/**
 * Runs the migration once. Refuses everything while a repository test is running (`testsActive`). Each candidate is
 * re-identified (same folder identity) before removal. The receipt is written only when every candidate was removed
 * and nothing was left for a transient reason; a completed receipt makes later calls no-ops.
 */
export async function migrateLegacyTestTemps({ tempRoot, home, testsActive = async () => false, now, quietMs } = {}) {
  if (!home) throw new Error('migrateLegacyTestTemps needs the selected XR Build home for its receipt');
  if (!tempRoot || !path.isAbsolute(tempRoot)) throw new Error('migrateLegacyTestTemps needs the absolute system temp folder captured before any test run changed it');
  const receiptFile = path.join(home, RECEIPT);
  for (const file of [receiptFile, path.join(home, LEGACY_RECEIPT)]) {
    const done = await readReceipt(file);
    if (done) return { status: 'already-complete', receipt: file, completed: done.completed, candidates: [], refused: [], removed: [], failed: [], removedBytes: 0 };
  }
  if (await testsActive()) return { status: 'refused', reason: 'a repository test run is active', receipt: receiptFile, candidates: [], refused: [], removed: [], failed: [], removedBytes: 0 };
  const listed = await legacyTempCandidates(tempRoot, { ...(now ? { now } : {}), ...(quietMs !== undefined ? { quietMs } : {}) });
  const removed = [], failed = [];
  for (const candidate of listed.candidates) {
    let stat;
    try { stat = await fs.lstat(candidate.path); } catch (error) { if (error.code === 'ENOENT') { removed.push({ ...candidate, removedBytes: 0 }); continue; } failed.push({ ...candidate, reason: error.code }); continue; }
    if (`${stat.dev}:${stat.ino}:${stat.birthtimeMs}` !== candidate.identity || stat.isSymbolicLink()) { failed.push({ ...candidate, reason: 'replaced since it was listed' }); continue; }
    const removal = await removeTestTree(candidate.path);
    if (removal.result === 'removed') removed.push({ ...candidate, removedBytes: removal.removedBytes });
    else failed.push({ ...candidate, reason: removal.errors.map(e => `${e.code} ${e.path}`).slice(0, 3).join('; '), removedBytes: removal.removedBytes });
  }
  const transient = listed.refused.filter(entry => /recently|could not be inspected/.test(entry.reason));
  const complete = !failed.length && !transient.length;
  const removedBytes = [...removed, ...failed].reduce((sum, entry) => sum + (entry.removedBytes ?? 0), 0);
  if (complete) {
    await fs.mkdir(path.dirname(receiptFile), { recursive: true });
    const temporary = `${receiptFile}.${process.pid}.tmp`;
    await fs.writeFile(temporary, JSON.stringify({ purpose: 'xr-build-test-temp-migration', version: 1, status: 'complete', completed: new Date().toISOString(), tempRoot: listed.root,
      removed: removed.map(entry => ({ name: entry.name, bytes: entry.removedBytes })), left: listed.refused }, null, 2), { flag: 'wx' });
    await fs.rename(temporary, receiptFile);
  }
  return { status: complete ? 'complete' : 'partial', receipt: receiptFile, root: listed.root, candidates: listed.candidates, refused: listed.refused, removed, failed, removedBytes };
}
