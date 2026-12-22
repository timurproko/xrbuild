#!/usr/bin/env node
// Prints one CI shard's control-panel test files, from control-panel-shards.json beside this file.
// Run from anywhere: node tools/pr-automation/control-panel-shards.mjs <shard>
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const pkg = path.resolve(here, '../../packages/control-panel');

/** Every test file the package's own glob test/**\/*.test.ts selects, relative to the package folder. */
export function discoverTests(dir = path.join(pkg, 'test')) {
  return readdirSync(dir, { recursive: true }).map(f => String(f).split(path.sep).join('/')).filter(f => f.endsWith('.test.ts')).map(f => `test/${f}`).sort();
}

/** Problems with a shard map: a file in no shard or two, a file that does not exist, or shard keys that are not 1..N. */
export function planProblems(map, testFiles) {
  const problems = [];
  const keys = Object.keys(map);
  keys.forEach((key, index) => { if (key !== String(index + 1)) problems.push(`shard keys must be 1 to ${keys.length}, got ${key}`); });
  const owner = new Map();
  for (const key of keys) for (const file of map[key]) {
    if (owner.has(file)) problems.push(`${file} is in shard ${owner.get(file)} and shard ${key}`);
    else owner.set(file, key);
  }
  for (const file of owner.keys()) if (!testFiles.includes(file)) problems.push(`${file} is listed but does not exist`);
  for (const file of testFiles) if (!owner.has(file)) problems.push(`${file} is in no shard; add it to control-panel-shards.json`);
  return problems;
}

export function readMap(file = path.join(here, 'control-panel-shards.json')) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const shard = process.argv[2];
  const map = readMap();
  const problems = planProblems(map, discoverTests());
  if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
  if (!map[shard]) { console.error(`No shard ${shard}; the map has ${Object.keys(map).length}`); process.exit(1); }
  console.log(map[shard].join('\n'));
}
