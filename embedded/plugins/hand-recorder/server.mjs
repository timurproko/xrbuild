import { pathToFileURL } from 'node:url';
import { RecordingLibrary, LibraryError } from './library.mjs';
import { clipLimit } from './format.mjs';
import { RecordingPlayback } from './playback.mjs';

export async function createPanelExtension(context) {
  const api = await import(pathToFileURL(context.pluginApi).href);
  if (context.version !== 1 || api.PANEL_EXTENSION_VERSION !== 1) throw new Error('Input recorder needs panel extension version 1');
  let playback = null, readerModule = null, closed = false;
  const library = new RecordingLibrary(context.workspace, { active: () => playback?.activeId ?? null });
  const capability = context.capabilities?.recordedInputV1;
  const currentTarget = () => {
    const targets = capability?.targets().targets.filter(t => t.running && t.kind === 'hands') ?? [];
    return targets.length === 1 ? targets[0] : null;
  };
  if (capability?.version === 1) playback = new RecordingPlayback({ api, library, capability, signal: context.signal, currentTarget,
    async openRecording(file) {
      if (!readerModule) {
        const declaration = context.plugin.meta.exports?.['input-recording-reader'];
        if (!declaration || !context.plugin.sourceRoot) throw Error('Selected recorder reader export is unavailable');
        const readerFile = await api.containedPath(context.plugin.sourceRoot, declaration);
        readerModule = await import(pathToFileURL(readerFile).href);
      }
      return readerModule.openRecording(file);
    } });
  async function settings() {
    const state = await api.readUserPluginConfigState(context.workspace, context.plugin.id, context.plugin.meta.config ?? []);
    try { return { maxClipDurationSeconds: clipLimit(state.values.maxClipDurationSeconds) }; }
    catch (error) { throw new api.PanelExtensionError(error.message, 400); }
  }
  return {
    version: 1,
    browser: { entry: 'browser.mjs', files: ['browser.mjs', 'recorder.css'], styles: ['recorder.css'] },
    async request(action, method, body) {
      if (closed) throw new api.PanelExtensionError('Input recorder is closed', 409);
      try {
        if (action === 'state' && method === 'GET') {
          const state = playback?.state() ?? null, entries = await library.list();
          return { version: 1, ...await settings(), available: false, reason: 'Raw capture is delivered separately', playbackAvailable: !!currentTarget(), playback: state,
            entries: entries.map(entry => state?.selected?.id === entry.id && playback?.rangeDraft ? { ...entry, in: state.selected.in, out: state.selected.out } : entry) };
        }
        if (['select','play','stop','seek'].includes(action) && method === 'POST') {
          if (!playback) throw new api.PanelExtensionError('Recorded input playback is unavailable', 409);
          return await playback.dispatch(action, body);
        }
        if (action === 'range' && method === 'POST' && playback?.selected?.id === body?.id) { const result = await playback.dispatch(action, body); return { ...result.selected, playback: result }; }
        if (['rename', 'range', 'delete'].includes(action) && method === 'POST') { const result = await library.edit(action, body); playback?.metadataChanged(result); return result; }
        throw new api.PanelExtensionError('Recording operation is unavailable', 404);
      } catch (error) {
        if (error instanceof api.PanelExtensionError) throw error;
        if (error instanceof LibraryError) throw new api.PanelExtensionError(error.message, error.status);
        throw new api.PanelExtensionError(error.code === 'ENOENT' ? 'Recording no longer exists; reload the library' : String(error.message || 'Recording storage could not be read or changed').slice(0, 160), 409);
      }
    },
    busy() { return playback?.busy ?? false; },
    close() { closed = true; return playback?.close(); },
  };
}
