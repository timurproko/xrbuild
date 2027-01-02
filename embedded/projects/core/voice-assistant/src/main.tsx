import React from 'react';
import { createRoot } from 'react-dom/client';
import * as THREE from 'three';
import { mountApp } from '@app/runtime/react';
import { connectComponentSettings } from '@app/runtime';
import { VoiceAssistant, VoiceAssistantProvider, VoiceRegistry, VoiceSpeechProvider, SpeechController, createMicrophone, createWorkerEngine, createWorkerModel, readVoiceSettings } from './index.ts';
import { publishSpeechDebug } from './speech/debug.ts';
import { TALK_ACTION, TALK_KEY, isTypingTarget } from './speech/talk.ts';
import { DeveloperView } from './developer/developer-view.tsx';
import { TestScene } from './test-app/scene.tsx';
import { MeasureClient } from './measure/client.ts';
import { MeasureMicrophone, measureQuest } from './measure/measure.ts';
import { FrameProbe, MeasurePrompt, PromptStore } from './measure/prompt.tsx';
import { loadClips } from './measure/clips.ts';
import { FrameClock } from './measure/stats.ts';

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

// A Debug Test may ask this run to measure itself (docs/pc-checks.md, Voice Assistant on Quest 2); an ordinary run is never asked.
const measureClient = MeasureClient.forPage();
const measureAsk = measureClient ? await measureClient.ask() : null;
const measureRun = measureAsk?.run ?? null;
const measureMic = measureRun ? new MeasureMicrophone(createMicrophone()) : null;
const frameClock = new FrameClock(), prompt = new PromptStore();

const extras = measureRun ? <><FrameProbe clock={frameClock} /><MeasurePrompt store={prompt} /></> : null;

const model = createWorkerModel({ device: voice.device, modelHost, runtimeHost, dtype });
const assistant = new VoiceAssistant({ registry: new VoiceRegistry(), model, settings: voice });
// The microphone opens only when listening starts: at the start of the app in Continuous, at the first press in Push to talk.
const speech = new SpeechController({ assistant, engine: createWorkerEngine({ hosts: loopback ? { runtime: query.get('voice-speech-runtime') ?? undefined, models: query.get('voice-speech-models') ?? undefined } : undefined }), microphone: measureMic ?? createMicrophone() });
// Which models load, and where, is read once at the start: a change to those settings applies at the next start.
if (voice.load === 'start') { void model.load(); if (voice.voice) void speech.load().catch(() => undefined); }
// Continuous listening starts with the app (Voice on): the plan's default. Push to talk opens the microphone at the first press.
if (voice.voice && voice.listening === 'continuous') void speech.enable();

const mount = mountApp(document.body, <VoiceAssistantProvider assistant={assistant}><VoiceSpeechProvider controller={speech}><TestScene theme={settings.props.theme as never} accentColor={settings.props.accentColor} />{extras}</VoiceSpeechProvider></VoiceAssistantProvider>, {
  camera: { position: [0, 0, 0.6], near: 0.01, far: 5, perspectiveFov: 38, orthographicHeight: 0.336 },
  runtime: { mapping: { mode: 'world', center: new THREE.Vector3(), scale: 1 }, pointer: false },
});

let overlay: { host: HTMLElement; root: ReturnType<typeof createRoot> } | null = null;
const showDeveloperView = (on: boolean) => {
  if (on && !overlay) {
    const host = document.body.appendChild(document.createElement('div'));
    const root = createRoot(host);
    root.render(<DeveloperView assistant={assistant} model={model} />);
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
  void speech.sync();
  mount.update(<VoiceAssistantProvider assistant={assistant}><VoiceSpeechProvider controller={speech}><TestScene theme={props.theme as never} accentColor={props.accentColor} />{extras}</VoiceSpeechProvider></VoiceAssistantProvider>);
});
// The talk key and the controller action do what the microphone button does. A key pressed while typing is left to the field.
let keyDown = false;
const onKeyDown = (event: KeyboardEvent) => {
  if (event.code !== TALK_KEY || event.repeat || event.ctrlKey || event.metaKey || event.altKey || isTypingTarget(event.target)) return;
  keyDown = true; void speech.press();
};
const onKeyUp = (event: KeyboardEvent) => { if (event.code === TALK_KEY && keyDown) { keyDown = false; void speech.release(); } };
window.addEventListener('keydown', onKeyDown); window.addEventListener('keyup', onKeyUp);
const offAction = mount.app.runtime.onControllerAction(event => {
  if (event.action !== TALK_ACTION || event.kind !== 'button') return;
  if (event.phase === 'pressed') void speech.press(); else void speech.release();
});
const offDebug = publishSpeechDebug(mount.app.runtime.debug, speech, () => voice.keepText);
let stableFrames = 0;
const off = mount.app.onComponentFrame(() => {
  if (!document.body.classList.contains('ready') && ++stableFrames >= 3) document.body.classList.add('ready');
});
export function dispose() {
  lifetime.abort(); offSettings(); settings.dispose(); showDeveloperView(false); model.dispose();
  offAction(); offDebug(); window.removeEventListener('keydown', onKeyDown); window.removeEventListener('keyup', onKeyUp); speech.dispose();
  off(); window.removeEventListener('pagehide', onPageHide); return mount.dispose();
}
function onPageHide(event: PageTransitionEvent) { if (!event.persisted) void dispose(); }
window.addEventListener('pagehide', onPageHide);
if (import.meta.hot) import.meta.hot.dispose(data => { data.teardown = dispose(); });
await mount.ready;
if (measureRun && measureClient && measureMic) {
  const memory = () => (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? null;
  void loadClips().then(clips => measureQuest({
    report: readings => { void measureClient.report(measureRun, readings); },
    released: async () => (await measureClient.ask()).go,
    loadModel: () => model.load(), speech, assistant, microphone: measureMic, clips, frames: frameClock,
    prompt: text => prompt.set(text), memoryMb: () => { const bytes = memory(); return bytes === null ? null : bytes / 1e6; },
    now: () => performance.now(), sleep: ms => new Promise(resolve => setTimeout(resolve, ms)),
  })).catch(error => measureClient.report(measureRun, [{ name: 'Measurement', value: `failed: ${error instanceof Error ? error.message : String(error)}`.slice(0, 300) }]));
}
