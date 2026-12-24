#!/usr/bin/env node
// Failing tests from node test runner output: the `✖ failing tests:` block, where each failure is printed as
//   test at packages\control-panel\test\x.fixture.ts:92:1
//   ✖ the test's name (2212.1196ms)
// A failing job writes failed-tests.json (artifact `failed-tests-<job>`): `files`, the failing test files the shared nightly
// triage bisects, and `records`, the evidence it quotes in the fix pull request.
//
//   node tools/pr-automation/failing-tests.mjs --job "<job name>" --out <file.json>
//        (XRB_FAILED_TESTS_FILE: the NDJSON that tools/test-runner/run.mjs appended to during this job)

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// The timestamp Actions prefixes to each log line, and the `job<TAB>step<TAB>` prefix of `gh run view --log-failed`.
const LOG_PREFIX = /^(?:[^\t]*\t[^\t]*\t)?\uFEFF?\d{4}-\d{2}-\d{2}T[\d:.]+Z\s?/;

/** Log lines without prefixes or terminal escape sequences. */
export function cleanLines(text) {
  return text.split(/\r?\n/).map(line => line.replace(LOG_PREFIX, '').replace(/\x1b\[[0-9;?]*[A-Za-z]/g, ''));
}

const AT = /^test at (.+):(\d+):(\d+)\s*$/;
const NAME = /^✖ (.+?)(?: \([\d.]+ms\))?\s*$/;

/** The failing tests a node test log names: [{ file, line, name }], each once, paths with forward slashes. */
export function parseFailingTests(text) {
  const lines = cleanLines(text);
  const found = [];
  const seen = new Set();
  for (let i = 0; i < lines.length - 1; i++) {
    const at = AT.exec(lines[i].trim());
    if (!at) continue;
    const name = NAME.exec(lines[i + 1].trim());
    if (!name) continue;
    const file = at[1].replace(/\\/g, '/');
    const key = `${file}\n${at[2]}\n${name[1]}`;
    if (seen.has(key)) continue;
    seen.add(key);
    found.push({ file, line: Number(at[2]), name: name[1] });
  }
  return found;
}

/** The records one job uploads: its failing tests, or a single entry naming the job when no node test failed. */
export function failedTestRecords({ job, tests }) {
  if (!tests.length) return [{ job, file: null, line: null, name: null, note: 'no node test failed; see the job log' }];
  return tests.map(test => ({ job, file: test.file, line: test.line, name: test.name }));
}

/** The failed-tests.json a job writes: the unique failing files (for the bisect) and the records (for the evidence). */
export function failedTestsFile({ job, tests }) {
  const files = [...new Set(tests.map(test => test.file))];
  return { job, files, records: failedTestRecords({ job, tests }) };
}

/** Read the NDJSON that the test runner appended (one { block } per failing-tests block), tolerating an absent file. */
export function readRunnerRecords(file) {
  if (!file || !fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line));
}

/** The failing tests of every block a job's runs recorded, each once. */
export function readRunnerTests(file) {
  const found = [];
  const seen = new Set();
  for (const { block } of readRunnerRecords(file)) {
    for (const test of parseFailingTests(block)) {
      const key = `${test.file}\n${test.line}\n${test.name}`;
      if (seen.has(key)) continue;
      seen.add(key);
      found.push(test);
    }
  }
  return found;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const argv = process.argv.slice(2);
  const a = {};
  for (let i = 0; i < argv.length; i += 2) a[argv[i].replace(/^--/, '')] = argv[i + 1];
  if (!a.job || !a.out) throw new Error('usage: failing-tests.mjs --job <name> --out <file.json>');
  const runnerTests = readRunnerTests(process.env.XRB_FAILED_TESTS_FILE);
  const report = failedTestsFile({ job: a.job, tests: runnerTests });
  fs.mkdirSync(path.dirname(a.out), { recursive: true });
  fs.writeFileSync(a.out, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`${report.records.length} failed-test record(s) and ${report.files.length} file(s) for ${a.job}: ${a.out}`);
}
