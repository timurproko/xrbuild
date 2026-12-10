import { pathToFileURL } from 'node:url';
import { RecordingLibrary, LibraryError } from './library.mjs';
import { clipLimit } from './format.mjs';

export async function createPanelExtension(context) {
  const api = await import(pathToFileURL(context.pluginApi).href);
  if (context.version !== 1 || api.PANEL_EXTENSION_VERSION !== 1) throw new Error('Hand recorder needs panel extension version 1');
  const library = new RecordingLibrary(context.workspace);
  let closed = false;
  async function settings() {
    const state = await api.readUserPluginConfigState(context.workspace, context.plugin.id, context.plugin.meta.config ?? []);
    try { return { maxClipDurationSeconds: clipLimit(state.values.maxClipDurationSeconds) }; }
    catch (error) { throw new api.PanelExtensionError(error.message, 400); }
  }
  return {
    version: 1,
    browser: { entry: 'browser.mjs', files: ['browser.mjs', 'recorder.css'], styles: ['recorder.css'] },
    async request(action, method, body) {
      if (closed) throw new api.PanelExtensionError('Hand recorder is closed', 409);
      try {
        if (action === 'state' && method === 'GET') return { version: 1, ...await settings(), available: false, reason: 'Raw capture is delivered separately', entries: await library.list() };
        if (['rename', 'range', 'delete'].includes(action) && method === 'POST') return await library.edit(action, body);
        throw new api.PanelExtensionError('Recording operation is unavailable', 404);
      } catch (error) {
        if (error instanceof api.PanelExtensionError) throw error;
        if (error instanceof LibraryError) throw new api.PanelExtensionError(error.message, error.status);
        throw new api.PanelExtensionError(error.code === 'ENOENT' ? 'Recording no longer exists; reload the library' : 'Recording storage could not be read or changed; check the library files', 409);
      }
    },
    close() { closed = true; },
  };
}
