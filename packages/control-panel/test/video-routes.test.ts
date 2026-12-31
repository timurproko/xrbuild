// Intent: XR2-968 pc-capture. The viewer seeks by byte range and saves one eye of a stereo clip; the routes serve exactly
// the stored bytes, refuse ranges outside the file, stage and stream the eye that was asked for and name no file outside the store.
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
import { EyeExportError, type Eye } from '../src/eye-export.ts';

const FIXTURE = path.join(import.meta.dirname, 'fixtures', 'video', 'sbs-tagged.mp4');

test('a range header is read as bytes of the file, or refused', () => {
  assert.deepEqual(parseRange('bytes=0-99', 1000), { start: 0, end: 99 });
  assert.deepEqual(parseRange('bytes=900-', 1000), { start: 900, end: 999 });
  assert.deepEqual(parseRange('bytes=-100', 1000), { start: 900, end: 999 });
  assert.deepEqual(parseRange('bytes=990-5000', 1000), { start: 990, end: 999 });
  for (const bad of ['bytes=1000-', 'bytes=50-10', 'bytes=-', 'items=0-1', 'bytes=0-1,5-6']) assert.equal(parseRange(bad, 1000), null, bad);
});

type ExportStandIn = (input: string, output: string, eye: Eye, signal: AbortSignal, maxBytes?: number) => Promise<void>;

async function serve(t: TestContext, exportEye?: ExportStandIn) {
  const userRoot = await temporaryDirectory(t, { prefix: 'video-routes' }), workspace = await temporaryDirectory(t, { prefix: 'ws' });
  const service = new ScreenshotService({ workspace, userRoot, run: () => ({ phase: 'idle', projectId: null }), capturePreviewPage: async () => new Uint8Array(), captureHostPage: async () => ({ stereo: false }), captureHeadset: async () => {}, openFolder: async () => {}, exportEye });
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
  // The host was cut off inside one more fragment: its header and a few bytes follow the clip's seek index.
  await fs.appendFile(service.video.store.filePath(record), Buffer.concat([Buffer.from([0, 0, 19, 136]), Buffer.from('moof'), Buffer.alloc(40)]));
  const kept = await service.video.store.finish(record, {});
  return { playable: kept!.playableBytes!, base: `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/screenshots`, id: record.id, service, file: service.video.store.filePath(record) };
}

test('the video route serves the whole file, any byte range of it, a 416 outside it and a 404 for an id outside the store', async t => {
  const { base, id, file, playable } = await serve(t), onDisk = await fs.readFile(file), whole = onDisk.subarray(0, playable);
  assert.equal(playable, (await fs.stat(FIXTURE)).size, 'the clip is served with its seek index and without the cut-off fragment');
  assert.ok(playable < onDisk.length);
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
  for (const other of ['20261230-100000-station-zzzz', '../../secret', '']) assert.equal((await fetch(`${base}/video?id=${encodeURIComponent(other)}`)).status, 404, `an id outside the store: ${other}`);
});

test('saving an eye stages the export in the user folder, streams it and removes it; a mono clip has none to choose', async t => {
  const calls: { input: unknown; eye: Eye; stagedIn: string; maxBytes?: number }[] = [];
  const { base, id, service, file } = await serve(t, async (input, output, eye, _signal, maxBytes) => {
    calls.push({ input, eye, stagedIn: path.dirname(path.dirname(output)), maxBytes });
    await fs.writeFile(output, Buffer.from(`only the ${eye} eye`));
  });
  const left = await fetch(`${base}/video-eye?id=${id}&eye=left`);
  assert.equal(left.status, 200);
  assert.match(left.headers.get('content-disposition') ?? '', new RegExp(`${id}-left\\.mp4`));
  assert.equal(await left.text(), 'only the left eye');
  assert.deepEqual(calls.map(call => [typeof call.input, call.eye]), [['object', 'left']], 'the export is fed from the verified handle, not from a name');
  assert.ok((calls[0].maxBytes ?? 0) >= (await fs.stat(file)).size, 'the export is given the free space it may use, never less than its input');
  assert.equal(calls[0].stagedIn, service.video.store.exportRoot, 'staged beside the library, not in the shared temp folder');
  for (let waited = 0; waited < 2000 && (await fs.readdir(service.video.store.exportRoot)).length; waited += 20) await new Promise(resolve => setTimeout(resolve, 20));
  assert.deepEqual(await fs.readdir(service.video.store.exportRoot), [], 'the staged export is removed once sent');
  assert.equal((await fetch(`${base}/video-eye?id=${id}&eye=middle`)).status, 400);
  const mono = await service.video.store.begin({ app: 'Cube', appName: 'Cube', platform: 'desktop', layout: 'single', width: 320, height: 120 });
  await fs.copyFile(path.join(import.meta.dirname, 'fixtures', 'video', 'sbs-red-blue.mp4'), service.video.store.filePath(mono));
  await service.video.store.finish(mono, {});
  assert.equal((await fetch(`${base}/video-eye?id=${mono.id}&eye=left`)).status, 409);
  assert.equal(calls.length, 1, 'a mono clip never reaches the encoder');
});

