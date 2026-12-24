import assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { createServer } from '@xr-build/control-panel/dev';
import { REPO, dataDir } from '../src/env.ts';
import { freePort } from '../src/host-runner.ts';
import { HandTimelineStore, MAX_EVENTS, handTimelineEnvironment, parseHandTimeline, summarizeHandTimeline } from '../src/hand-timeline.ts';

const sample = {
  version: 1, drawToPaint: false, startQpcMs: 100, endQpcMs: 1100, drops: Array(16).fill(0), pageTailUnknown: true,
  events: [
    [6, 0, 0, 7, 0, 101, 0], [6, 0, 1, 7, 0, 102, 0], // same frame number, distinct cameras
    [7, 0, 9, 0, 7, 103, 0], [7, 0, 9, 1, 7, 103, 0], [8, 0, 9, 0, 0, 103, 112],
    [9, 0, 1, 9, 1, 113, 102], [10, 0, 1, 21, 0, 114, 0],
    [9, 0, 2, 0, 0, 115, 115], [10, 0, 2, 39, 0, 116, 0], // empty frame can replace pending live data
    [11, 1, 39, 0, 0, 120, 0], [11, 2, 21, 0, 0, 121, 0],
    [13, 1, 4, 0, 90, 124, 132], [14, 1, 4, 21, 0, 124, 0], [12, 1, 4, 1, 0, 127, 131], // old document is not a join
    [13, 2, 4, 0, 90, 124, 132], [14, 2, 4, 21, 0, 124, 0], [12, 2, 4, 1, 0, 127, 131],
    [13, 2, 5, 0, 90, 140, 0], [12, 2, 5, 0, 0, 144, 148], // replay: no live sample age or target
    [1, 1, 0, 0, 0, 220, 0], [2, 1, 1, 1, 0, 221, 0], [3, 1, 0, 0, 0, 223, 0],
    [4, 1, 1, 1, 0, 222, 223], [4, 2, 1, 1, 0, 227, 228], [4, 3, 2, 0, 0, 232, 233],
    [5, 1, 12, 5, 6, 222, 225], [5, 2, 13, 6, 7, 227, 230], [5, 3, 14, 7, 8, 232, 235],
  ],
};
const encode = (value: unknown) => Buffer.from(JSON.stringify(value));

test('export joins only exact IDs and distinguishes unsupported stages, partial images and unknown loss', () => {
  const trace = parseHandTimeline(encode({ ...sample, jointData: [[4, 5, 6]], cameraPath: 'not exported' }));
  assert.ok(!('jointData' in trace) && !('cameraPath' in trace));
  const summary = summarizeHandTimeline(trace);
  assert.equal(summary.drawToPaint, false);
  assert.equal(summary.pageTailUnknown, true);
  assert.equal(summary.drops.pageIpc, 0, 'unknown tail is not a claimed drop count');
  assert.deepEqual(summary.agesMs.cameraToRaw, { count: 2, p50: 11, p95: 12 });
  assert.deepEqual(summary.agesMs.observationAtDrawReturn, { count: 1, p50: 29, p95: 29 });
  assert.equal(summary.counts.targetsWithUnavailableClockMapping, 1);
  assert.equal(summary.rates.raw.hz, 2);
  assert.equal(summary.counts.partialPresents, 1);
  assert.equal(summary.rates.matchedImages.count, 1);
  const missing = summarizeHandTimeline(parseHandTimeline(encode({ ...sample, events: sample.events.filter(e => e[0] !== 11) })));
  assert.equal(missing.counts.wireWithoutAdmission, 2);
  assert.equal(missing.agesMs.observationAtDrawReturn.p50, null);
});

test('camera joins deduplicate repeated membership and bound distinct-pair expansion', () => {
  const raws = Array.from({ length: 2000 }, (_, i) => [9, 0, i + 1, 9, 0, 115, 0]);
  const repeated = summarizeHandTimeline(parseHandTimeline(encode({ ...sample, events: [
    [6, 0, 0, 7, 0, 101, 0], ...Array(2000).fill([7, 0, 9, 0, 7, 103, 0]), ...raws,
  ] })));
  assert.deepEqual(repeated.agesMs.cameraToRaw, { count: 2000, p50: 14, p95: 14 });
  assert.equal(repeated.counts.duplicateCameraMemberships, 1999);
  assert.equal(repeated.counts.cameraAgePairsOmitted, 0);

  const arrivals = Array.from({ length: 2000 }, (_, i) => [6, 0, 0, i + 1, 0, 101, 0]);
  const members = Array.from({ length: 2000 }, (_, i) => [7, 0, 9, 0, i + 1, 103, 0]);
  const saturated = summarizeHandTimeline(parseHandTimeline(encode({ ...sample, events: [...arrivals, ...members, ...raws] })));
  assert.deepEqual(saturated.agesMs.cameraToRaw, { count: 65536, p50: 14, p95: 14 });
  assert.equal(saturated.counts.cameraAgePairsOmitted, 4_000_000 - 65536);
  assert.equal(saturated.counts.duplicateCameraMemberships, 0);
  assert.equal(saturated.rates.raw.count, 2000, 'capping one join does not discard original records or other summary rows');
});

test('malformed telemetry and unbounded records cannot reach export', () => {
  assert.throws(() => parseHandTimeline(Buffer.alloc(12 * 1024 * 1024 + 1)), /bound/);
  assert.throws(() => parseHandTimeline(encode({ ...sample, events: Array(MAX_EVENTS + 1).fill(sample.events[0]) })), /Invalid/);
  assert.throws(() => parseHandTimeline(encode({ ...sample, events: [[11, 1, 2, 0, 0, 110, 'payload']] })), /event/);
  assert.throws(() => parseHandTimeline(encode({ ...sample, drawToPaint: true })), /Invalid/);
});

