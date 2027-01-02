#!/usr/bin/env node
// pnpm test:files -- <test files>: runs each named file the way its own CI job does, for the files lane of ci-lanes.yml.
// A file whose package runs it with tsx (its package.json test script says so) runs with that package's tsx from the
// package folder, as Node tests runs it. Every other file runs through pnpm test:focus from the repository root with
// the control-panel groups' concurrency, as before. A file whose package runs it in a workspace of its own, which only
// its own job sets up, is refused before anything runs, so a rerun never reports a failure its own job would not.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runFocusedTests } from './run.mjs';

const repository = fileURLToPath(new URL('../../', import.meta.url));
/** The control-panel groups' node --test arguments before their files (ci.yml), which every other file keeps. */
export const NODE_ARGS = ['--test-concurrency=2'];

const posix = value => value.split(path.sep).join('/');
const words = command => [...command.matchAll(/"([^"]*)"|'([^']*)'|(\S+)/g)].map(match => match[1] ?? match[2] ?? match[3]);

function globToRegExp(glob) {
  let out = '';
  for (let index = 0; index < glob.length; index++) {
    const char = glob[index];
    if (char === '*' && glob[index + 1] === '*') {
      index++;
      if (glob[index + 1] === '/') { index++; out += '(?:.*/)?'; } else out += '.*';
    } else if (char === '*') out += '[^/]*';
    else if (char === '?') out += '[^/]';
    else out += char.replace(/[.+^$(){}|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${out}$`);
}

/**
 * The test commands a package script runs: `{ runner, runnerFlags, testFlags, globs }` for each `node --test`,
 * `tsx --test` or test-runner call, following `pnpm run <script>` into the package's other scripts.
 */
export function testCommands(script, scripts, seen = new Set()) {
  const commands = [];
  for (const part of script.split(/&&|\|\||;/)) {
    const tokens = words(part);
    const pnpm = tokens.indexOf('pnpm');
    if (pnpm >= 0) {
      const name = tokens[pnpm + 1] === 'run' ? tokens[pnpm + 2] : tokens[pnpm + 1];
      if (scripts[name] !== undefined && !seen.has(name)) commands.push(...testCommands(scripts[name], scripts, new Set([...seen, name])));
      continue;
    }
    const test = tokens.indexOf('--test');
    if (test > 0) {
      let runner = test - 1;
      while (runner > 0 && tokens[runner].startsWith('-')) runner--;
      const after = tokens.slice(test + 1);
      commands.push({
        runner: path.basename(tokens[runner]).replace(/\.(?:cmd|exe)$/i, ''),
        runnerFlags: tokens.slice(runner + 1, test),
        testFlags: after.filter(token => token.startsWith('-')),
        globs: after.filter(token => !token.startsWith('-')),
      });
      continue;
    }
    // The focus runner without --exec adds --test itself: node --test with the arguments after `--`.
    const focus = tokens.findIndex(token => /(?:^|\/)run\.mjs$/.test(token));
    const separator = tokens.indexOf('--');
    if (focus >= 0 && separator > focus) {
      const after = tokens.slice(separator + 1);
      commands.push({ runner: 'node', runnerFlags: [], testFlags: after.filter(token => token.startsWith('-')), globs: after.filter(token => !token.startsWith('-')) });
    }
  }
  return commands;
}

/** The folders of the root pnpm workspace, whose packages `pnpm install` at the root installs. */
function workspaceFolders(root) {
  const text = fs.readFileSync(path.join(root, 'pnpm-workspace.yaml'), 'utf8').replace(/\r\n/g, '\n');
  const list = text.slice(text.indexOf('packages:\n')).split(/\n(?=\S)/)[0];
  const globs = [...list.matchAll(/^\s+-\s*['"]?([^'"\s]+)['"]?\s*$/gm)].map(match => globToRegExp(match[1]));
  return folder => globs.some(glob => glob.test(folder));
}

/** The nearest package.json folder above a repository file, or null when only the repository root has one. */
function owningPackage(root, file) {
  for (let folder = path.posix.dirname(file); folder !== '.' && folder !== ''; folder = path.posix.dirname(folder)) {
    if (fs.existsSync(path.join(root, folder, 'package.json'))) return folder;
  }
  return null;
}

/**
 * How the files lane runs one repository-relative test file:
 * - `{ kind: 'node', file }`: node --test from the repository root, with the control-panel groups' arguments;
 * - `{ kind: 'tsx', folder, file, runnerFlags, testFlags }`: the package's tsx from its folder, `file` relative to it;
 * - `{ kind: 'refused', file, reason }`: its package's tests need a setup only their own job makes.
 */
export function laneFor(file, root = repository) {
  const name = posix(path.isAbsolute(file) ? path.relative(root, file) : path.normalize(file));
  const folder = owningPackage(root, name);
  if (!folder) return { kind: 'node', file: name };
  const { scripts = {} } = JSON.parse(fs.readFileSync(path.join(root, folder, 'package.json'), 'utf8'));
  const relative = name.slice(folder.length + 1);
  const command = testCommands(scripts.test ?? '', scripts).find(({ globs }) => !globs.length || globs.some(glob => globToRegExp(glob).test(relative)));
  if (!command || command.runner === 'node') return { kind: 'node', file: name };
  if (command.runner !== 'tsx' || !workspaceFolders(root)(folder)) {
    return { kind: 'refused', file: name, reason: `${folder} runs its tests with ${command.runner} in a workspace of its own, which only its own CI job sets up` };
  }
  return { kind: 'tsx', folder, file: relative, runnerFlags: command.runnerFlags, testFlags: command.testFlags };
}

/** The named files in runs: the node files first, then one run per package and tsx arguments, each in named order. */
export function laneRuns(files, root = repository) {
  const lanes = files.map(file => laneFor(file, root));
  const refused = lanes.filter(lane => lane.kind === 'refused');
  const runs = [];
  const node = lanes.filter(lane => lane.kind === 'node').map(lane => lane.file);
  if (node.length) runs.push({ kind: 'node', folder: '.', files: node });
  for (const lane of lanes.filter(lane => lane.kind === 'tsx')) {
    const key = JSON.stringify([lane.folder, lane.runnerFlags, lane.testFlags]);
    let run = runs.find(candidate => candidate.key === key);
    if (!run) runs.push(run = { kind: 'tsx', key, folder: lane.folder, runnerFlags: lane.runnerFlags, testFlags: lane.testFlags, files: [] });
    run.files.push(lane.file);
  }
  return { runs, refused };
}

export async function runLaneFiles(args = process.argv.slice(2), root = repository) {
  const files = args[0] === '--' ? args.slice(1) : args;
  if (!files.length) throw new Error('Name the test files to run.');
  const { runs, refused } = laneRuns(files, root);
  if (refused.length) {
    for (const { file, reason } of refused) console.error(`[test-runner] Not run here: ${file}: ${reason}.`);
    return 2;
  }
  let status = 0;
  for (const run of runs) {
    let code;
    if (run.kind === 'node') {
      console.error(`[test-runner] node --test from the repository root: ${run.files.length} file(s)`);
      code = await runFocusedTests(['--', ...NODE_ARGS, ...run.files], { cwd: root });
    } else {
      // The package's own tsx, as its test script starts it; its bin shim runs this entry with Node.
      const folder = path.join(root, run.folder);
      const tsx = createRequire(path.join(folder, 'package.json')).resolve('tsx/cli');
      console.error(`[test-runner] tsx --test in ${run.folder}: ${run.files.length} file(s)`);
      code = await runFocusedTests(['--exec', '--', 'node', tsx, ...run.runnerFlags, '--test', ...run.testFlags, ...run.files], { cwd: folder });
    }
    if (status === 0 && code !== 0) status = code;
  }
  return status;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runLaneFiles().then(code => { process.exitCode = code; }, error => { console.error(`[test-runner] ${error.message}`); process.exitCode = 2; });
}
