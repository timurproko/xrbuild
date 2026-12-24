#!/usr/bin/env node
// Records, for the shared footprint map, which repository files each browser test's page was served. The panel server
// appends one NDJSON line per file it sends while XRB_SERVED_MODULES_FILE is set (packages/control-panel/src/http.ts).
// This wrapper is the runner of a control-panel group on the nightly: it sets that variable, runs the repository's test
// runner with the same arguments, then writes the JSON file the shared ci-record action reads as `browser-modules`:
//   node tools/pr-automation/served-modules.mjs <json out> -- <runner command and its arguments>
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** { "<test file>": ["<repository file>", ...] } from the NDJSON the server wrote; files outside `cwd` or in node_modules are dropped. */
export function servedModules(ndjson, cwd = process.cwd()) {
  const inside = (file) => {
    const rel = path.relative(cwd, file);
    return rel && !rel.startsWith('..') && !path.isAbsolute(rel) && !/(^|[\\/])node_modules[\\/]/.test(rel) ? rel.split(path.sep).join('/') : null;
  };
  const byTest = new Map();
  for (const line of ndjson.split('\n')) {
    if (!line.trim()) continue;
    const { test, file } = JSON.parse(line);
    const testFile = inside(path.resolve(cwd, test)), served = inside(path.resolve(cwd, file));
    if (!testFile || !served) continue;
    if (!byTest.has(testFile)) byTest.set(testFile, new Set());
    byTest.get(testFile).add(served);
  }
  return Object.fromEntries([...byTest].sort(([a], [b]) => a.localeCompare(b)).map(([test, files]) => [test, [...files].sort()]));
}

export function runRecordingServedModules(out, command, { cwd = process.cwd(), env = process.env } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'served-'));
  const log = path.join(dir, 'served.ndjson');
  const [program, ...args] = command;
  const result = spawnSync(program, args, { stdio: 'inherit', cwd, env: { ...env, XRB_SERVED_MODULES_FILE: log } });
  const text = fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '';
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  fs.writeFileSync(out, `${JSON.stringify(servedModules(text, cwd), null, 2)}\n`);
  fs.rmSync(dir, { recursive: true, force: true });
  return result.status ?? 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2), split = argv.indexOf('--');
  if (split !== 1 || split === argv.length - 1) { console.error('usage: served-modules.mjs <json out> -- <command> [arguments]'); process.exit(2); }
  process.exit(runRecordingServedModules(argv[0], argv.slice(split + 1)));
}
