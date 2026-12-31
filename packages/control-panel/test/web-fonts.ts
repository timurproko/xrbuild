import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// The panel pages link their web fonts from these hosts. Test Chrome fails every outside request (browser-launch.ts), so
// the fixture answers these itself with the vendored copies of the panel's fonts: layout checks and screenshots see the
// fonts people see, and no request leaves the machine.
const WEB_FONT_STYLES = 'https://fonts.googleapis.com/', WEB_FONT_FILES = 'https://fonts.gstatic.com/';
const WEB_FONT_PACKAGES = ['panel-font-sans', 'panel-font-mono'];
let webFontData: Promise<{ styles: Buffer; files: Map<string, Buffer> }> | undefined;
const readWebFonts = () => webFontData ??= (async () => {
  const root = fileURLToPath(new URL('../../../third_party/', import.meta.url));
  let styles = '';
  const files = new Map<string, Buffer>();
  for (const id of WEB_FONT_PACKAGES) {
    const listed = Object.keys(JSON.parse(await readFile(path.join(root, id, 'vendored.json'), 'utf8')).files);
    for (const file of listed) {
      const bytes = await readFile(path.join(root, id, 'files', file));
      // A stylesheet names its font files relative to itself, so they are served from the font host below its package.
      if (file.endsWith('.css')) styles += bytes.toString('utf8').replaceAll('url(./', `url(${WEB_FONT_FILES}${id}/`);
      else files.set(`${id}/${file}`, bytes);
    }
  }
  return { styles: Buffer.from(styles), files };
})();

/**
 * Answers web font requests on a browser-wide DevTools connection of its own, so it reaches every page, frame and
 * prerendered page, and a test's own Fetch interception on its page stays its own. `ready` settles once interception is
 * on and rejects if it cannot start.
 */
export function serveWebFonts(url: string, timeoutMs: number) {
  const fonts = readWebFonts(), connection = new WebSocket(url);
  let id = 1;
  const send = (method: string, params: object) => connection.send(JSON.stringify({ id: ++id, method, params }));
  const ready = new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Web font interception did not start within the startup deadline')), timeoutMs);
    const fail = (error: Error) => { clearTimeout(timer); reject(error); };
    connection.addEventListener('open', () => connection.send(JSON.stringify({ id: 1, method: 'Fetch.enable',
      params: { patterns: [{ urlPattern: `${WEB_FONT_STYLES}*` }, { urlPattern: `${WEB_FONT_FILES}*` }] } })), { once: true });
    connection.addEventListener('close', () => fail(new Error('Web font connection closed before interception started')), { once: true });
    connection.addEventListener('message', event => {
      const message = JSON.parse(String(event.data));
      if (message.id === 1) { if (message.error) fail(new Error(`Web font interception: ${message.error.message}`)); else { clearTimeout(timer); resolve(); } }
      if (message.method !== 'Fetch.requestPaused') return;
      const { requestId, request } = message.params as { requestId: string; request: { url: string } };
      const style = request.url.startsWith(WEB_FONT_STYLES);
      void fonts.then(({ styles, files }) => {
        const body = style ? styles : files.get(new URL(request.url).pathname.slice(1));
        if (!body) { send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }); return; }
        send('Fetch.fulfillRequest', { requestId, responseCode: 200, body: body.toString('base64'), responseHeaders: [
          { name: 'Content-Type', value: style ? 'text/css; charset=utf-8' : 'font/woff2' }, { name: 'Access-Control-Allow-Origin', value: '*' }] });
      });
    });
  });
  return { ready, close: () => connection.close() };
}
