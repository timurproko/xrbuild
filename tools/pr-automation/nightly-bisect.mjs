#!/usr/bin/env node
// Bisect for nightly triage: for each failing test file (at most five), `git bisect` between the last green nightly
// commit (good) and the failing one (bad), running only that file with the test runner. Each file first has to fail at
// bad and pass at good, or it is reported inconclusive. All files share one deadline; a file still undecided when it
// passes is reported inconclusive. The result is commented on the nightly fix pull request.
//
//   node tools/pr-automation/nightly-bisect.mjs --repo <checkout> --good <sha> --bad <sha> --pr <number> \
//        --files '["packages/x/test/a.test.ts"]' [--deadline-minutes 36]
//   step (run by git bisect run): node <this file> --step <test file> --deadline <epoch ms>   exit 0 pass, 1 fail, 125 skip
//        (GH_TOKEN as the repo's GitHub App, GH_WORKFLOW_TOKEN with Issues write, GITHUB_REPOSITORY)

import { execFileSync, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { apiClients } from './nightly-triage.mjs';

export const DEFAULT_DEADLINE_MINUTES = 36;
const RUNNER = path.join('tools', 'test-runner', 'run.mjs');
// A commit git cannot test (the step skipped it) is named in this message; it is the bisect's inconclusive case.
const COULD_BE_ANY = /could be any of the following commits|there are only .* skipped/;

/** The exit code for one `git bisect run` step: 125 (skip) past the deadline or without the file, else 0 pass, 1 fail. */
export function stepExitCode({ status, pastDeadline, fileExists }) {
  if (pastDeadline || !fileExists) return 125;
  return status === 0 ? 0 : 1;
}

/**
 * What `git bisect run` printed, as { kind: 'first-bad', sha } or { kind: 'inconclusive', reason }. A skipped commit
 * that leaves several candidates is inconclusive; so is output that names no first bad commit.
 */
export function parseBisectOutcome(output) {
  // git quotes the word in its own message: `<sha> is the first 'bad' commit`.
  const found = /^([0-9a-f]{40}) is the first 'bad' commit/m.exec(output);
  if (found) return { kind: 'first-bad', sha: found[1] };
  if (COULD_BE_ANY.test(output)) return { kind: 'inconclusive', reason: 'bisect reached commits it could not test, so several merges remain as candidates' };
  return { kind: 'inconclusive', reason: 'bisect ended without naming a first bad commit' };
}

/** One line per file for the PR comment. */
export function resultLine({ file, outcome, subject = '' }) {
  if (outcome.kind === 'first-bad') return `- \`${file}\`: first failing merge \`${outcome.sha.slice(0, 7)}\` ${subject}`.trimEnd();
  return `- \`${file}\`: inconclusive, ${outcome.reason}`;
}

export function bisectComment({ lines, good, bad }) {
  return [
    `Nightly bisect between the last green nightly \`${good.slice(0, 7)}\` and the failing \`${bad.slice(0, 7)}\`, one test file at a time:`,
    '',
    ...lines,
    '',
    'Each file ran alone on a Windows runner with the control-panel setup. A file that needs the native host lane can fail there for setup reasons, which shows here as inconclusive.',
  ].join('\n');
}

function git(repo, ...args) {
  return execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 << 20 }).trim();
}

// Kept in the checkout's ignored .artifacts folder, which git bisect checkouts leave alone.
function lockFileFor(repo) {
  return path.join(repo, '.artifacts', 'nightly-bisect-lock.sha256');
}

/** The node_modules state: install again only when pnpm-lock.yaml differs from the last install in this run. */
function ensureInstalled(repo, stateFile) {
  const lock = crypto.createHash('sha256').update(fs.readFileSync(path.join(repo, 'pnpm-lock.yaml'))).digest('hex');
  const previous = fs.existsSync(stateFile) ? fs.readFileSync(stateFile, 'utf8') : '';
  if (previous === lock) return;
  const install = spawnSync('pnpm', ['install', '--frozen-lockfile', '--ignore-scripts'], { cwd: repo, stdio: 'inherit', shell: process.platform === 'win32' });
  if (install.status !== 0) throw new Error(`pnpm install failed with status ${install.status}`);
  fs.mkdirSync(path.dirname(stateFile), { recursive: true });
  fs.writeFileSync(stateFile, lock);
}

/** Runs one test file with the runner: exit status of that run. */
export function runFile({ repo, file, runner = RUNNER, runnerArgs = ['--'], stateFile }) {
  if (stateFile) ensureInstalled(repo, stateFile);
  return spawnSync(process.execPath, [runner, ...runnerArgs, file], { cwd: repo, stdio: 'inherit', timeout: 20 * 60_000 }).status;
}

