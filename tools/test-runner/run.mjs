#!/usr/bin/env node
// pnpm test:focus -- <node --test arguments and files>: one owned scratch run, removed after the tests exit.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { endProfileProcesses } from './browser.mjs';
import { recordRunProcess, withScratchRun } from './scratch.mjs';
import { withFileWatchdog } from './file-watchdog.mjs';

export const USAGE = 'Usage: pnpm test:focus [--keep] [--path-tail=<characters>] -- <node --test arguments and test files>\n' +
  '       node tools/test-runner/run.mjs --exec [--keep] [--path-tail=<characters>] -- <command> [arguments]\n' +
  'Runs node --test in one owned run below DELIVERY_SCRATCH (or an explicit XRB_TEST_ROOT parent, else the documented\n' +
  'fallback %ProgramData%/XRBuild/s) and removes that run afterwards. --keep (or XRB_TEST_KEEP_OUTPUT=1) keeps it and\n' +
  'prints where. --path-tail declares the longest fixture path below the run, when shorter than the public-build fixture.\n' +
  '--exec runs any test command (a package script, tsx, pnpm) in the run instead of node --test; nested runs reuse it.';

/** Splits runner options from the arguments forwarded to `node --test`. */
export function parseFocusArgs(args) {
  const own = { keep: false, tail: undefined, help: false, exec: false, passthrough: false }, forwarded = [];
  let passthrough = false;
  for (const arg of args) {
    if (passthrough) { forwarded.push(arg); continue; }
    if (arg === '--') { passthrough = own.passthrough = true; continue; }
    if (arg === '--exec') { own.exec = true; continue; }
    // In --exec mode the command starts at its first argument even without `--` (PowerShell may drop a bare `--`).
    if (own.exec && !arg.startsWith('--')) { passthrough = own.passthrough = true; forwarded.push(arg); continue; }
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
export async function runInScratch(command, args, { env = process.env, keep = false, tail, cwd = process.cwd(), spawnImpl = spawn, spawnOptions = {}, log, onOutput, onSpawn } = {}) {
  let cleanup;
  const status = await withScratchRun(async context => {
    cleanup = context;
    // With onOutput the child's output is passed through unchanged and also handed over once it has been written.
    const child = spawnImpl(command, args, { ...spawnOptions, cwd, env: context.env, stdio: onOutput ? ['inherit', 'pipe', 'pipe'] : 'inherit', windowsHide: true });
    onSpawn?.(child);
    if (onOutput) {
      const chunks = [];
      for (const [stream, target] of [[child.stdout, process.stdout], [child.stderr, process.stderr]]) {
        stream.on('data', chunk => { chunks.push(chunk); target.write(chunk); });
      }
      // 'close' follows the last chunk of both pipes, where 'exit' can come first.
      child.once('close', () => onOutput(Buffer.concat(chunks).toString('utf8')));
    }
    // Listen before any await, so a child that exits at once is never missed.
    const exited = new Promise((resolve, reject) => {
      child.once('error', reject);
      child.once('exit', (code, signal) => resolve(code ?? (signal ? 1 : 0)));
    });
    exited.catch(() => {}); // awaited below; this only keeps an early spawn error from counting as unhandled
    const forward = signal => () => { if (child.exitCode === null) child.kill(signal); };
    const onInt = forward('SIGINT'), onTerm = forward('SIGTERM');
    process.on('SIGINT', onInt); process.on('SIGTERM', onTerm);
    const report = log ?? (line => console.error(line));
    try {
      // Explicit cleanup keeps the run while this child lives, even if the runner itself is killed first.
      if (!context.nested && child.pid) await recordRunProcess(context.run, context.token, child.pid).catch(error => report(`[test-runner] Could not record test process ${child.pid} in ${context.run}: ${error.message}`));
      const status = await exited;
      // A test file that passed ended its own browsers. One that failed or was stopped (a file deadline, an interrupt)
      // may not have, and a browser ended from outside can leave a helper that never exits.
      if (status !== 0 && !context.nested) await endRunBrowsers(context.run, report);
      return status;
    } finally { process.off('SIGINT', onInt); process.off('SIGTERM', onTerm); }
  }, { env, keep, tail, ...(log ? { log } : {}) });
  return status === 0 && cleanup?.cleanupFailed ? 1 : status;
}

/** Ends every process still running with a browser profile inside the run, before the run is removed. */
async function endRunBrowsers(run, report) {
  try {
    const ended = await endProfileProcesses({ within: run });
    if (ended.length) report(`[test-runner] Ended ${ended.length} process(es) still using a browser profile in ${run}: ${ended.map(({ name, pid }) => `${name} ${pid}`).join(', ')}`);
  } catch (error) { report(`[test-runner] Could not end processes using browser profiles in ${run}: ${error.message}`); }
}

/**
 * The executable and arguments for an --exec command. `node` is this Node; on Windows other commands (pnpm, tsx) are
 * package-manager shims, started through cmd.exe with each argument quoted.
 */
export function execCommand(command, args, platform = process.platform) {
  if (command === 'node') return [process.execPath, args];
  if (platform !== 'win32') return [command, args];
  const quote = value => /^[\w@%+=:,./\\*-]+$/.test(value) ? value : `"${value.replace(/"/g, '""')}"`;
  return [process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `"${[command, ...args].map(quote).join(' ')}"`], { windowsVerbatimArguments: true }];
}

/** Appends each failing test of this child's output to the NDJSON file a CI job named (XRB_FAILED_TESTS_FILE). */
export function recordFailedTests(output, env = process.env) {
  const file = env.XRB_FAILED_TESTS_FILE;
  if (!file) return;
  // One record per `✖ failing tests:` block; tools/pr-automation/failing-tests.mjs parses the names out of it.
  const blocks = output.split('✖ failing tests:').slice(1);
  if (!blocks.length) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, blocks.map(block => `${JSON.stringify({ block: `✖ failing tests:${block}` })}\n`).join(''));
}

