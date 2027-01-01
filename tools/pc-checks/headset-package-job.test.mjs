import assert from 'node:assert/strict';
import { test } from 'node:test';
import { packageJob } from './headset-package.mjs';

test('failed headset package jobs log each redacted line and the failure', async () => {
  const lines = [];
  const run = { port: 12, id: 'demo', log: { record: line => lines.push(line) } };
  const api = async (_port, method) => method === 'POST' ? { id: 7 } : {
    state: 'failed', error: 'Build failed at C:/Users/Example/private',
    lines: ['first output', 'second output C:/Users/Example/secret', 'third output'],
  };
  await assert.rejects(packageJob(run, api, async () => {}, {}, '1.0.0'), /Headset package did not finish/);
  assert.match(lines.join(' | '), /first output/);
  assert.ok(lines.join(' | ').includes('second output [path omitted]'));
  assert.match(lines.join(' | '), /third output/);
  assert.match(lines.join(' | '), /failed/);
  assert.doesNotMatch(lines.join(' | '), /Example|secret|private/);
});

test('a refused package request logs the status and error redacted', async () => {
  const lines = [];
  const run = { port: 12, id: 'demo', log: { record: line => lines.push(line) } };
  await assert.rejects(packageJob(run, async () => { throw Object.assign(new Error('answered 409: Failed at C:/Users/Example/file'), { status: 409 }); }, async () => {}, {}, '1.0.0'));
  assert.match(lines.join(' | '), /409/);
  assert.ok(lines.join(' | ').includes('[path omitted]'));
  assert.doesNotMatch(lines.join(' | '), /Example/);
});

test('the job stream retains output omitted from a trimmed job snapshot', async () => {
  const lines = [], emitted = Array.from({ length: 2505 }, (_, i) => `[package stderr] line ${i}`);
  let listener, stopped = false;
  const watch = (id, onLine) => { assert.equal(id, 'demo'); listener = onLine; return () => { stopped = true; }; };
  const api = async (_port, method) => {
    if (method === 'POST') { emitted.forEach(line => listener(line)); return { id: 8 }; }
    return { state: 'failed', error: 'failed', lines: emitted.slice(-2000) };
  };
  const run = { port: 12, id: 'demo', log: { record: line => lines.push(line) } };
  await assert.rejects(packageJob(run, api, async () => {}, {}, '1.0.0', watch));
  assert.equal(lines.filter(line => line.startsWith('Package job line: ')).length, emitted.length);
  assert.ok(lines.some(line => line.includes('line 0')));
  assert.ok(lines.some(line => line.includes('line 2504')));
  assert.equal(stopped, true);
});
