#!/usr/bin/env node
// Prints one CI shard's control-panel test files. The map in control-panel-shards.json lists the files it has timings for;
// any other test file runs in the shard its path hashes to, so every file runs exactly once without a map edit.
// Run from anywhere: node tools/pr-automation/control-panel-shards.mjs <shard>
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const pkg = path.resolve(here, '../../packages/control-panel');

/** Every test file the package's own glob test/**\/*.test.ts selects, relative to the package folder. */
export function discoverTests(dir = path.join(pkg, 'test')) {
  return readdirSync(dir, { recursive: true }).map(f => String(f).split(path.sep).join('/')).filter(f => f.endsWith('.test.ts')).map(f => `test/${f}`).sort();
}

export function readMap(file = path.join(here, 'control-panel-shards.json')) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

/** The shard (1 to count) an unlisted file runs in: a stable hash of its path, so every run and machine agrees. */
export function hashedShard(file, count) {
  return (createHash('sha1').update(file).digest().readUInt32BE(0) % count) + 1;
}

/** Errors that would skip or double-run a file: shard keys that are not 1..N, a file listed twice, a listed file that does not exist. */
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
  return problems;
}

/** Test files the map does not list; they run in their hashed shard. Refresh the map to give them a measured place. */
export function unlistedFiles(map, testFiles) {
  const listed = new Set(Object.values(map).flat());
  return testFiles.filter(file => !listed.has(file));
}

/** The files shard `shard` runs: its listed files plus the unlisted files that hash to it. */
export function shardFiles(map, shard, testFiles) {
  const count = Object.keys(map).length;
  const listed = new Set(Object.values(map).flat());
  const files = [...(map[shard] ?? [])];
  for (const file of testFiles) if (!listed.has(file) && hashedShard(file, count) === Number(shard)) files.push(file);
  return files.sort();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const shard = process.argv[2];
  const map = readMap();
  const testFiles = discoverTests();
  const problems = planProblems(map, testFiles);
  if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
  if (!map[shard]) { console.error(`No shard ${shard}; the map has ${Object.keys(map).length}`); process.exit(1); }
  const files = shardFiles(map, shard, testFiles);
  if (!files.length) { console.error(`Shard ${shard} has no test files`); process.exit(1); }
  console.log(files.join('\n'));
}
