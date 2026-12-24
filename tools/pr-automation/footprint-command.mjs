#!/usr/bin/env node
// The runner the Node tests and Embedded public boundaries jobs give the shared ci-record action, so the nightly records
// footprints for tests that package scripts start rather than `node --test` called directly:
//   --runner "node tools/pr-automation/footprint-command.mjs"  args: <command and its arguments>
// ci-record puts its node:test reporter flags before the arguments; this wrapper drops them, because the command is a
// package script that does not take them (the jobs write their failed tests themselves). It runs the command, which
// inherits NODE_V8_COVERAGE, then maps coverage of copied sources back to repository paths.
//
// Embedded tests run in a writable copy of the sources below .artifacts/, so a footprint would name the copy and no
// changed file would ever meet it. Each coverage entry below .artifacts/ is rewritten to the longest tail of its path that
// names a file of the repository outside .artifacts/, which is where the copy came from; an entry with no such tail stays.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** The repository file a copy below `repo`/.artifacts came from: the longest tail of its path, two segments or more, that is a file of `repo`, else null. */
export function repositoryPathOf(file, repo) {
  const parts = path.relative(repo, file).split(path.sep);
  if (parts[0] !== '.artifacts') return null;
  for (let start = 1; start < parts.length - 1; start++) {
    const candidate = path.join(repo, ...parts.slice(start));
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate;
  }
  return null;
}

/** Rewrites the script URLs of every V8 coverage dump in `dir` that point at a copy of a repository file below .artifacts. */
export function remapCoverage(dir, repo) {
  const root = pathToFileURL(`${path.resolve(repo)}${path.sep}`).href;
  for (const name of fs.readdirSync(dir)) {
    if (!name.endsWith('.json')) continue;
    const file = path.join(dir, name);
    const dump = JSON.parse(fs.readFileSync(file, 'utf8'));
    let changed = false;
    for (const script of dump.result ?? []) {
      if (!script.url.startsWith(root) || script.url.includes('/node_modules/')) continue;
      const origin = repositoryPathOf(fileURLToPath(script.url), repo);
      if (origin) { script.url = pathToFileURL(origin).href; changed = true; }
    }
    if (changed) fs.writeFileSync(file, JSON.stringify(dump));
  }
}

/** Runs `command` through the shell (package managers are shims on Windows) and remaps the coverage it left. */
export function runWithFootprints(command, { repo = process.cwd(), env = process.env } = {}) {
  const first = command.findIndex(arg => !arg.startsWith('--test-reporter'));
  const args = first < 0 ? [] : command.slice(first);
  const result = spawnSync(args.join(' '), { shell: true, stdio: 'inherit', cwd: repo, env });
  if (env.NODE_V8_COVERAGE && fs.existsSync(env.NODE_V8_COVERAGE)) remapCoverage(env.NODE_V8_COVERAGE, repo);
  return result.status ?? 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length < 3) { console.error('usage: footprint-command.mjs <command> [arguments]'); process.exit(2); }
  process.exit(runWithFootprints(process.argv.slice(2)));
}
