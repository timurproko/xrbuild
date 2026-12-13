#!/usr/bin/env node
// pnpm test:focus -- <node --test arguments and files>: one owned scratch run, removed after the tests exit.
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { withScratchRun } from './scratch.mjs';

export const USAGE = 'Usage: pnpm test:focus [--keep] [--path-tail=<characters>] -- <node --test arguments and test files>\n' +
  'Runs node --test in one owned run below DELIVERY_SCRATCH (or an explicit XRB_TEST_ROOT parent, else the documented\n' +
  'fallback %ProgramData%/XRBuild/s) and removes that run afterwards. --keep (or XRB_TEST_KEEP_OUTPUT=1) keeps it and\n' +
  'prints where. --path-tail declares the longest fixture path below the run, when shorter than the public-build fixture.';

/** Splits runner options from the arguments forwarded to `node --test`. */
export function parseFocusArgs(args) {
  const own = { keep: false, tail: undefined, help: false }, forwarded = [];
  let passthrough = false;
  for (const arg of args) {
    if (passthrough) { forwarded.push(arg); continue; }
    if (arg === '--') { passthrough = true; continue; }
    if (arg === '--keep') { if (own.keep) throw new Error('Duplicate --keep'); own.keep = true; continue; }
    if (arg === '--help') { own.help = true; continue; }
    const tail = /^--path-tail=(\d+)$/.exec(arg);
    if (tail) { if (own.tail !== undefined) throw new Error('Duplicate --path-tail'); own.tail = Number(tail[1]); continue; }
    forwarded.push(arg);
  }
  return { ...own, forwarded };
}

/**
 * Runs one child in a run and resolves its exit status after it exited. The run is removed only after the child
 * (and everything it awaited) is gone; the child's status is preserved, a cleanup failure turns success into 1.
 */
export async function runInScratch(command, args, { env = process.env, keep = false, tail, cwd = process.cwd(), spawnImpl = spawn, log } = {}) {
  let cleanup;
  const status = await withScratchRun(async context => {
    cleanup = context;
    const child = spawnImpl(command, args, { cwd, env: context.env, stdio: 'inherit', windowsHide: true });
    const forward = signal => () => { if (child.exitCode === null) child.kill(signal); };
    const onInt = forward('SIGINT'), onTerm = forward('SIGTERM');
    process.on('SIGINT', onInt); process.on('SIGTERM', onTerm);
    try {
      return await new Promise((resolve, reject) => {
        child.once('error', reject);
        child.once('exit', (code, signal) => resolve(code ?? (signal ? 1 : 0)));
      });
    } finally { process.off('SIGINT', onInt); process.off('SIGTERM', onTerm); }
  }, { env, keep, tail, ...(log ? { log } : {}) });
  return status === 0 && cleanup?.cleanupFailed ? 1 : status;
}

export async function runFocusedTests(args = process.argv.slice(2), options = {}) {
  const parsed = parseFocusArgs(args);
  if (parsed.help) { console.log(USAGE); return 0; }
  if (!parsed.forwarded.length) throw new Error('Name the tests to run. Use --help.');
  return runInScratch(process.execPath, ['--test', ...parsed.forwarded], { ...options, keep: parsed.keep, tail: parsed.tail });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runFocusedTests().then(code => { process.exitCode = code; }, error => { console.error(`[test-runner] ${error.message}`); process.exitCode = 2; });
}
