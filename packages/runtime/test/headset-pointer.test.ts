import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_POINTER_LOOK, controllerDotOn, handDotOn, resolvePointerLook, watchHeadsetPointer, headsetPointerEndpoint } from '../src/core.ts';
import { handsAim, headsetInputs } from '../src/hand-source.ts';

// Intent: the pointer look has one set of defaults (today's look), repaired field by field; a headset page keeps its stamped look.
test('the pointer look starts as today\'s look and repairs a bad field without touching the rest', () => {
  assert.deepEqual(DEFAULT_POINTER_LOOK, { rayColor: '#ffffff', rayDot: true, dotStyle: 'dot', dotScale: 1, dotColor: '#7cc4ff' });
  assert.deepEqual(resolvePointerLook(undefined), DEFAULT_POINTER_LOOK);
  assert.deepEqual(resolvePointerLook({ rayColor: '#FF8800', rayDot: false, dotStyle: 'ring-dot', dotScale: 2.7, dotColor: '#112233' }),
    { rayColor: '#FF8800', rayDot: false, dotStyle: 'ring-dot', dotScale: 2.7, dotColor: '#112233' });
  assert.deepEqual(resolvePointerLook({ rayColor: 'red', rayDot: 'no', dotStyle: 'star', dotScale: 9, dotColor: '#12' }), DEFAULT_POINTER_LOOK);
  assert.equal(resolvePointerLook({ dotScale: 4 }).dotColor, '#7cc4ff');
  assert.deepEqual(headsetInputs('webxr', { hands: true, controllers: true, handRay: false, controllerModels: 'simple', pointer: { dotStyle: 'ring' } }).pointer,
    { ...DEFAULT_POINTER_LOOK, dotStyle: 'ring' });
});

// Intent: apps saved with the earlier Style and Dot switch keep how they look and behave (the approved Pointer tab design).
test('saved controller styles and dots keep their meaning: Simple ray, Off, Realistic without its ray and an unset hand dot', () => {
  const inputs = (declared: object) => headsetInputs('webxr', { hands: true, controllers: true, ...declared });
  assert.equal(inputs({ controllerModels: 'simple' }).controllerRay, true, 'Simple ray: the ray alone');
  assert.equal(inputs({ controllerModels: 'off', controllerRay: true }).controllerRay, false, 'Off: no ray');
  assert.equal(inputs({ controllerModels: 'realistic' }).controllerRay, true, 'Realistic: the model and its ray');
  assert.equal(inputs({ controllerModels: 'realistic', controllerRay: false }).controllerRay, false, 'the model without its ray');
  assert.equal(inputs({}).controllerRay, true, 'an unstamped page draws the simple ray');
  assert.deepEqual(resolvePointerLook({ handDot: true, controllerDot: 'no' }), { ...DEFAULT_POINTER_LOOK, handDot: true }, 'a bad dot is unset');
  const look = (pointer: object) => resolvePointerLook(pointer);
  assert.deepEqual([handDotOn(look({}), false), handDotOn(look({}), true)], [false, true], 'an unset hand dot follows the hand ray');
  assert.deepEqual([handDotOn(look({ handDot: true }), false), handDotOn(look({ handDot: false }), true)], [true, false]);
  assert.equal(handDotOn(look({ rayDot: false, handDot: true }), true), false, 'Dot off hides the hand dot');
  assert.deepEqual([controllerDotOn(look({})), controllerDotOn(look({ controllerDot: false })), controllerDotOn(look({ rayDot: false }))], [true, false, false]);
  assert.equal(handsAim(inputs({ pointer: { handDot: true } })), true, 'a hand with its dot points without its ray');
  assert.equal(handsAim(inputs({})), false, 'a saved app with hands and no hand ray does not point at a distance');
  assert.equal(handsAim(inputs({ hands: false, handRay: true, pointer: { handDot: true } })), false, 'never without hands');
});

// Intent: a Run's change in the panel reaches the page within about a second, and the page stops asking when the run is over.
test('the headset pointer poller applies each new choice once and stops when the panel answers 404', async () => {
  const href = 'https://app.local/index.html?app-panel=http%3A%2F%2F127.0.0.1%3A5173&app-project=launcher&app-hand-profile-run=run-1';
  const endpoint = headsetPointerEndpoint(href)!;
  assert.equal(endpoint.pathname, '/api/headset-pointer');
  assert.equal(endpoint.searchParams.get('project'), 'launcher');
  const choice = (controllerModels: string, dotScale = 1, input: object = {}) => ({ controllerModels, handRay: false, pointer: { ...DEFAULT_POINTER_LOOK, dotScale }, ...input });
  const answers: Array<{ status: number; body?: unknown }> = [{ status: 200, body: choice('realistic') }, { status: 200, body: choice('realistic') }, { status: 200, body: { controllerModels: 'cdn' } }, { status: 200, body: choice('off', 3, { hands: false, controllers: true }) }, { status: 200, body: choice('off', 3, { hands: 'no' }) },
    { status: 200, body: choice('realistic', 2, { controllerRay: false }) }, { status: 200, body: choice('realistic', 2, { controllerRay: 'no' }) }, { status: 404 }];
  let calls = 0;
  const seen: any[] = [];
  const fetcher = (async () => { const a = answers[Math.min(calls++, answers.length - 1)]; return new Response(a.body === undefined ? null : JSON.stringify(a.body), { status: a.status }); }) as typeof fetch;
  const stop = watchHeadsetPointer({ href, intervalMs: 5, fetch: fetcher, apply: c => seen.push(c) })!;
  for (let i = 0; i < 100 && calls < answers.length; i++) await new Promise(r => setTimeout(r, 5));
  stop();
  assert.deepEqual(seen, [choice('realistic'), choice('off', 3, { hands: false, controllers: true }), choice('realistic', 2, { controllerRay: false })], 'Input and the controller ray arrive with the rest; repeats and malformed answers apply nothing');
  const after = calls; await new Promise(r => setTimeout(r, 30));
  assert.equal(calls, after, 'no further reads after the run is over');
});

