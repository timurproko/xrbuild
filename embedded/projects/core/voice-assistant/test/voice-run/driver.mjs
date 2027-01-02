// The real Gift Workshop scene, mounted in this process as main.tsx mounts it, with the speech controller on the real
// recogniser and language identification. Sound enters through the microphone the controller opens, in the 100 ms chunks
// capture hands over, so everything after capture runs as in the app: sentence ends, language, transcript, the command and
// the change on the controls themselves. Setup and the expected result use the handlers a click calls.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { SpeechController } from '../../src/speech/controller.ts';
import { createLocalEngine } from '../../src/speech/runtime.ts';
import { observeChecked } from '../../src/test-app/replay.ts';
import { APP } from './app.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');

/** The core checkout the test harness comes from: XRB_CORE, or the checkout this project sits in. */
export function coreRoot() {
  const guess = path.resolve(root, '..', '..', '..', '..');
  const core = process.env.XRB_CORE ?? (fs.existsSync(path.join(guess, 'packages', 'plugin-api')) ? guess : null);
  if (!core) throw new Error('The voice run needs XRB_CORE, the core checkout');
  return core;
}

/** Stands in for the microphone: the run hands it sound, and it hands the controller 100 ms chunks as capture does. */
class TestMicrophone {
  onChunk = null;
  async start(onChunk) { this.onChunk = onChunk; }
  stop() { this.onChunk = null; }
  push(pcm) { for (let at = 0; at < pcm.length; at += 1600) this.onChunk?.(pcm.subarray(at, Math.min(at + 1600, pcm.length))); }
}

/** For a typed-only run: no speech models are loaded. */
const NO_SPEECH = { codes: [], async load() {}, async begin() {}, async push() { return []; }, async finish() { return []; }, async identify() { return { probabilities: [] }; } };

const ACTIONS = {
  activate: () => ({ type: 'activate' }), open: () => ({ type: 'open' }), close: () => ({ type: 'close' }),
  choose: option => ({ type: 'choose', option }), set: value => ({ type: 'set', value }), toggle: on => ({ type: 'toggle', on }), fill: text => ({ type: 'fill', text }),
};

function plain(event, before, expected) {
  switch (event.type) {
    case 'heard': return { type: 'heard', text: event.text, source: event.source };
    case 'matched': case 'calls': return { type: event.type, calls: event.calls };
    case 'model': return { type: 'model', output: event.output, ms: Math.round(event.ms) };
    case 'checked': return { type: 'checked', actions: observeChecked(event.result, before, expected), refused: event.result.refused.map(r => ({ code: r.code, reason: r.reason })), ambiguous: event.result.ambiguous.map(a => ({ question: a.question, candidates: a.candidates.map(c => c.id) })) };
    case 'declined': return { type: 'declined', reason: event.reason };
    case 'clarify': return { type: 'clarify', question: event.question, candidates: event.candidates.map(c => c.id) };
    case 'proposal': return { type: 'proposal', descriptions: event.descriptions };
    case 'ran': return { type: 'ran', descriptions: event.descriptions, controls: event.controls };
    case 'undone': return { type: 'undone', description: event.description };
    case 'error': return { type: 'error', message: event.message };
    default: return null;
  }
}

/**
 * Opens the app. `files` are the speech files (null for a typed-only run), `sample(label)` the text the walk fills a
 * required field with.
 */
