import fs from 'node:fs/promises';
import type { Route } from '../../platform/routes.ts';
import { defineRoute } from '../../platform/routes.ts';
import { HttpError, readJson, sendJson } from '../../http.ts';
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
      // `headsetSize` is for the Debug Tests probe of a larger headset photo.
      const { headsetSize } = await readJson<{ headsetSize?: unknown }>(req);
      if (headsetSize !== undefined && !(Number.isInteger(headsetSize) && (headsetSize as number) >= 64 && (headsetSize as number) <= 8192)) throw new HttpError(400, 'The headset photo size is not valid');
      sendJson(res, 200, await service.capture(headsetSize as number | undefined));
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
    defineRoute('GET', 'screenshots/image', 'screenshots', 'wait', false, handle),
    // A photo is taken from the running app's own page or headset and reads no plugin files or services, so it does not wait
    // behind a plugin scan.
    defineRoute('POST', 'screenshots/capture', 'screenshots', 'independent', false, handle),
    // Deleting a photo reads and removes only its own files, so it does not wait for a plugin check.
    defineRoute('POST', 'screenshots/delete', 'screenshots', 'independent', false, handle),
    defineRoute('POST', 'screenshots/open-folder', 'screenshots', 'independent', false, handle)];
}
