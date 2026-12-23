#!/usr/bin/env node
// Rebuilds control-panel-shards.json from one CI run's control-panel shard logs, so the shards balance by measured time.
// Save each shard job's log first: gh run view <run> --repo <owner/name> --job <id> --log > <dir>/<name>.log
// Usage: node tools/pr-automation/refresh-control-panel-shards.mjs <logDir> [--shards N] [--write]
// Without --write it prints the balance and writes nothing.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { discoverTests, readMap } from './control-panel-shards.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const mapFile = path.join(here, 'control-panel-shards.json');
const norm = text => text.replace(/\\'/g, "'").replace(/\\"/g, '"').replace(/\s+/g, ' ');
const RESULT = /Z (✔|✖) (.*) \(([0-9.]+)ms\)\s*$/;

/** Each finished test in the logs, with its measured milliseconds. */
export function readResults(logDir) {
  const results = [];
  for (const name of readdirSync(logDir).filter(f => f.endsWith('.log'))) {
    for (const line of readFileSync(path.join(logDir, name), 'utf8').split(/\r?\n/)) {
      const match = RESULT.exec(line);
      if (match) results.push({ name: norm(match[2]), ms: Number(match[3]) });
    }
  }
  return results;
}

/**
 * Milliseconds per test file. A result goes to the file whose source has its exact title; a generated title goes to the
 * files containing its longest word-boundary prefix or suffix of 25 characters or more. Unmatched time is reported, not guessed.
 */
export function attribute(results, testDir, testFiles) {
  const sources = testFiles.map(file => [file, norm(readFileSync(path.join(testDir, file.replace(/^test\//, '')), 'utf8'))]);
  const titles = new Map();
  for (const [file, source] of sources) for (const match of source.matchAll(/\b(?:test|it)\(\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/g)) {
    const title = norm(match[2]);
    if (!titles.has(title)) titles.set(title, new Set());
    titles.get(title).add(file);
  }
  const hitsFor = key => sources.filter(([, source]) => source.includes(key)).map(([file]) => file);
  const perFile = new Map();
  const add = (file, ms) => perFile.set(file, (perFile.get(file) ?? 0) + ms);
  let total = 0, unmatched = 0;
  for (const { name, ms } of results) {
    total += ms;
    const exact = titles.get(name);
    if (exact) { for (const file of exact) add(file, ms / exact.size); continue; }
    const words = name.split(' ');
    let hits = [];
    for (let i = 0; i < words.length && !hits.length; i++) { const key = words.slice(i).join(' '); if (key.length >= 25) hits = hitsFor(key); }
    for (let i = words.length; i > 0 && !hits.length; i--) { const key = words.slice(0, i).join(' '); if (key.length >= 25) hits = hitsFor(key); }
    if (hits.length) { for (const file of hits) add(file, ms / hits.length); } else unmatched += ms;
  }
  return { perFile, total, unattributedShare: total ? unmatched / total : 0 };
}

/** Greedy longest-first packing into `count` shards; files without a timing weigh the average timed file. */
export function balance(perFile, testFiles, count) {
  const timed = testFiles.filter(file => perFile.get(file) > 0);
  const average = timed.reduce((sum, file) => sum + perFile.get(file), 0) / Math.max(timed.length, 1);
  const weight = file => (perFile.get(file) > 0 ? perFile.get(file) : average);
  const order = [...testFiles].sort((a, b) => weight(b) - weight(a) || (a < b ? -1 : 1));
  const shards = Array.from({ length: count }, () => ({ load: 0, files: [] }));
  for (const file of order) {
    const shard = shards.reduce((least, candidate) => (candidate.load < least.load ? candidate : least));
    shard.files.push(file); shard.load += weight(file);
  }
  return Object.fromEntries(shards.map((shard, index) => [String(index + 1), shard.files.sort()]));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const logDir = args.find(arg => !arg.startsWith('--'));
  if (!logDir) { console.error('Usage: refresh-control-panel-shards.mjs <logDir> [--shards N] [--write]'); process.exit(2); }
  const current = readMap(mapFile);
  const shardsArg = args.indexOf('--shards');
  const count = shardsArg >= 0 ? Number(args[shardsArg + 1]) : Object.keys(current).length;
  const testDir = path.resolve(here, '../../packages/control-panel/test');
  const testFiles = discoverTests();
  const { perFile, total, unattributedShare } = attribute(readResults(logDir), testDir, testFiles);
  const map = balance(perFile, testFiles, count);
  const load = Object.entries(map).map(([shard, files]) => `${shard}: ${files.length} files, ${(files.reduce((sum, file) => sum + (perFile.get(file) ?? 0), 0) / 60000).toFixed(2)} min summed`);
  console.log(load.join('\n'));
  console.log(`measured ${(total / 60000).toFixed(1)} min of test time; ${(100 * unattributedShare).toFixed(1)}% not attributed to a file`);
  if (process.argv.includes('--write')) {
    writeFileSync(mapFile, JSON.stringify(map, null, 2) + '\n');
    console.log(`wrote ${mapFile}`);
  } else console.log('dry run: pass --write to replace the map');
}
