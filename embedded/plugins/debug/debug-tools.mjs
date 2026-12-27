// The debug plugin's panel tools (export `debug-module`): serves its browser modules under /debug/tools/ and the
// workspace preset API under /api/debug/presets. The core panel owns the /debug/ page, its route and menu entry;
// this module owns the card library, the board and the preset store.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createPresetStore, PresetStoreError } from './preset-store.mjs';
import { compositionPresets, overlayDefaults, resolveAppPreset, shownPreset } from './browser/presets.mjs';

const BROWSER = path.join(path.dirname(fileURLToPath(import.meta.url)), 'browser');
/** Browser modules: the card library and topic client are standalone (the later in-app overlay loads them). */
export const BROWSER_FILES = Object.freeze({ 'cards.mjs': 'text/javascript', 'client.mjs': 'text/javascript', 'board.mjs': 'text/javascript', 'presets.mjs': 'text/javascript', 'debug.css': 'text/css', 'topic-sources.mjs': 'text/javascript', 'dom-controls.mjs': 'text/javascript' });
const MAX_BODY = 128 * 1024;

function send(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(value));
}
async function body(req) {
  const chunks = []; let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new PresetStoreError(413, 'Request body too large.');
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); }
  catch { throw new PresetStoreError(400, 'Invalid JSON body.'); }
}

/** context: the panel's plugin service context ({ plugin: { configDir }, workspace, core }). */
export function createDebugTools(context) {
  const configDir = context?.plugin?.configDir ?? path.join(context.workspace, 'config', 'plugins', 'debug');
  const store = createPresetStore(configDir);
  return {
    store,
    overlayDirectory() { return BROWSER; },
    async listPresets() { return (await store.read()).document.presets.map(({id,name}) => ({id,name})); },
    // Apps get each card's item choices on the card itself (`hide`), so the overlay and packages need no preset-wide map.
    async resolvePreset(choice) { const { preset } = resolveAppPreset((await store.read()).document, choice); return preset && shownPreset(preset); },
    /**
     * The layouts an app's references name, from one read: in stable composition order, with the shared overlay options and ids that
     * name nothing. Without ids: every stored layout. The defaults shown for a missing or damaged library are not stored
     * layouts, so no reference resolves to them.
     */
    async resolveLayouts(ids) {
      const state = await store.read(), stored = state.stored ? compositionPresets(state.document) : [];
      const layouts = ids ? stored.filter(layout => ids.includes(layout.id)) : stored;
      return { revision: state.revision, layouts: layouts.map(shownPreset), overlay: { ...overlayDefaults(state.document) }, missingIds: (ids ?? []).filter(id => !stored.some(layout => layout.id === id)) };
    },
    status() { return { presets: store.file }; },
    async handle(req, res) {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      const method = req.method ?? 'GET';
      if (url.pathname.startsWith('/debug/tools/')) {
        const name = url.pathname.slice('/debug/tools/'.length);
        if (!Object.hasOwn(BROWSER_FILES, name)) return false;
        if (!['GET', 'HEAD'].includes(method)) { res.writeHead(405).end(); return true; }
        const source = await fs.readFile(name === 'dom-controls.mjs' ? context.controlsFile ?? (await import(pathToFileURL(context.pluginApi ?? process.env.XRB_PLUGIN_API ?? path.join(context.core,'packages/plugin-api/index.ts')).href)).panelBrowserFile('dom-controls.js') : path.join(BROWSER, name));
        res.writeHead(200, { 'Content-Type': `${BROWSER_FILES[name]}; charset=utf-8`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
        res.end(method === 'HEAD' ? undefined : source);
        return true;
      }
      try {
        if (url.pathname === '/api/debug/presets') {
          if (method === 'GET') { send(res, 200, await store.read()); return true; }
          if (method === 'PUT') { const value = await body(req); send(res, 200, await store.write(value.document, value.revision)); return true; }
          res.writeHead(405).end(); return true;
        }
        const action = { '/api/debug/presets/reset': value => store.reset(value.revision), '/api/debug/presets/initialize': value => store.initialize(value.revision), '/api/debug/presets/create': value => store.create(value) }[url.pathname];
        if (action) {
          if (method !== 'POST') { res.writeHead(405).end(); return true; }
          send(res, 200, await action(await body(req) ?? {})); return true;
        }
      } catch (error) {
        const status = error instanceof PresetStoreError ? error.status : error?.code === 'invalid-presets' ? 400 : 500;
        send(res, status, { error: error.message }); return true;
      }
      return false;
    },
    close() {},
  };
}
