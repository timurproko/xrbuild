// Remove resolved baseline records, never admit a new violation.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { violations, key, repo } from './scan.mjs';
const file = new URL('./baseline.json', import.meta.url);
const baseline = JSON.parse(fs.readFileSync(file, 'utf8'));
const data = JSON.parse(fs.readFileSync(new URL('./data-reads.json', import.meta.url), 'utf8'));
const live = new Set(violations(repo, data).map(key));
assert.ok([...live].every(k => baseline.includes(k)), 'Fix new violations before pruning the baseline.');
const next = baseline.filter(k => live.has(k));
fs.writeFileSync(file, JSON.stringify(next, null, 2) + '\n');
console.log(`Removed ${baseline.length - next.length} resolved boundary records; ${next.length} remain.`);
