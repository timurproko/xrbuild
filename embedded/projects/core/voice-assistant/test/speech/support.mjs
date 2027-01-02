import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { LID, PACKS, SPEECH_MODEL_HOST, SPEECH_RUNTIME_HOST, VAD, WASM } from '../../src/speech/assets.ts';
import { createLocalEngine } from '../../src/speech/runtime.ts';
import { SpeechController } from '../../src/speech/controller.ts';
import { VoiceAssistant } from '../../src/assistant.ts';
import { SimulatedApp } from '../../src/test-app/simulation.ts';
import { CLIPS } from './manifest.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
export const clipDir = path.join(here, 'clips');
// Beside the clips and ignored by Git, so a model file is downloaded once per checkout and never committed.
const cache = path.join(here, '.models');

const buffer = bytes => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');

/**
 * One pinned file, fetched once per machine into a cache outside the repository (models are never committed) and checked
 * against the digest the app pins, so a test never runs on a file the app would refuse.
 */
async function pinned(host, file) {
  const stored = path.join(cache, file.sha256);
  if (fs.existsSync(stored)) { const bytes = fs.readFileSync(stored); if (sha(bytes) === file.sha256) return bytes; }
  const response = await fetch(new URL(file.path, host));
  if (!response.ok) throw new Error(`${file.path}: ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (sha(bytes) !== file.sha256) throw new Error(`${file.path} is not the pinned release`);
  fs.mkdirSync(cache, { recursive: true });
  fs.writeFileSync(stored, bytes);
  return bytes;
}
const unpacked = async (host, file) => buffer(zlib.gunzipSync(await pinned(host, file)));

/** The files of the languages given, unpacked, for the in-process engine. `dir` of the cache is also what a browser test serves. */
export async function speechFiles(languages = ['en', 'ru', 'uk', 'pl', 'de']) {
  const packs = {};
  for (const pack of PACKS.filter(p => p.languages.some(l => languages.includes(l)))) packs[pack.id] = await unpacked(SPEECH_MODEL_HOST, pack);
  return { wasm: buffer(await pinned(SPEECH_RUNTIME_HOST, WASM.plain)), vad: await unpacked(SPEECH_MODEL_HOST, VAD), lid: await unpacked(SPEECH_MODEL_HOST, LID), packs };
}

/** Every file a page needs from the two hosts, by the path it asks for, for a test server that stands in for them. */
export async function hostedFiles() {
  const files = new Map();
  for (const file of [WASM.plain, WASM.relaxed]) files.set(file.path, await pinned(SPEECH_RUNTIME_HOST, file));
  for (const file of [VAD, LID, ...PACKS]) files.set(file.path, await pinned(SPEECH_MODEL_HOST, file));
  return files;
}

/** A 16-bit mono WAV as floats in -1..1. */
export function readWav(file) {
  const bytes = fs.readFileSync(file);
  const out = new Float32Array((bytes.length - 44) / 2);
  for (let i = 0; i < out.length; i++) out[i] = bytes.readInt16LE(44 + i * 2) / 32768;
  return out;
}
export const clip = name => readWav(path.join(clipDir, name));
export const clipInfo = name => CLIPS.find(entry => entry.file === name);

/**
 * The clip with its longest quiet between words widened to `seconds`, as when a speaker stops to think mid-sentence.
 * Quiet is a 20 ms window under -45 dBFS.
 */
export function withPause(audio, seconds) {
  const w = 320, loud = [];
  for (let i = 0; i + w <= audio.length; i += w) { let s = 0; for (let j = i; j < i + w; j++) s += audio[j] * audio[j]; loud.push(Math.sqrt(s / w) > 0.0056); }
  let best = { at: 0, length: 0 };
  for (let i = loud.indexOf(true), run = 0; i <= loud.lastIndexOf(true); i++) {
    if (loud[i]) run = 0; else if (++run > best.length) best = { at: i - run + 1, length: run };
  }
  const cut = (best.at + Math.floor(best.length / 2)) * w, added = Math.max(0, Math.round(seconds * 16000) - best.length * w);
  const out = new Float32Array(audio.length + added);
  out.set(audio.subarray(0, cut)); out.set(audio.subarray(cut), cut + added);
  return out;
}

/** Audio to the controller as a microphone would deliver it: 100 ms chunks, a lead-in and a pause after, as people leave. */
export async function speak(controller, audio, { lead = 0.3, pause = 2.2 } = {}) {
  const padded = new Float32Array(Math.round(lead * 16000) + audio.length + Math.round(pause * 16000));
  padded.set(audio, Math.round(lead * 16000));
  for (let at = 0; at < padded.length; at += 1600) await controller.feed(padded.subarray(at, Math.min(at + 1600, padded.length)));
  await controller.idle();
}

/** The test app held in memory with a speech controller on the real recogniser and language identification. */
export async function speechRig({ files, settings, scene = 'customize', values, microphone } = {}) {
  const app = new SimulatedApp(scene, values);
  // The rules, not the 570 MB model, read the sentences here: the speech is what is under test.
  const assistant = new VoiceAssistant({ registry: app.registry, fixedPhrases: true, settings,
    model: { async infer() { return { output: '', ms: 0 }; } } });
  const controller = new SpeechController({ assistant, engine: createLocalEngine(files), microphone, clock: () => performance.now() });
  const turns = [], states = [];
  controller.subscribe(event => { if (event.type === 'turn' || event.type === 'refused') turns.push(event); else states.push(event.snapshot); });
  await controller.enable();
  return { app, assistant, controller, turns, states };
}