/**
 * The bisect of one test file between good and bad. Both ends must reproduce first: the file has to fail at bad and
 * pass at good, else the result is inconclusive without bisecting.
 */
export function bisectFile({ repo, file, good, bad, deadline, runner, runnerArgs, stateFile, scriptPath }) {
  if (Date.now() > deadline) return { kind: 'inconclusive', reason: 'the shared deadline passed before this file started' };
  const atBad = runFile({ repo, file, runner, runnerArgs, stateFile });
  if (atBad === 0) return { kind: 'inconclusive', reason: `the file passed at the failing commit (exit 0), so it does not reproduce` };
  git(repo, 'checkout', '--quiet', '--detach', good);
  const atGood = runFile({ repo, file, runner, runnerArgs, stateFile });
  if (atGood !== 0) return { kind: 'inconclusive', reason: `the file did not pass at the green commit (exit ${atGood}), so the setup cannot reproduce it here` };
  git(repo, 'bisect', 'start');
  try {
    git(repo, 'bisect', 'bad', bad);
    git(repo, 'bisect', 'good', good);
    const custom = runner ? ['--runner', runner] : [];
    const run = spawnSync('git', ['-C', repo, 'bisect', 'run', process.execPath, scriptPath, '--step', file, '--deadline', String(deadline), ...custom], {
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 << 20,
    });
    process.stdout.write(run.stdout ?? '');
    process.stderr.write(run.stderr ?? '');
    return parseBisectOutcome(`${run.stdout ?? ''}\n${run.stderr ?? ''}`);
  } finally {
    git(repo, 'bisect', 'reset');
  }
}

/** Bisects each file in turn; the shared deadline (epoch ms) bounds the whole run. */
export function bisectFiles({ repo, files, good, bad, deadline, runner, runnerArgs, stateFile, scriptPath }) {
  return files.map(file => {
    // A file missing at bad has nothing to bisect; git bisect would only skip every step.
    try { git(repo, 'cat-file', '-e', `${bad}:${file}`); } catch { return { file, outcome: { kind: 'inconclusive', reason: 'the file is not in the failing commit' } }; }
    git(repo, 'checkout', '--quiet', '--detach', bad);
    return { file, outcome: bisectFile({ repo, file, good, bad, deadline, runner, runnerArgs, stateFile, scriptPath }) };
  });
}

async function main(a) {
  const repoName = process.env.GITHUB_REPOSITORY;
  for (const k of ['repo', 'good', 'bad', 'pr', 'files']) if (!a[k]) throw new Error(`missing --${k}`);
  const files = JSON.parse(a.files);
  const deadline = Date.now() + Number(a['deadline-minutes'] ?? DEFAULT_DEADLINE_MINUTES) * 60_000;
  const stateFile = lockFileFor(a.repo);
  const results = bisectFiles({ repo: a.repo, files, good: a.good, bad: a.bad, deadline, stateFile, scriptPath: fileURLToPath(import.meta.url) });
  const lines = results.map(({ file, outcome }) => {
    const subject = outcome.kind === 'first-bad' ? git(a.repo, 'log', '-1', '--format=%s', outcome.sha) : '';
    return resultLine({ file, outcome, subject });
  });
  const { workflow } = apiClients({ repositoryToken: process.env.GH_TOKEN, workflowToken: process.env.GH_WORKFLOW_TOKEN });
  workflow(`repos/${repoName}/issues/${a.pr}/comments`, 'POST', { body: bisectComment({ lines, good: a.good, bad: a.bad }) });
  console.log(lines.join('\n'));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const argv = process.argv.slice(2);
  const a = {};
  for (let i = 0; i < argv.length; i += 2) a[argv[i].replace(/^--/, '')] = argv[i + 1];
  if (a.step) {
    // Inside git bisect run the working tree is the commit under test; the file's deadline is the shared one.
    const fileExists = fs.existsSync(a.step);
    const pastDeadline = Date.now() > Number(a.deadline);
    let status = 125;
    try {
      if (!pastDeadline && fileExists) {
        // A custom runner (tests) runs without an install; the real runner installs the commit's lock file first.
        const stateFile = a.runner ? undefined : lockFileFor(process.cwd());
        status = runFile({ repo: process.cwd(), file: a.step, ...(a.runner ? { runner: a.runner, runnerArgs: [] } : {}), stateFile });
      }
    } catch (error) {
      // An install that fails says nothing about the test, so the commit is skipped rather than marked bad.
      console.error(String(error.message || error));
      status = 125;
    }
    process.exitCode = stepExitCode({ status, pastDeadline, fileExists });
  } else {
    main(a).catch(error => { console.error(String(error.stderr || error.message || error)); process.exitCode = 1; });
  }
}