test('a failed export answers with its reason and leaves nothing staged; a closed download stops the export', async t => {
  let aborted = false;
  const { base, id, service } = await serve(t, async (_input, output, eye, signal) => {
    await fs.writeFile(output, Buffer.from('partial'));
    if (eye === 'right') throw new EyeExportError('No H.264 encoder is available on this PC.');
    await new Promise<void>(resolve => signal.addEventListener('abort', () => { aborted = true; resolve(); }, { once: true }));
    throw new EyeExportError('The export was cancelled');
  });
  const refused = await fetch(`${base}/video-eye?id=${id}&eye=right`);
  assert.deepEqual([refused.status, (await refused.json() as { error: string }).error], [409, 'No H.264 encoder is available on this PC.']);
  // A browser that downloads the address itself saves only an answer that is a success carrying an attachment; a refusal is neither.
  assert.equal(refused.headers.get('content-disposition'), null);
  for (let waited = 0; waited < 2000 && (await fs.readdir(service.video.store.exportRoot)).length; waited += 20) await new Promise(resolve => setTimeout(resolve, 20));
  assert.deepEqual(await fs.readdir(service.video.store.exportRoot), []);
  const closed = new AbortController();
  const pending = fetch(`${base}/video-eye?id=${id}&eye=left`, { signal: closed.signal }).catch(() => null);
  await new Promise(resolve => setTimeout(resolve, 100));
  closed.abort();
  await pending;
  for (let waited = 0; !aborted && waited < 2000; waited += 20) await new Promise(resolve => setTimeout(resolve, 20));
  assert.ok(aborted, 'the export hears that the download closed');
  for (let waited = 0; waited < 2000 && (await fs.readdir(service.video.store.exportRoot)).length; waited += 20) await new Promise(resolve => setTimeout(resolve, 20));
  assert.deepEqual(await fs.readdir(service.video.store.exportRoot), []);
});

// Intent: review finding contain-video-storage. The clip being written is neither played nor exported while it is the active one.
test('the active clip is not played or exported and a stopped one is', async t => {
  const { base, id, service } = await serve(t, async (_input, output) => { await fs.writeFile(output, Buffer.from('eye')); });
  let active: string | null = id;
  Object.defineProperty(service.video, 'activeId', { get: () => active, configurable: true });
  for (const url of [`${base}/video?id=${id}`, `${base}/video-eye?id=${id}&eye=left`]) assert.equal((await fetch(url)).status, 409, url);
  active = null;
  assert.equal((await fetch(`${base}/video?id=${id}`)).status, 200);
});

test('deleting a video removes its file and record', async t => {
  const { base, id, service } = await serve(t);
  const response = await fetch(`${base}/delete`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id }) });
  assert.equal(response.status, 200);
  assert.deepEqual(await service.video.list(), []);
});

// Intent: XR2-1065 finding serve-and-export-one-playable-clip at 740ce6c: a file shorter than its playable prefix is no clip, for playback and for an eye.
test('a clip shorter than its playable part is refused, never offered as a shorter download', async t => {
  const { base, id, file, playable } = await serve(t);
  await fs.truncate(file, playable - 1);
  for (const url of [`${base}/video?id=${id}`, `${base}/video-eye?id=${id}&eye=left`]) assert.equal((await fetch(url)).status, 404, url);
});

// Intent: XR2-1065 finding serve-and-export-one-playable-clip: the handle opened for a request is closed when the request cannot go on.
test('a playback request whose file cannot be read closes the handle it opened', async t => {
  const { base, id, service } = await serve(t);
  const open = service.video.store.openClip.bind(service.video.store);
  let opened = 0, closed = 0;
  service.video.store.openClip = async record => {
    const handle = await open(record), close = handle.close.bind(handle), stat = handle.stat.bind(handle);
    opened++;
    // Only the route's own plain stat fails; the store's identity check reads the same handle with a bigint stat.
    handle.stat = ((...args: unknown[]) => args.length ? stat(...args as []) : Promise.reject(new Error('the disk went away'))) as typeof handle.stat;
    handle.close = async () => { closed++; await close(); };
    return handle;
  };
  assert.equal((await fetch(`${base}/video?id=${id}`)).status, 404);
  assert.ok(opened > 0);
  assert.equal(closed, opened, 'every handle the request opened is closed');
});