// The PC checks measure how evenly the drawn wrist steps from the export (docs/pc-checks.md).
test('a wrist record keeps its position and no other kind carries one', () => {
  // Draw 4 of document 2 drew hand 3 left of, below and in front of the panel centre; tracker pose 21 put it 1 mm further left.
  const drawn = [17, 2, 4, 3, 0, 127, 196, -42500, -7100, 310000], pose = [18, 2, 21, 3, 0, 102, 0, -43500, -7100, 310000];
  const trace = parseHandTimeline(encode({ ...sample, drops: Array(18).fill(0), events: [...sample.events, drawn, pose] }));
  assert.deepEqual(trace.events.slice(-2), [drawn, pose]);
  assert.equal(summarizeHandTimeline(trace).drops.poseWrist, 0);
  assert.equal(parseHandTimeline(encode(sample)).drops.length, 16, 'a host built before wrist records still exports');
  for (const event of [[17, 2, 4, 3, 0, 127, 196], [12, 2, 4, 1, 0, 127, 131, 0, 0, 0], [17, 2, 4, 3, 0, 127, 196, -42500.5, 0, 0], [16, 2, 4, 0, 0, 127, 0]])
    assert.throws(() => parseHandTimeline(encode({ ...sample, events: [event] })), /event/, JSON.stringify(event));
  assert.throws(() => parseHandTimeline(encode({ ...sample, drops: Array(17).fill(0) })), /Invalid/);
});

test('only explicit launches get a capture ticket; expiry publishes only to the same project and capture', async t => {
  assert.deepEqual(handTimelineEnvironment({ app_hand_timeline_ticket: 'ambient', OTHER: 'ok' }), { OTHER: 'ok' });
  assert.deepEqual(handTimelineEnvironment({}, 'opt-in'), { APP_HAND_TIMELINE_TICKET: 'opt-in' });
  const root = await temporaryDirectory(t, { prefix: 'hand-timeline' });
  const changes = new EventEmitter();
  const store = new HandTimelineStore(() => root, status => changes.emit(status?.phase ?? 'cleared'));
  t.after(() => store.close());
  const id = store.start('project');
  assert.match(id, /^[0-9a-f]{32}$/);
  assert.equal(store.download('project', id), null);
  const dir = path.join(root, `hand-timeline-${id}`);
  await fs.mkdir(dir);
  await fs.writeFile(path.join(dir, 'pending'), encode(sample));
  const ready = once(changes, 'ready', { signal: AbortSignal.timeout(6000) });
  await fs.rename(path.join(dir, 'pending'), path.join(dir, 'trace.json'));
  await ready; // no Stop: the finalized capture is picked up while the app can continue
  assert.equal(store.download('other', id), null);
  assert.equal(store.download('project', 'old-id'), null);
  assert.equal(store.download('project', id)?.summary?.counts.distinctSampledPublications, 1);
  const replacement = store.start('project');
  assert.equal(store.download('project', id), null);
  const unavailable = once(changes, 'unavailable', { signal: AbortSignal.timeout(6000) });
  store.stopped(replacement);
  await unavailable;
  assert.equal(store.download('project', replacement), null);
});

test('panel serves the download only for the owning project and completed run', async t => {
  const root = await temporaryDirectory(t, { prefix: 'timeline-server' });
  const previous = process.env.LOCALAPPDATA;
  process.env.LOCALAPPDATA = root;
  try {
    for (const id of ['one', 'two']) {
      const dir = path.join(root, 'projects', 'unsorted', id);
      await fs.mkdir(dir, { recursive: true });
      await fs.writeFile(path.join(dir, 'app.json'), JSON.stringify({ name: id, entry: 'dist' }));
    }
    const port = await freePort(), app = createServer({ repo: REPO, workspace: root, port });
    const base = `http://127.0.0.1:${port}/api/projects`;
    await new Promise<void>(resolve => app.server.listen(port, '127.0.0.1', resolve));
    try {
      const project = await fetch(`${base}/one`);
      assert.equal(project.status, 200);
      const { id: owner } = await project.json();
      const id = app.panel.runner.handTimelines.start(owner);
      const route = `${base}/${encodeURIComponent(owner)}/hand-timeline/${id}`;
      assert.equal((await fetch(route)).status, 404);
      const dir = path.join(dataDir(), `hand-timeline-${id}`);
      await fs.mkdir(dir, { recursive: true });
      await fs.writeFile(path.join(dir, 'trace.json'), encode({ ...sample, joints: ['not a timing field'] }));
      const ready = new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => { app.panel.runner.off('state', state); reject(new Error('Timeline not ready')); }, 6000);
        function state(run: ReturnType<typeof app.panel.runner.state>) {
          if (run.handTimeline?.phase !== 'ready') return;
          clearTimeout(timer); app.panel.runner.off('state', state); resolve();
        }
        app.panel.runner.on('state', state);
      });
      app.panel.runner.handTimelines.stopped(id);
      await ready;
      const response = await fetch(route);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('content-disposition'), 'attachment; filename="hand-timeline.json"');
      assert.equal(response.headers.get('cache-control'), 'no-store');
      const body = await response.json();
      assert.equal(body.summary.counts.distinctSampledPublications, 1);
      assert.ok(!('joints' in body));
      assert.equal((await fetch(`${base}/two/hand-timeline/${id}`)).status, 404);
    } finally { await app.close(); }
  } finally {
    if (previous === undefined) delete process.env.LOCALAPPDATA;
    else process.env.LOCALAPPDATA = previous;
  }
});