export async function openApp({ files, settings, model, fixedPhrases, sample }) {
  const harness = pathToFileURL(createRequire(path.join(coreRoot(), 'packages/plugin-api/index.ts')).resolve('@xr-build/react/testing'));
  const { componentApp } = await import(harness);
  const state = await componentApp(root, { entry: '../test/voice-run/entry.tsx' });
  const microphone = new TestMicrophone();
  let speech;
  const { assistant } = state.exports.boot({ model, settings, fixedPhrases }, a => (speech = new SpeechController({ assistant: a, engine: files ? createLocalEngine(files) : NO_SPEECH, microphone, clock: () => performance.now() })));
  const registry = assistant.registry;
  for (let waited = 0; registry.scene !== 'gift' && waited < 250; waited++) await new Promise(resolve => setTimeout(resolve, 20));
  if (registry.scene !== 'gift') throw new Error('The Gift Workshop did not start');
  if (files) { await speech.enable(); if (speech.snapshot.state !== 'listening') throw new Error(`Speech did not start: ${JSON.stringify(speech.snapshot.models)}`); }

  let time = 1000;
  const settle = async () => { for (let i = 0; i < 2; i++) await state.act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); }); };
  const frames = async seconds => { await state.act(async () => { for (let f = 0; f < seconds * 60; f++) { time += 1000 / 60; state.tick(time); } }); };
  const shown = () => registry.allControls().map(control => ({ control, state: control.read() })).filter(entry => entry.state.visible);

  const driver = {
    registry, assistant, speech,
    async perform(id, type, value) {
      const control = registry.control(id);
      if (!control) throw new Error(`${id} is not shown on ${registry.scene}`);
      await state.act(async () => { await control.perform(ACTIONS[type](value)); });
      await settle();
    },
    /** Back to the first step with every choice as it began, no question waiting and no field focused. */
    async reset() {
      assistant.dismiss();
      if (registry.focus) await driver.perform(registry.focus, 'close');
      await state.act(async () => { await registry.action(APP.reset).perform({}); });
      await settle();
    },
    /** Walks from a fresh start to `scene` by the buttons a person presses, filling what a step requires. */
    async goto(scene) {
      await driver.reset();
      for (let guard = 0; registry.scene !== scene; guard++) {
        const now = registry.scene;
        if (guard > APP.scenes.length) throw new Error(`The walk could not reach ${scene}`);
        for (const { control, state: s } of shown()) {
          if (!s.enabled) continue;
          if (control.kind === 'text' && control.required && !String(s.value ?? '').trim()) await driver.perform(control.id, 'fill', sample(control.label));
          if (control.kind === 'choice' && (s.value === '' || s.value === undefined)) await driver.perform(control.id, 'choose', control.options[0].value);
        }
        await driver.perform(now === APP.ask.from ? APP.ask.press : now === APP.confirm.from ? APP.confirm.press : APP.next, 'activate');
        if (registry.scene === now) throw new Error(`The walk could not leave ${now}`);
      }
      // Start again waits for the completion to play.
      if (scene === APP.confirm.to) await frames(4);
    },
    /** The controls shown, as the run builds cases from them. */
    controls() {
      return shown().map(({ control: c, state: s }) => ({ id: c.id, kind: c.kind, label: c.label, aliases: c.aliases ?? [], options: c.options?.map(o => ({ value: o.value, label: o.label })), range: c.range, required: c.required ?? false, enabled: s.enabled, value: s.value }));
    },
    /** What the screen shows: the step, the focused field and every shown control's value. */
    snapshot() {
      const values = {};
      for (const { control, state: s } of shown()) if (!APP.stepBar.test(control.id) && s.value !== undefined) values[control.id] = s.value;
      return { scene: registry.scene, focus: registry.focus ?? null, values };
    },
    /** Collects what the assistant and the speech controller did until `stop()`. */
    record(expected) {
      const events = [], turns = [];
      let partial = false;
      const before = driver.snapshot().values;
      const offAssistant = assistant.subscribe(event => { const item = plain(event, id => before[id], expected); if (item) events.push(item); });
      const offSpeech = speech.subscribe(event => {
        if (event.type === 'turn') turns.push({ text: event.turn.text, language: event.turn.language, languageSource: event.turn.languageSource, outcome: event.turn.outcome?.status ?? null, timing: event.turn.timing });
        else if (event.type === 'refused') turns.push({ text: event.text, language: event.language, refused: true });
        else if (event.snapshot.partial) partial = true;
      });
      return { events, turns, get partial() { return partial; }, stop() { offAssistant(); offSpeech(); } };
    },
    /** Sound into the microphone; resolves once every chunk was heard and what it asked for ran. */
    async hear(pcm) {
      await state.act(async () => { microphone.push(pcm); await speech.idle(); });
      await settle();
    },
    async type(text) {
      await state.act(async () => { await assistant.handle(text, 'typed'); });
      await settle();
    },
    async close() { speech?.dispose(); await state.dispose(); },
  };
  return driver;
}
