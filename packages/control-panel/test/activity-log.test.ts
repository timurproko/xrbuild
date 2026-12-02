import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { ACTIVITY_KEEP, ACTIVITY_TEXT_MAX, ActivityLog, ActivityRejected, validActivity } from '../src/activity-log.ts';
import { REPO } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { createServer } from '../src/server.ts';

test('activity lines are validated, capped, deduplicated per source and bounded', () => {
  const heard: unknown[] = [];
  let clock = 1000;
  const log = new ActivityLog(entry => heard.push(entry), 3, () => clock++);
  assert.deepEqual(validActivity({ source: 'hands', text: '  Started  ' }), { source: 'hands', level: 'info', text: 'Started' });
  for (const bad of [null, [], { source: 'app', text: 'x' }, { source: 'hands', level: 'debug', text: 'x' }, { source: 'hands', text: '   ' }, { source: 'hands', text: 7 }])
    assert.throws(() => validActivity(bad), ActivityRejected, JSON.stringify(bad));
  assert.equal(validActivity({ source: 'hands', text: 'x'.repeat(ACTIVITY_TEXT_MAX + 50) }).text.length, ACTIVITY_TEXT_MAX);
  assert.equal(ACTIVITY_KEEP, 1000);

  const first = log.append({ source: 'hands', text: 'Mesh: connected' });
  assert.deepEqual(first, { id: 1, time: 1000, source: 'hands', level: 'info', text: 'Mesh: connected' });
  assert.equal(log.append({ source: 'hands', text: 'Mesh: connected' }), null, 'the same line twice in a row is kept once');
  assert.ok(log.append({ source: 'hands', level: 'warn', text: 'Mesh: connected' }), 'a different level is a new line');
  assert.ok(log.append({ source: 'panel', text: 'Mesh: connected' }), 'other sources do not deduplicate against it');
  assert.ok(log.append({ source: 'hands', text: 'Stopped' }));
  assert.deepEqual(log.list().map(entry => entry.id), [2, 3, 4], 'only the newest lines are kept');
  assert.equal(heard.length, 4, 'every appended line is announced');
  log.list()[0].text = 'changed';
  assert.notEqual(log.list()[0].text, 'changed', 'list returns copies');
  log.clear();
  assert.deepEqual(log.list(), []);
  assert.equal(log.append({ source: 'hands', text: 'After clear' })?.id, 5, 'ids keep increasing after a clear');
});

/** Raw request with explicit Origin (fetch sets its own). */
function request(port: number, method: string, route: string, body?: string, origin: string | null = `http://127.0.0.1:${port}`) {
  return new Promise<{ status: number; json: any }>((resolve, reject) => {
    const headers: Record<string, string> = { host: `127.0.0.1:${port}`, 'content-type': 'application/json' };
    if (origin) headers.origin = origin;
    const req = http.request({ host: '127.0.0.1', port, path: route, method, headers }, res => {
      const chunks: Buffer[] = []; res.on('data', c => chunks.push(c));
      res.on('end', () => { const text = Buffer.concat(chunks).toString('utf8'); let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ } resolve({ status: res.statusCode ?? 0, json }); });
    });
    req.on('error', reject); req.end(body);
  });
}

test('activity routes list, append, refuse foreign or invalid lines, clear, and stream each new line', { timeout: 30000 }, async t => {
  const artifacts = path.join(REPO, '.artifacts'); await fs.mkdir(artifacts, { recursive: true });
  const root = await fs.mkdtemp(path.join(artifacts, 'activity-')), repo = path.join(root, 'core'), workspace = path.join(root, 'workspace');
  await fs.mkdir(repo); await fs.mkdir(workspace);
  const port = await freePort(), server = createServer({ repo, workspace, port });
  await new Promise<void>(resolve => server.server.listen(port, '127.0.0.1', resolve));
  t.after(async () => { await server.close(); await fs.rm(root, { recursive: true, force: true, maxRetries: 5 }); });

  // The live stream: one `activity` event per appended line.
  const streamed: string[] = [];
  const events = http.get({ host: '127.0.0.1', port, path: '/api/events', headers: { host: `127.0.0.1:${port}` } }, res => res.setEncoding('utf8').on('data', (chunk: string) => streamed.push(chunk)));
  t.after(() => events.destroy());
  for (let i = 0; i < 100 && !server.hub.size; i++) await new Promise(resolve => setTimeout(resolve, 20));

  assert.deepEqual((await request(port, 'GET', '/api/activity')).json, { entries: [] });
  const added = await request(port, 'POST', '/api/activity', JSON.stringify({ source: 'hands', level: 'warn', text: 'Mesh: could not connect' }));
  assert.equal(added.status, 200);
  assert.equal(added.json.entry.text, 'Mesh: could not connect');
  assert.equal((await request(port, 'POST', '/api/activity', JSON.stringify({ source: 'hands', level: 'warn', text: 'Mesh: could not connect' }))).json.entry, null, 'a repeat is accepted but not kept');
  assert.equal((await request(port, 'POST', '/api/activity', JSON.stringify({ source: 'app', text: 'x' }))).status, 400, 'unknown sources are refused');
  assert.equal((await request(port, 'POST', '/api/activity', JSON.stringify({ source: 'hands', level: 'fatal', text: 'x' }))).status, 400, 'unknown levels are refused');
  assert.equal((await request(port, 'POST', '/api/activity', '{')).status, 400, 'malformed JSON is refused');
  assert.equal((await request(port, 'POST', '/api/activity', JSON.stringify({ source: 'hands', text: 'x'.repeat(20000) }))).status, 413, 'oversized bodies are refused');
  assert.equal((await request(port, 'POST', '/api/activity', JSON.stringify({ source: 'hands', text: 'foreign' }), 'http://example.test')).status, 403, 'another origin cannot write');
  assert.equal((await request(port, 'POST', '/api/activity/clear', '{}', 'http://example.test')).status, 403, 'another origin cannot clear');
  const listed = (await request(port, 'GET', '/api/activity')).json.entries;
  assert.deepEqual(listed.map((entry: any) => [entry.source, entry.level, entry.text]), [['hands', 'warn', 'Mesh: could not connect']]);
  for (let i = 0; i < 100 && !streamed.join('').includes('event: activity'); i++) await new Promise(resolve => setTimeout(resolve, 20));
  const event = streamed.join('').split('\n\n').find(block => block.startsWith('event: activity'));
  assert.ok(event, 'the new line is streamed to open pages');
  assert.equal(JSON.parse(event!.split('\ndata: ')[1]).text, 'Mesh: could not connect');

  server.panel.activity.append({ source: 'hands', text: 'Server-side hand event' });
  assert.equal((await request(port, 'GET', '/api/activity')).json.entries.length, 2, 'server producers append to the same history');
  assert.equal((await request(port, 'POST', '/api/activity/clear', '{}')).status, 200);
  assert.deepEqual((await request(port, 'GET', '/api/activity')).json.entries, []);
});

test('the panel records its hand session lines in the activity history as source hands', async () => {
  // The session's own lines are covered behaviourally in hand-session-lifecycle.test.ts.
  const panel = await fs.readFile(new URL('../src/panel.ts', import.meta.url), 'utf8');
  assert.match(panel, /activity: \(level, text\) => \{ this\.activity\.append\(\{ source: 'hands', level, text \}\); \}/);
});
