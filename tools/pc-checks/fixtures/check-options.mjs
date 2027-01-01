// Starts a check in-process from the words the console used to take: the check's id, then `--name value` pairs. It is
// a test helper only; no person runs a check this way (Debug Tests runs every check).
import path from 'node:path';
import { executeCheck, SCRIPT_FOLDER } from '../engine.mjs';
import { platformsFor, preparationFor } from '../parts.mjs';
import { prepareAppCopy } from '../preparation.mjs';

const NUMBER_OPTIONS = new Set(['seconds', 'render', 'tracking', 'step', 'port']);
const PATH_OPTIONS = new Set(['out', 'file']);

/** The options of a check named first in `words`; `out` is this folder unless a pair names another. */
export function optionsFor(words) {
  const options = { check: words[0], app: null, exe: null, seconds: null, render: null, tracking: null, step: null, port: null, out: SCRIPT_FOLDER, file: null };
  for (let i = 1; i < words.length; i++) {
    const name = /^--([a-z]+)$/.exec(words[i])?.[1];
    if (!name) throw new Error(`Expected an option, got ${words[i]}.`);
    const value = words[++i];
    options[name] = NUMBER_OPTIONS.has(name) ? Number(value) : PATH_OPTIONS.has(name) ? path.resolve(value) : value;
  }
  return options;
}

/**
 * Runs the check as the console did without a terminal: a finished check resolves to its files; a stopped one rejects, and its log
 * holds why. `io` adds what Debug Tests also passes, such as `measurements`, which receives the check's outcome.
 */
export async function runCheck(options, io = {}) {
  return executeCheck(await withPrepared(options, io.ownedOnly), {
    signal: new AbortController().signal,
    chooseApp: async () => { throw new Error('XR Build is running no app and ran none since it opened, so name one with --app <name>.'); },
    chooseExe: async () => { throw new Error('Name the installed executable with --exe <path>.'); },
    ...io,
  });
}

/**
 * The options with what Prerequisites would have prepared before Play: the test copy of the named app, made through the
 * panel at `port` as the Prepare row makes it. A check that is handed its preparation already, or needs none, is left as it is.
 */
export async function withPrepared(options, ownedOnly = false) {
  const platform = options.platform ?? platformsFor(options.check)[0];
  if (options.prepared || !options.app || !options.port || platform !== 'headset' && !ownedOnly || !preparationFor(options.check, platform, options.part ?? 'all').includes('app-copy')) return options;
  const { projects = [] } = await fetch(`http://127.0.0.1:${options.port}/api/projects`).then(res => res.json());
  const app = projects.find(p => p.id === options.app || p.manifest?.name === options.app)?.id ?? options.app;
  return { ...options, prepared: { copy: await prepareAppCopy({ port: options.port, app }) } };
}
