// Intent: XR2-968 pc-capture. The viewer seeks by byte range and saves one eye of a stereo clip; the routes serve exactly
// the stored bytes, refuse ranges outside the file, export the eye that was asked for and name no file outside the store.
import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { temporaryDirectory } from '@xr-build/test-runner/temp';
import { HttpError, sendJson } from '../src/http.ts';
import { parseRange, screenshotRoutes } from '../src/features/screenshots/routes.ts';
import { ScreenshotService } from '../src/features/screenshots/service.ts';
import { inspectFragments } from '../src/mp4.ts';

const FIXTURE = path.join(import.meta.dirname, 'fixtures', 'video', 'sbs-red-blue.mp4');

test('a range header is read as bytes of the file, or refused', () => {
  assert.deepEqual(parseRange('bytes=0-99', 1000), { start: 0, end: 99 });
  assert.deepEqual(parseRange('bytes=900-', 1000), { start: 900, end: 999 });
  assert.deepEqual(parseRange('bytes=-100', 1000), { start: 900, end: 999 });
  assert.deepEqual(parseRange('bytes=990-5000', 1000), { start: 990, end: 999 });
  for (const bad of ['bytes=1000-', 'bytes=50-10', 'bytes=-', 'items=0-1', 'bytes=0-1,5-6']) assert.equal(parseRange(bad, 1000), null, bad);
});

async function serve(t: TestContext) {
  const userRoot = await temporaryDirectory(t, { prefix: 'video-routes' }), workspace = await temporaryDirectory(t, { prefix: 'ws' });
  const service = new ScreenshotService({ workspace, userRoot, run: () => ({ phase: 'idle', projectId: null }), capturePreviewPage: async () => new Uint8Array(), captureHostPage: async () => ({ stereo: false }), captureHeadset: async () => {}, openFolder: async () => {} });
  const routes = screenshotRoutes(service);
  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1'), route = routes.find(r => r.method === req.method && `/api/${r.path}` === url.pathname);
    if (!route) { res.writeHead(404).end(); return; }
    Promise.resolve(route.handle({ method: req.method!, path: route.path, params: {}, url, req, res })).catch(error => {
      if (!res.headersSent) sendJson(res, error instanceof HttpError ? error.status : 500, { error: (error as Error).message }); else res.destroy();
    });
  }).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise<void>(resolve => server.close(() => resolve())));
  const record = await service.video.store.begin({ app: 'Cube', appName: 'Cube', platform: 'station', layout: 'sbs', width: 320, height: 120 });
  await fs.copyFile(FIXTURE, service.video.store.filePath(record));
  await service.video.store.finish(record, { durationMs: 2000 });
  return { base: `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/screenshots`, id: record.id, service, file: service.video.store.filePath(record) };
}

test('the video route serves the whole file, any byte range of it and a 416 outside it', async t => {
  const { base, id, file } = await serve(t), whole = await fs.readFile(file);
  const all = await fetch(`${base}/video?id=${id}`);
  assert.deepEqual([all.status, all.headers.get('content-type'), all.headers.get('accept-ranges')], [200, 'video/mp4', 'bytes']);
  assert.deepEqual(Buffer.from(await all.arrayBuffer()), whole);
  const middle = await fetch(`${base}/video?id=${id}`, { headers: { range: 'bytes=800-1799' } });
  assert.equal(middle.status, 206);
  assert.equal(middle.headers.get('content-range'), `bytes 800-1799/${whole.length}`);
  assert.deepEqual(Buffer.from(await middle.arrayBuffer()), whole.subarray(800, 1800));
  const tail = await fetch(`${base}/video?id=${id}`, { headers: { range: 'bytes=-100' } });
  assert.deepEqual(Buffer.from(await tail.arrayBuffer()), whole.subarray(whole.length - 100));
  const beyond = await fetch(`${base}/video?id=${id}`, { headers: { range: `bytes=${whole.length}-` } });
  assert.deepEqual([beyond.status, beyond.headers.get('content-range')], [416, `bytes */${whole.length}`]);
});

test('a video id outside the store is not found', async t => {
  const { base } = await serve(t);
  for (const id of ['20261230-100000-station-zzzz', '../../secret', '']) assert.equal((await fetch(`${base}/video?id=${encodeURIComponent(id)}`)).status, 404, id);
});

test('saving an eye returns a half-width MP4 of the recorded clip; a mono clip has none to choose', async t => {
  const { base, id, service } = await serve(t);
  const left = await fetch(`${base}/video-eye?id=${id}&eye=left`);
  assert.equal(left.status, 200);
  assert.match(left.headers.get('content-disposition') ?? '', new RegExp(`${id}-left\\.mp4`));
  const file = path.join(await temporaryDirectory(t, { prefix: 'eye' }), 'left.mp4');
  await fs.writeFile(file, Buffer.from(await left.arrayBuffer()));
  assert.deepEqual([(await inspectFragments(file))?.width, (await inspectFragments(file))?.fragments], [160, 4]);
  assert.equal((await fetch(`${base}/video-eye?id=${id}&eye=middle`)).status, 400);
  const mono = await service.video.store.begin({ app: 'Cube', appName: 'Cube', platform: 'desktop', layout: 'single', width: 320, height: 120 });
  await fs.copyFile(FIXTURE, service.video.store.filePath(mono));
  await service.video.store.finish(mono, { durationMs: 2000 });
  assert.equal((await fetch(`${base}/video-eye?id=${mono.id}&eye=left`)).status, 409);
});

test('deleting a video removes its file and record', async t => {
  const { base, id, service } = await serve(t);
  const response = await fetch(`${base}/video-delete`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id }) });
  assert.equal(response.status, 200);
  assert.deepEqual(await service.video.list(), []);
});
