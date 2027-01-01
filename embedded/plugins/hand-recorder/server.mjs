import { pathToFileURL } from 'node:url';
import os from 'node:os';
import path from 'node:path';
import { LibraryError, handsPlace } from './library.mjs';
import { RecordingLibraries } from './library-set.mjs';
import { clipLimit } from './format.mjs';
import { RecordingPlayback } from './playback.mjs';
import { createRecorderCapture } from './recorder-capture.mjs';
import { sampleSkeleton } from './skeleton.mjs';

export async function createPanelExtension(context) {
  const api = await import(pathToFileURL(context.pluginApi).href);
  if (context.version !== 1 || api.PANEL_EXTENSION_VERSION !== 1) throw new Error('Recorder needs panel extension version 1');
  let playback = null, readerModule = null, closed = false, maxDurationSeconds = 120;
  // New takes always go to the person's own user folder, also when the open workspace has a `.xrbuild` of its own.
  const userHome = context.userHome ?? path.join(process.env.USERPROFILE || os.homedir(), '.xrbuild');
  const capture = createRecorderCapture({ ...context, workspace: handsPlace(userHome), settings: () => ({ maxDurationSeconds }) });
  const library = new RecordingLibraries({ workspace: context.workspace, userHome }, { active: () => capture.activeId ?? playback?.activeId ?? null });
  const capability = context.capabilities?.recordedInputV1;
  const currentTarget = () => {
    const targets = capability?.targets().targets.filter(t => t.running && (t.kind === 'hands' || t.kind === 'managed-app')) ?? [];
    return targets.length === 1 ? targets[0] : null;
  };
  async function openRecording(file) {
    if (!readerModule) {
      const declaration = context.plugin.meta.exports?.['input-recording-reader'];
      if (!declaration || !context.plugin.sourceRoot) throw Error('Selected recorder reader export is unavailable');
      const readerFile = await api.containedPath(context.plugin.sourceRoot, declaration);
      readerModule = await import(pathToFileURL(readerFile).href);
    }
    return readerModule.openRecording(file);
  }
  if (capability?.version === 1) playback = new RecordingPlayback({ api, library, capability, signal: context.signal, currentTarget, openRecording });
  // A take never changes once saved, so its skeleton is read once per revision and kept for the next look.
  const skeletons = new Map();
  async function skeleton(id) {
    const entry = await library.entry(id), key = `${entry.id}:${entry.revision}`;
    if (!skeletons.has(key)) {
      const reader = await openRecording(library.paths(id).raw);
      try { skeletons.set(key, await sampleSkeleton(reader)); } finally { await reader.close(); }
      if (skeletons.size > 24) skeletons.delete(skeletons.keys().next().value);
    }
    return { id: entry.id, ...skeletons.get(key) };
  }
  async function settings() {
    const state = await api.readUserPluginConfigState(context.workspace, context.plugin.id, context.plugin.meta.config ?? []);
    try { maxDurationSeconds = clipLimit(state.values.maxClipDurationSeconds); return { maxClipDurationSeconds: maxDurationSeconds }; }
    catch (error) { throw new api.PanelExtensionError(error.message, 400); }
  }
  return {
    version: 1,
    browser: { entry: 'browser.mjs', files: ['browser.mjs'], styles: [] },
    async request(action, method, body) {
      if (closed) throw new api.PanelExtensionError('Recorder is closed', 409);
      try {
        if (action === 'state' && method === 'GET') {
          const config = await settings(), captureState = capture.status(), state = playback?.state() ?? null, entries = await library.list();
          return { version: 1, ...config, available: captureState.targets.some(t => t.eligible), reason: captureState.targets[0]?.reason ?? 'Start an eligible hands target before recording.', capture: captureState,
            playbackAvailable: !capture.busy && !!currentTarget(), playback: state,
            entries: entries.map(entry => state?.selected?.id === entry.id && playback?.rangeDraft ? { ...entry, in: state.selected.in, out: state.selected.out } : entry) };
        }
        if (action === 'skeleton' && method === 'POST') return await skeleton(body?.id);
        // Only a listed take has a file to show: the library refuses an unknown ID, a linked file or one outside its folders.
        if (action === 'file' && method === 'POST') { const entry = await library.entry(body?.id); return { id: entry.id, file: library.paths(entry.id).raw }; }
        if (action === 'capture-start' && method === 'POST') {
          await settings();
          if (playback?.busy) throw new api.PanelExtensionError('Finish playback before recording', 409);
          try { return await capture.start(body ?? {}); } catch (error) { throw new api.PanelExtensionError(error.message, 409); }
        }
        if (action === 'capture-stop' && method === 'POST') {
          if (body?.takeId !== capture.status().take?.id) throw new api.PanelExtensionError('This take is no longer active', 409);
          return await capture.finish();
        }
        if (['select','play','stop','seek'].includes(action) && method === 'POST') {
          if (!playback) throw new api.PanelExtensionError('Recorded input playback is unavailable', 409);
          if (action === 'play' && capture.busy) throw new api.PanelExtensionError('Finish recording before playback', 409);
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
    busy() { return capture.busy || (playback?.busy ?? false); },
    async close() { closed = true; await Promise.all([capture.close(), playback?.close()]); },
  };
}