/** What a file whose process had exited left at its deadline: Node still waited for its output. */
function timeoutLeftover(left) {
  if (!left.length) return 'its process exited; its output stayed open and no process it left was found';
  const named = left.slice(0, 5).map(({ name, pid }) => `${name} ${pid}`).join(', ');
  return `its process exited; ended ${named}${left.length > 5 ? ` and ${left.length - 5} more` : ''}, left running with its output open`;
}

export async function runFocusedTests(args = process.argv.slice(2), options = {}) {
  const parsed = parseFocusArgs(args);
  if (parsed.help) { console.log(USAGE); return 0; }
  if (parsed.exec) {
    if (!parsed.forwarded.length) throw new Error('Name the command to run after --exec --. Use --help.');
    const [command, ...rest] = parsed.forwarded;
    const [file, args, spawnOptions] = execCommand(command, rest);
    return runInScratch(file, args, { ...options, spawnOptions, keep: parsed.keep, tail: parsed.tail, onOutput: recordFailedTests });
  }
  // `-- ` with nothing after it is node --test's own discovery in the current folder (package scripts).
  if (!parsed.forwarded.length && !parsed.passthrough) throw new Error('Name the tests to run. Use --help.');
  const { cwd = process.cwd(), env = process.env } = options;
  const launch = (nodeArgs, childEnv, onSpawn) => runInScratch(process.execPath, [...nodeArgs, '--test', ...parsed.forwarded], {
    ...options, cwd, env: childEnv, keep: parsed.keep, tail: parsed.tail, onSpawn, onOutput: output => recordFailedTests(output, env),
  });
  if (!env.XRB_TEST_FILE_LIMIT_MS) return launch([], env);
  if (parsed.forwarded.some(arg => arg.endsWith('isolation=none'))) throw new Error('The file deadline requires Node test process isolation');
  return withFileWatchdog(Number(env.XRB_TEST_FILE_LIMIT_MS), {
    cwd, env, testArgs: parsed.forwarded,
    onTimeout(file, { active, left, limit }) {
      const message = `Test file exceeded ${limit} ms: ${file} (${left ? timeoutLeftover(left) : active.length ? `active: ${active.join(', ')}` : 'no active test reported'})`;
      console.error(`[test-runner] ${message}`);
      recordFailedTests(`✖ failing tests:\n\ntest at ${file}:1:1\n✖ ${message}\n`, env);
    },
  }, launch);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runFocusedTests().then(code => { process.exitCode = code; }, error => { console.error(`[test-runner] ${error.message}`); process.exitCode = 2; });
}
