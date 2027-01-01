import fs from 'node:fs/promises';
import type { Route } from '../../platform/routes.ts';
import { defineRoute } from '../../platform/routes.ts';
import { HttpError, readJson, sendJson } from '../../http.ts';
import { isHeadsetClock } from '../../headset-adb.ts';
import type { ScreenshotRoutePort } from './contracts.ts';

export function screenshotRoutes(service: ScreenshotRoutePort): Route[] {
  const handle: Route['handle'] = async ({ method, path, req, res }) => {
    const rest = path.split('/').slice(1);
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const named = async () => {
      const id = method === 'GET' ? url.searchParams.get('id') : (await readJson<{ id?: unknown }>(req)).id;
      const record = typeof id === 'string' ? await service.store.find(id) : null;
      if (!record) throw new HttpError(404, 'That screenshot is no longer there');
      return record;
    };
    const key = `${method} ${rest.join('/')}`;
    if (key === 'GET state') { sendJson(res, 200, service.captureState()); return { handled: true }; }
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
    if (key === 'POST delete') {
      const record = await named();
      await service.store.remove(record.id);
      sendJson(res, 200, { deleted: record.id });
      return { handled: true };
    }
    if (key === 'POST open-folder') {
      const body = await readJson<{ id?: unknown; take?: unknown }>(req);
      if (body.take !== undefined) {
        if (typeof body.take !== 'string') throw new HttpError(400, 'That recording is not known');
        await service.openTakeFolder(body.take);
        sendJson(res, 200, { opened: true });
        return { handled: true };
      }
      const record = typeof body.id === 'string' ? await service.store.find(body.id) : null;
      await service.openFolder(record);
      sendJson(res, 200, { opened: true });
      return { handled: true };
    }
    throw new HttpError(404, 'not found');
  };
  return [defineRoute('GET', 'screenshots/state', 'screenshots', 'independent', true, handle),
    defineRoute('GET', 'screenshots/list', 'screenshots', 'wait', false, handle),
    defineRoute('GET', 'screenshots/media-sync', 'screenshots', 'wait', false, handle),
    // A photo is taken from the running app's own page or headset, and the note's answer is one saved flag: neither reads plugin
    // files or services, so a photo does not wait behind a plugin scan.
    defineRoute('POST', 'screenshots/media-sync-note-ack', 'screenshots', 'independent', false, handle),
    defineRoute('GET', 'screenshots/image', 'screenshots', 'wait', false, handle),
    defineRoute('POST', 'screenshots/capture', 'screenshots', 'independent', false, handle),
    // Deleting a photo reads and removes only its own files, so it does not wait for a plugin check.
    defineRoute('POST', 'screenshots/delete', 'screenshots', 'independent', false, handle),
    defineRoute('POST', 'screenshots/open-folder', 'screenshots', 'independent', false, handle)];
}
