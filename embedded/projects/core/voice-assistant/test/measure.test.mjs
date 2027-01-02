import assert from 'node:assert/strict';
import { test } from 'node:test';
import { measureQuest, SPOKEN_PHRASES } from '../src/measure/measure.ts';
import { FrameClock, percentile } from '../src/measure/stats.ts';

test('the percentile takes the nearest rank', () => {
  assert.equal(percentile([], 0.5), null);
  assert.equal(percentile([5, 1, 3, 2, 4], 0.5), 3);
  assert.equal(percentile(Array.from({ length: 100 }, (_, i) => i + 1), 0.95), 95);
});

/** A page whose clock runs 200 times faster than the real one: a wait of 8 s takes 40 ms, and work that is ready wins a race against a wait. */
function page({ released = true, heard = true, drawn = true } = {}) {
  const SPEED = 200, t0 = performance.now();
  let listeners = [], pushed = 0, real = false;
  const turn = { type: 'turn', turn: { text: 'continue', outcome: { status: 'ran', descriptions: ['press Continue'], refused: [] } } };
  const readings = [], prompts = [];
  const frames = new FrameClock();
  const sleep = ms => new Promise(resolve => setTimeout(() => { for (let i = 0; drawn && i < Math.round(ms / 16.7); i++) frames.tick(11 + (i % 20 === 0 ? 5 : 0)); resolve(); }, ms / SPEED));
  const clip = new Float32Array(16000);
  const deps = {
    report: list => readings.push(...list), released: async () => released,
    loadModel: async () => ({ state: 'ready', device: 'webgpu', loadMs: 4200 }),
    speech: { load: async () => { await sleep(900); }, enable: async () => {}, disable: async () => {},
      subscribe: listener => { listeners.push(listener); pushed = 0; if (real && heard) setTimeout(() => listener(turn), 0); return () => { listeners = listeners.filter(l => l !== listener); }; } },
    assistant: { handle: async () => { await sleep(500); return { status: 'declined', reason: 'Nothing to go back to' }; } },
    microphone: { useReal() { real = true; }, push() { pushed++; if (pushed === 40) for (const l of [...listeners]) l(turn); } },
    clips: { en: clip, ru: clip, uk: clip, pl: clip, de: clip }, frames, prompt: text => prompts.push(text), memoryMb: () => 312.4,
    now: () => (performance.now() - t0) * SPEED, sleep,
  };
  if (!heard) deps.microphone.push = () => {};
  return { deps, readings, prompts };
}

const byName = (readings, name) => readings.find(r => r.name === name);

test('the measurement reports loading, frame times, a reply time per language and the three spoken phrases', async () => {
  const { deps, readings, prompts } = page();
  await measureQuest(deps);
  assert.equal(byName(readings, 'Commands model load').value, 4200);
  assert.equal(byName(readings, 'Model device').value, 'WebGPU');
  const speechLoad = byName(readings, 'Speech models load').value;
  assert.ok(speechLoad >= 400 && speechLoad < 30000, `speech load ${speechLoad}`);
  assert.equal(byName(readings, 'Page memory after load').value, 312);
  for (const state of ['idle', 'listening', 'reading']) {
    assert.ok(byName(readings, `Frame time ${state} median`).value >= 11, state);
    assert.ok(byName(readings, `Frame time ${state} p95`).value >= byName(readings, `Frame time ${state} median`).value, state);
  }
  for (const language of ['en', 'ru', 'uk', 'pl', 'de']) assert.equal(byName(readings, `Reply time ${language}`).unit, 'ms', language);
  assert.equal(byName(readings, 'Heard en').value, 'continue');
  assert.deepEqual(prompts.filter(Boolean).length, SPOKEN_PHRASES.length);
  assert.equal(prompts.at(-1), null);
  assert.equal(byName(readings, 'Phrase 2 ran').value, 'press Continue');
  assert.equal(byName(readings, 'Spoken part').value, 'done');
});

test('a clip with no result says so, and a wearer who never starts leaves the spoken part unstarted', async () => {
  const { deps, readings, prompts } = page({ released: false, heard: false });
  deps.released = async () => false;
  await measureQuest(deps);
  assert.equal(byName(readings, 'Reply time en').value, 'no result');
  assert.equal(byName(readings, 'Spoken part').value, 'not started');
  assert.equal(prompts.length, 0);
});

test('a headset that draws no frames says so at once, skips the frame numbers and still reads the rest', async () => {
  const { deps, readings } = page({ drawn: false });
  await measureQuest(deps);
  assert.equal(readings[0].name, 'Frames');
  assert.equal(readings[0].value, 'none drawn, frame times skipped');
  assert.ok(!readings.some(r => r.name.startsWith('Frame time')));
  assert.equal(byName(readings, 'Commands model load').value, 4200);
  assert.equal(byName(readings, 'Page memory after load').value, 312);
  assert.equal(byName(readings, 'Reply time en').unit, 'ms');
  assert.equal(byName(readings, 'Automatic part').value, 'done');
});
