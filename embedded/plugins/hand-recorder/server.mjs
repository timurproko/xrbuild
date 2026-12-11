import { pathToFileURL } from 'node:url';
import { RecordingLibrary, LibraryError } from './library.mjs';
import { clipLimit } from './format.mjs';
import { createHandsCapture } from './hands-capture.mjs';

export async function createPanelExtension(context) {
  const api = await import(pathToFileURL(context.pluginApi).href);
  if (context.version !== 1 || api.PANEL_EXTENSION_VERSION !== 1) throw new Error('Input recorder needs panel extension version 1');
  let maxDurationSeconds=120;
  const capture=createHandsCapture({...context,settings:()=>({maxDurationSeconds})});
  const library = new RecordingLibrary(context.workspace,{active:()=>capture.activeId});
  let closed = false;
  async function settings() {
    const state = await api.readUserPluginConfigState(context.workspace, context.plugin.id, context.plugin.meta.config ?? []);
    try { maxDurationSeconds=clipLimit(state.values.maxClipDurationSeconds);return { maxClipDurationSeconds:maxDurationSeconds }; }
    catch (error) { throw new api.PanelExtensionError(error.message, 400); }
  }
  return {
    version: 1,
    browser: { entry: 'browser.mjs', files: ['browser.mjs', 'recorder.css'], styles: ['recorder.css'] },
    async request(action, method, body) {
      if (closed) throw new api.PanelExtensionError('Input recorder is closed', 409);
      try {
        if (action === 'state' && method === 'GET') {
          const config=await settings(),state=capture.status();
          return {version:1,...config,available:state.targets.some(t=>t.eligible),reason:state.targets[0]?.reason??'Start an eligible hands target before recording.',capture:state,entries:await library.list()};
        }
        if(action==='capture-start'&&method==='POST'){
          await settings();try{return await capture.start(body??{});}catch(error){throw new api.PanelExtensionError(error.message,409);}
        }
        if(action==='capture-stop'&&method==='POST'){
          if(body?.takeId!==capture.status().take?.id)throw new api.PanelExtensionError('This take is no longer active',409);
          return await capture.finish();
        }
        if (['rename', 'range', 'delete'].includes(action) && method === 'POST') return await library.edit(action, body);
        throw new api.PanelExtensionError('Recording operation is unavailable', 404);
      } catch (error) {
        if (error instanceof api.PanelExtensionError) throw error;
        if (error instanceof LibraryError) throw new api.PanelExtensionError(error.message, error.status);
        throw new api.PanelExtensionError(error.code === 'ENOENT' ? 'Recording no longer exists; reload the library' : 'Recording storage could not be read or changed; check the library files', 409);
      }
    },
    busy(){return capture.busy;},
    async close() { closed = true;await capture.close(); },
  };
}