// Intent: a poll answer whose body is held while the page leaves and re-enters VR never changes the new session, and the Environment only hears answers the host gave to this page.
test('a held poll body read after re-entry is not drawn, another page\'s answer is ignored, and each read carries the time it began', async () => {
  const { XrEnvironment } = await import('../src/xr-environment.ts');
  const href = 'https://app.local/index.html?app-panel=http%3A%2F%2F127.0.0.1%3A5173&app-project=launcher&app-hand-profile-run=run-1';
  const page = '00000000-0000-4000-8000-0000000000aa', id = '00000000-0000-4000-8000-000000000001';
  const body = (session: number, environment?: object, named = page) => ({ controllerModels: 'realistic', handRay: false, pointer: { ...DEFAULT_POINTER_LOOK }, environmentSession: session, environmentPage: named, ...(environment ? { environment } : {}) });
  const pick = { requestId: id, color: '#ff0000', remainingMs: 8000 };
  const run = async (answer: (call: number, gate: Promise<void>) => Promise<Response>, enforce = true) => {
    const env = new XrEnvironment(), starts: number[] = [], asked: Array<string | null> = [];
    env.enter({ color: '#000000' }); env.sessionStarted();
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    let calls = 0;
    const fetcher = (async (url: URL) => { asked.push(new URL(url).searchParams.get('page')); return answer(calls++, gate); }) as typeof fetch;
    const began = performance.now();
    const stop = watchHeadsetPointer({ href, page: () => page, intervalMs: 5, fetch: fetcher, apply: () => {}, environment: reply => { starts.push(reply.polledAt); if (enforce) env.reply(reply); } })!;
    await new Promise(r => setTimeout(r, 20));
    return { env, starts, asked, began, stop, release, calls: () => calls };
  };
  // Headers arrive at once; the body of the first read (served at count 1) is held until after the page left and re-entered.
  const heldBody = (call: number, gate: Promise<void>) => {
    if (call > 0) return new Promise<Response>(() => {});
    const stream = new ReadableStream({ async start(c) { await gate; c.enqueue(new TextEncoder().encode(JSON.stringify(body(1, pick)))); c.close(); } });
    return Promise.resolve(new Response(stream));
  };
  const held = await run(heldBody);
  held.env.endSession(); held.env.sessionStarted();
  const reentered = performance.now();
  held.release();
  for (let i = 0; i < 100 && held.starts.length < 1; i++) await new Promise(r => setTimeout(r, 2));
  held.stop();
  // Every later read hangs, so the frame right after the first callback is the one that would draw a wrongly taken pick.
  held.env.beforeFrame(true);
  assert.equal(held.env.shown, '#000000', 'the held pick of the old session is not drawn on the first frame after the body arrives');
  assert.ok(held.asked.every(asked => asked === page), 'every read names the page');
  assert.ok(held.starts[0]! >= held.began && held.starts[0]! < reentered, 'the held read began before the page re-entered, not when its body was finished');

  // An answer that names another page (the host still served a predecessor) never reaches the Environment.
  const other = await run(async () => new Response(JSON.stringify(body(1, pick, '00000000-0000-4000-8000-0000000000bb'))));
  await new Promise(r => setTimeout(r, 30));
  other.stop();
  assert.deepEqual(other.starts, [], 'an answer for another page is not an answer about this one');
  other.env.beforeFrame(true);
  assert.equal(other.env.shown, '#000000');
});

test('only a valid test Environment stamp opts into HDR and keeps the saved Color', () => {
  const saved = { color: '#112233', view: 'hdr', preset: 'coast' };
  assert.deepEqual(headsetInputs('webxr', { environment: saved }).environment, { color: '#112233' });
  assert.deepEqual(headsetInputs('webxr', { environment: saved, testEnvironment: 'studio' }).environment,
    { view: 'hdr', preset: 'studio', color: '#112233' });
  assert.deepEqual(headsetInputs('webxr', { environment: saved, testEnvironment: 'invalid' }).environment, { color: '#112233' });
});
