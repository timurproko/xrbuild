import fs from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { isVideoFormat } from '../../video-formats.ts';
import type { Route } from '../../platform/routes.ts';
import { defineRoute } from '../../platform/routes.ts';
import { HttpError, readJson, sendJson } from '../../http.ts';
import { isHeadsetClock } from '../../headset-adb.ts';
import type { ScreenshotRoutePort } from './contracts.ts';

/** `bytes=a-b`, `a-` or `-n` against a file of `size` bytes; null when the header is malformed or outside the file. */
export function parseRange(header: string, size: number): { start: number; end: number } | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match || (!match[1] && !match[2]) || size <= 0) return null;
  let start: number, end: number;
  if (!match[1]) { start = Math.max(0, size - Number(match[2])); end = size - 1; }
  else { start = Number(match[1]); end = match[2] ? Math.min(Number(match[2]), size - 1) : size - 1; }
  return start > end || start >= size ? null : { start, end };
}

export function screenshotRoutes(service: ScreenshotRoutePort): Route[] {
  const handle: Route['handle'] = async ({ method, path, req, res }) => {
    const rest = path.split('/').slice(1);
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    type Body = { id?: unknown; kind?: unknown; take?: unknown };
    let given: Promise<Body> | undefined;
    const bodyOf = () => given ??= method === 'GET' ? Promise.resolve<Body>({ id: url.searchParams.get('id') }) : readJson<Body>(req);
    const idOf = async () => (await bodyOf()).id;
    const named = async () => {
      const id = await idOf();
      const record = typeof id === 'string' ? await service.store.find(id) : null;
      if (!record) throw new HttpError(404, 'That screenshot is no longer there');
      return record;
    };
    const key = `${method} ${rest.join('/')}`;
    if (key === 'GET list') { sendJson(res, 200, await service.list()); return { handled: true }; }
    if (key === 'GET image') {
      const record = await named(), bytes = await fs.readFile(service.store.imagePath(record));
      res.writeHead(200, { 'content-type': record.file.endsWith('.jpg') ? 'image/jpeg' : 'image/png', 'content-length': bytes.length, 'cache-control': 'private, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' });
      res.end(bytes);
      return { handled: true };
    }
    if (key === 'POST capture') {
      const body = await readJson<{ waitForMediaSync?: unknown }>(req).catch(() => ({} as { waitForMediaSync?: unknown }));
      sendJson(res, 200, await service.capture({ waitForMediaSync: body.waitForMediaSync === true }));
      return { handled: true };
    }
    if (key === 'POST media-sync-note-ack') { await service.acknowledgeMediaSyncNote(); sendJson(res, 200, { acknowledged: true }); return { handled: true }; }
    if (key === 'GET media-sync') {
      const since = url.searchParams.get('since'), until = url.searchParams.get('until'), removed = url.searchParams.get('removedAfter');
      const removedAfter = removed === null ? null : Number(removed);
      if (!isHeadsetClock(since) || (until !== null && !isHeadsetClock(until)) || (removedAfter !== null && !(removedAfter >= 0 && removedAfter < 600))) throw new HttpError(400, 'since and until are headset clocks (epoch seconds) and removedAfter is seconds');
      sendJson(res, 200, { mediaSync: await service.mediaSyncWindow({ since, removedAfter, until }) });
      return { handled: true };
    }
    const clip = async () => {
      const id = await idOf();
      const record = typeof id === 'string' ? await service.video.store.find(id, service.video.activeId) : null;
      if (!record) throw new HttpError(404, 'That video is no longer there');
      return record;
    };
    // Delete and Show in folder act on the kind the caller selects: a photo and a video can share one id, so the id alone never picks the file.
    // An omitted kind is the legacy Photo call; a supplied one that is neither is refused rather than guessed.
    const selected = async () => {
      const { kind } = await bodyOf();
      if (kind !== undefined && kind !== 'video' && kind !== 'photo') throw new HttpError(400, 'Unknown capture kind');
      return kind === 'video' ? 'video' : 'photo';
    };
    if (key === 'POST delete') {
      if (await selected() === 'photo') {
        const record = await named();
        await service.store.remove(record.id);
        sendJson(res, 200, { deleted: record.id });
        return { handled: true };
      }
      const record = await clip();
      if (record.id === service.video.activeId) throw new HttpError(409, 'Stop the recording before deleting it');
      await service.video.store.remove(record).catch(() => { throw new HttpError(409, 'This video could not be deleted just now; try again'); });
      sendJson(res, 200, { deleted: record.id });
      return { handled: true };
    }
    if (key === 'POST open-folder') {
      const body = await bodyOf();
      if (body.take !== undefined) {
        if (typeof body.take !== 'string') throw new HttpError(400, 'That recording is not known');
        await service.openTakeFolder(body.take);
        sendJson(res, 200, { opened: true });
        return { handled: true };
      }
      if (await selected() === 'video') await service.openVideoFolder(await clip());
      else await service.openFolder(typeof body.id === 'string' ? await service.store.find(body.id) : null);
      sendJson(res, 200, { opened: true });
      return { handled: true };
    }
    if (key === 'POST video-start') {
      const asked = (await readJson<{ format?: unknown }>(req).catch(() => ({} as { format?: unknown }))).format;
      if (asked !== undefined && !isVideoFormat(asked)) throw new HttpError(400, 'That video format is not known');
      sendJson(res, 200, await service.video.start(asked));
      return { handled: true };
    }
    if (key === 'GET video-formats') { sendJson(res, 200, { formats: await service.videoFormats() }); return { handled: true }; }
    if (key === 'POST video-stop') { sendJson(res, 200, await service.video.stop()); return { handled: true }; }
    const finished = async () => {
      const record = await clip();
      if (record.state === 'recording' || record.id === service.video.activeId) throw new HttpError(409, 'Stop the recording before playing or saving it');
      return record;
    };
    if (key === 'GET video') {
      // The clip is read through one handle checked to be its reserved file, so a file put at its name since is never served.
      const record = await finished(), file = await service.video.store.openClip(record).catch(() => { throw new HttpError(404, 'That video is no longer there'); });
      try {
        const onDisk = (await file.stat().catch(() => { throw new HttpError(404, 'That video is no longer there'); })).size;
        // A clip ends where its last whole fragment does; a fragment the host was cut off in is never served, and a file shorter than that is no clip.
        const size = record.playableBytes ?? onDisk;
        if (onDisk < size) throw new HttpError(404, 'That video is no longer there');
        const header = { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'cache-control': 'private, no-cache', 'x-content-type-options': 'nosniff' };
        const asked = req.headers.range;
        const range = asked ? parseRange(asked, size) : { start: 0, end: size - 1 };
        if (!range) { res.writeHead(416, { ...header, 'content-range': `bytes */${size}` }); res.end(); return { handled: true }; }
        res.writeHead(asked ? 206 : 200, { ...header, 'content-length': range.end - range.start + 1, ...(asked ? { 'content-range': `bytes ${range.start}-${range.end}/${size}` } : {}) });
        await pipeline(file.createReadStream({ start: range.start, end: range.end, autoClose: false }), res).catch(() => {});
      } finally { await file.close().catch(() => {}); }
      return { handled: true };
    }
    throw new HttpError(404, 'not found');
  };
  return [defineRoute('GET', 'screenshots/list', 'screenshots', 'wait', false, handle),
    defineRoute('GET', 'screenshots/media-sync', 'screenshots', 'wait', false, handle),
    // A photo is taken from the running app's own page or headset, and the note's answer is one saved flag: neither reads plugin
    // files or services, so a photo does not wait behind a plugin scan.
    defineRoute('POST', 'screenshots/media-sync-note-ack', 'screenshots', 'independent', false, handle),
    defineRoute('GET', 'screenshots/image', 'screenshots', 'wait', false, handle),
    defineRoute('POST', 'screenshots/capture', 'screenshots', 'independent', false, handle),
    defineRoute('POST', 'screenshots/delete', 'screenshots', 'independent', false, handle),
    defineRoute('POST', 'screenshots/open-folder', 'screenshots', 'independent', false, handle),
    defineRoute('POST', 'screenshots/video-start', 'screenshots', 'sync', false, handle),
    defineRoute('GET', 'screenshots/video-formats', 'screenshots', 'wait', false, handle),
    defineRoute('POST', 'screenshots/video-stop', 'screenshots', 'sync', false, handle),
    defineRoute('GET', 'screenshots/video', 'screenshots', 'wait', false, handle)];
}
