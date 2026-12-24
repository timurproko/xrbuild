#!/usr/bin/env node
// Merges the per-group file-duration artifacts of one full CI run into the committed control-panel duration map:
//   gh run download <run id> --pattern "control-panel-durations-*" --dir <dir>
//   node tools/pr-automation/refresh-test-durations.mjs <dir> [.delivery/control-panel-durations.json]
// .github/workflows/ci.yml hands the map to the shared planner, which balances each group's files by it. Run it on a run
// that ran every control-panel file (a full plan, such as the nightly's), or files the run skipped drop out of the map.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const DEFAULT_MAP = '.delivery/control-panel-durations.json';

function* partFiles(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* partFiles(full);
    else if (entry.name.endsWith('.json')) yield full;
  }
}

/** The merged map of every part under `dir`, sorted by file. A file named in two parts keeps the longer time. */
export function mergeDurations(dir) {
  const merged = {};
  for (const part of partFiles(dir)) {
    const seconds = JSON.parse(fs.readFileSync(part, 'utf8'));
    for (const [file, value] of Object.entries(seconds)) {
      if (typeof value !== 'number') throw new Error(`${part}: ${file} is not a number of seconds`);
      merged[file] = Math.max(merged[file] ?? 0, value);
    }
  }
  return Object.fromEntries(Object.entries(merged).sort(([a], [b]) => a.localeCompare(b)));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [dir, out = DEFAULT_MAP] = process.argv.slice(2);
  if (!dir) { console.error('usage: refresh-test-durations.mjs <downloaded artifacts dir> [map file]'); process.exit(2); }
  const map = mergeDurations(dir);
  if (!Object.keys(map).length) { console.error(`no durations under ${dir}`); process.exit(1); }
  fs.writeFileSync(out, `${JSON.stringify(map, null, 2)}\n`);
  console.log(`${Object.keys(map).length} files, ${Math.round(Object.values(map).reduce((a, b) => a + b, 0))} s in ${out}`);
}
