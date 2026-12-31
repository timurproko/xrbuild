import React from 'react';
import { createRoot } from 'react-dom/client';
import * as THREE from 'three';
import { mountApp } from '@app/runtime/react';
import { connectComponentSettings } from '@app/runtime';
import { VoiceAssistant, VoiceAssistantProvider, VoiceRegistry, createWorkerModel, readVoiceSettings, type ModelStatus } from './index.ts';
import { DeveloperView } from './developer/developer-view.tsx';
import { TestScene } from './test-app/scene.tsx';

await import.meta.hot?.data.teardown;
const lifetime = new AbortController();
const settings = await connectComponentSettings(import.meta.env.VITE_APP_COMPONENTS ?? {}, { signal: lifetime.signal });
// A page on this machine may also turn the developer view on and pick the device from its address, so a test or a measurement
// needs no panel; an app served anywhere else is held to its settings.
const query = new URLSearchParams(location.search);
const loopback = ['127.0.0.1', 'localhost'].includes(location.hostname);
const fromSettings = (props: Record<string, string | undefined>) => {
  const read = readVoiceSettings(props);
  if (!loopback) return read;
  const device = query.get('voice-device');
  return { ...read, developer: read.developer || query.has('voice-developer'), device: device === 'cpu' || device === 'gpu' || device === 'either' ? device : read.device };
};
let voice = fromSettings(settings.props);

// A test serves the model files itself; only a page on this machine may point the model at another host.
const modelHost = loopback ? query.get('voice-models') ?? undefined : undefined;
const runtimeHost = loopback ? query.get('voice-runtime') ?? undefined : undefined;
const dtype = loopback ? (query.get('voice-dtype') as 'q4f16' | 'q4' | 'fp16' | null) ?? undefined : undefined;

let modelStatus: ModelStatus = { state: 'idle' };
const model = createWorkerModel({ device: voice.device, modelHost, runtimeHost, dtype, onStatus: status => { modelStatus = status; } });
const assistant = new VoiceAssistant({ registry: new VoiceRegistry(), model, settings: voice });
// Which models load, and where, is read once at the start: a change to those settings applies at the next start.
if (voice.load === 'start') void model.load();

const mount = mountApp(document.body, <VoiceAssistantProvider assistant={assistant}><TestScene theme={settings.props.theme as never} accentColor={settings.props.accentColor} /></VoiceAssistantProvider>, {
  camera: { position: [0, 0, 0.6], near: 0.01, far: 5, perspectiveFov: 38, orthographicHeight: 0.336 },
  runtime: { mapping: { mode: 'world', center: new THREE.Vector3(), scale: 1 }, pointer: false },
});

let overlay: { host: HTMLElement; root: ReturnType<typeof createRoot> } | null = null;
const showDeveloperView = (on: boolean) => {
  if (on && !overlay) {
    const host = document.body.appendChild(document.createElement('div'));
    const root = createRoot(host);
    root.render(<DeveloperView assistant={assistant} status={() => modelStatus} />);
    overlay = { host, root };
    // The page's own handle for a browser test and for typing into the console; present only while the view is.
    (window as unknown as { voiceAssistant?: unknown }).voiceAssistant = assistant;
  } else if (!on && overlay) {
    overlay.root.unmount(); overlay.host.remove(); overlay = null;
    delete (window as unknown as { voiceAssistant?: unknown }).voiceAssistant;
  }
};
showDeveloperView(voice.developer);

const offSettings = settings.subscribe(props => {
  voice = fromSettings(props);
  // Everything except the model's device and load time takes effect at once.
  assistant.settings = { ...assistant.settings, ...voice, device: assistant.settings.device, load: assistant.settings.load };
  showDeveloperView(voice.developer);
  mount.update(<VoiceAssistantProvider assistant={assistant}><TestScene theme={props.theme as never} accentColor={props.accentColor} /></VoiceAssistantProvider>);
});
let stableFrames = 0;
const off = mount.app.onComponentFrame(() => {
  if (!document.body.classList.contains('ready') && ++stableFrames >= 3) document.body.classList.add('ready');
});
export function dispose() {
  lifetime.abort(); offSettings(); settings.dispose(); showDeveloperView(false); model.dispose();
  off(); window.removeEventListener('pagehide', onPageHide); return mount.dispose();
}
function onPageHide(event: PageTransitionEvent) { if (!event.persisted) void dispose(); }
window.addEventListener('pagehide', onPageHide);
if (import.meta.hot) import.meta.hot.dispose(data => { data.teardown = dispose(); });
await mount.ready;
