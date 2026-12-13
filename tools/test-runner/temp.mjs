// The one temporary-directory helper for repository tests. Directories are created below the managed run root,
// registered immediately, and removed after the scope's owned resources have stopped. Keep suppresses deletion only.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { removeOwnedTree } from '@xr-build/panel-bootstrap/owned-storage';
import { keepRequested, scratchParent } from './scratch.mjs';

const PREFIX = /^[a-z0-9][a-z0-9-]{0,23}$/i;
const scopes = new WeakMap();
/** Process-level scope for helpers called without a test context: drained by the runner's run removal. */
const processScope = { closers: [], dirs: [] };

/** The managed run root when invoked by the runner; otherwise the selected scratch parent (never system temp). */
export function temporaryRoot(env = process.env) {
  if (env.XRB_TEST_ROOT) return path.resolve(env.XRB_TEST_ROOT);
  return path.resolve(scratchParent({ env }).parent);
}
function stateFor(scope) {
  if (!scope) return processScope;
  let state = scopes.get(scope);
  if (!state) {
    state = { closers: [], dirs: [] };
    scopes.set(scope, state);
    if (typeof scope.after !== 'function') throw new Error('temporaryDirectory needs a node:test context (t) or no scope');
    scope.after(() => drainScope(state));
  }
  return state;
}
/** Stops owned resources (newest first), then removes owned directories unless keep was requested. */
async function drainScope(state, env = process.env) {
  const errors = [];
  for (const close of state.closers.splice(0).reverse()) { try { await close(); } catch (error) { errors.push(error); } }
  if (!keepRequested(env)) {
    for (const dir of state.dirs.splice(0).reverse()) {
      const removal = await removeOwnedTree(path.dirname(dir), path.basename(dir), { protectedNames: [] });
      if (removal.result !== 'removed') errors.push(new Error(`Could not remove test directory ${dir}: ${removal.errors.map(e => `${e.code} ${e.error}`).join('; ')}`));
    }
  } else state.dirs.splice(0);
  if (errors.length) throw errors.length === 1 ? errors[0] : new AggregateError(errors, 'Test teardown failed');
}
function prepare(prefix, env) {
  if (!PREFIX.test(prefix)) throw new Error(`Temporary directory prefix must be short and plain: ${prefix}`);
  const root = temporaryRoot(env);
  if (!path.isAbsolute(root)) throw new Error('XRB_TEST_ROOT must be absolute');
  return root;
}
/** Registers a closer for an owned server/process/handle; it runs before the scope's directories are removed. */
export function onTeardown(scope, close) { stateFor(scope).closers.push(close); }
/** Creates `<run>/<prefix>-<6>` and registers it before any fixture writes. */
export async function temporaryDirectory(scope, { prefix = 'tmp', env = process.env } = {}) {
  const root = prepare(prefix, env);
  await fsp.mkdir(root, { recursive: true });
  const dir = await fsp.mkdtemp(path.join(root, `${prefix}-`));
  stateFor(scope).dirs.push(dir);
  return dir;
}
/** Synchronous facade for existing synchronous fixtures; same allocator and registration. */
export function temporaryDirectorySync(scope, { prefix = 'tmp', env = process.env } = {}) {
  const root = prepare(prefix, env);
  fs.mkdirSync(root, { recursive: true });
  const dir = fs.mkdtempSync(path.join(root, `${prefix}-`));
  stateFor(scope).dirs.push(dir);
  return dir;
}
/** Explicitly drains the process-level scope (helpers without a test context). The run boundary removes the rest. */
export function drainProcessScope(env = process.env) { return drainScope(processScope, env); }
