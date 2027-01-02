import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { FOVEATION, isXrReadback, createApp, pageRendering, patchRendering, rendererOptions, renderingChoiceErrors, renderingDocument, renderingFromLaunch, renderingLaunchParameters, resolveRendering, upscaledSceneSize, UPSCALER_TYPES, eyeWidthShare, isEyeWidthReport } from '../src/index.ts';
import { createEyePasses, needsPasses } from '../src/render-passes.ts';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { StereoRenderer } from '../src/stereo.ts';
import { appRenderingReporter, reportAppRenderingBaseline } from '../src/app-rendering-client.ts';

const noPreset = { quality: null, qualityProfile: null, ambientOcclusion: 'off', upscale: 'off', upscaler: 'fsr1', eyeWidth: 'full', foveation: 0.5 } as const;

test('only managed launch context reports app-owned rendering inputs', t => {
  const requests: { url: string; init?: RequestInit }[] = [];
  t.mock.method(globalThis, 'fetch', async (url: URL, init?: RequestInit) => { requests.push({ url: String(url), init }); return new Response(null, { status: 204 }); });
  reportAppRenderingBaseline('https://outside.invalid/', { antialias: 'off' });
  reportAppRenderingBaseline('https://app.local/?app-panel=http%3A%2F%2F127.0.0.1%3A8765&app-project=viewer', {}, .8);
  assert.deepEqual(requests, []);
  reportAppRenderingBaseline('https://app.local/?app-panel=http%3A%2F%2F127.0.0.1%3A8765&app-project=viewer&app-hand-profile-run=current', { antialias: 'off' }, .8);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, 'http://127.0.0.1:8765/api/app-rendering?project=viewer&run=current');
  assert.equal(requests[0].init?.method, 'POST');
  assert.deepEqual(JSON.parse(String(requests[0].init?.body)), { authored: { antialias: 'off' }, legacyScale: .8 });
});

test('render reports retry a lost update, coalesce during backoff, and stop on retirement', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const replies: (number | Error)[] = [204, new Error('connection lost'), 503, 204, 404];
  const posts: unknown[] = [];
  t.mock.method(globalThis, 'fetch', async (_url: URL, init?: RequestInit) => {
    posts.push(JSON.parse(String(init?.body)));
    const reply = replies.shift();
    if (reply instanceof Error) throw reply;
    return new Response(null, { status: reply });
  });
  const href = 'https://app.local/?app-panel=http%3A%2F%2F127.0.0.1%3A8765&app-project=viewer&app-hand-profile-run=current';
  const reporter = appRenderingReporter(href, .8);
  t.after(() => reporter.dispose());
  const settle = () => new Promise<void>(resolve => setImmediate(resolve));
  const advance = async (ms: number) => { t.mock.timers.tick(ms); await settle(); };
  reporter.report({}); await settle();
  reporter.report({ renderScale: 1.5 }); await settle();
  await advance(249);
  assert.equal(posts.length, 2, 'no busy retry after a network failure');
  await advance(1);
  assert.equal(posts.length, 3, 'a one-time state update retries without another app change');
  assert.deepEqual(posts[2], { authored: { renderScale: 1.5 }, legacyScale: .8 });
  reporter.report({ renderScale: 1.25 });
  reporter.report({ renderScale: 2 });
  await advance(499);
  assert.equal(posts.length, 3, 'new updates wait for the backoff after a second failure');
  await advance(1);
  assert.deepEqual(posts.slice(3), [{ authored: { renderScale: 2 }, legacyScale: .8 }], 'only the latest value is sent');
  reporter.report({ renderScale: 1 }); await settle();
  assert.equal(posts.length, 5);
  reporter.report({ renderScale: .75 });
  await advance(10_000);
  assert.equal(posts.length, 5, 'a retired run receives neither retries nor new reports');
});

test('managed runs report later app-owned changes and keep them behind temporary panel overrides', async t => {
  const globals = { innerWidth: 800, innerHeight: 450, location: new URL('https://app.local/?app-panel=http%3A%2F%2F127.0.0.1%3A8765&app-project=viewer&app-hand-profile-run=current') };
  for (const [key, value] of Object.entries(globals)) {
    const saved = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, writable: true, configurable: true });
    t.after(() => { if (saved) Object.defineProperty(globalThis, key, saved); else Reflect.deleteProperty(globalThis, key); });
  }
  const posts: unknown[] = [];
  let overrides: { renderScale?: number } = {};
  t.mock.method(globalThis, 'fetch', async (_url: URL, init?: RequestInit) => {
    if (init?.method !== 'POST') return Response.json(overrides);
    posts.push(JSON.parse(String(init.body)));
    return new Response(null, { status: 204 });
  });
  const renderer = {
    domElement: { style: {}, addEventListener() {}, removeEventListener() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 450 }) },
    xr: { isPresenting: false, enabled: false, getSession: () => null },
    setPixelRatio() {}, getPixelRatio() { return 1; }, setSize() {}, setScissorTest() {}, setViewport() {}, setScissor() {}, setAnimationLoop() {}, render() {},
  } as unknown as THREE.WebGLRenderer;
  const app = createApp(renderer, { runtime: { pointer: false, rendering: { passes: false } }, autoStart: false });
  const until = async (condition: () => boolean) => {
    for (let i = 0; i < 80; i++) { if (condition()) return; await new Promise(resolve => setTimeout(resolve, 25)); }
    assert.fail('Managed rendering was not updated');
  };
  try {
    app.runtime.setRendering({ renderScale: 1.5 });
    assert.equal(app.runtime.rendering.renderScale, 1.5);
    await until(() => posts.length === 2);
    const unused = { applied: 'unused', types: [] };
    assert.deepEqual(posts, [{ authored: {}, upscale: unused }, { authored: { renderScale: 1.5 }, upscale: unused }]);
    overrides = { renderScale: 1.25 };
    await until(() => app.runtime.rendering.renderScale === 1.25);
    app.runtime.setRendering({ renderScale: .75 });
    assert.equal(app.runtime.rendering.renderScale, 1.25, 'the active override still wins');
    await until(() => posts.length === 3);
    assert.deepEqual(posts[2], { authored: { renderScale: .75 }, upscale: unused });
    overrides = {};
    await until(() => app.runtime.rendering.renderScale === .75);
    assert.equal(posts.length, 3, 'panel changes are not reported as app data');
  } finally { app.dispose(); }
});

test('rendering settings resolve each field from the first valid source, defaulting to the long-standing behaviour', () => {
  assert.deepEqual(resolveRendering(), { ...noPreset, antialias: 'auto', samples: 0, filter: 'none', renderScale: 1 });
  assert.deepEqual(resolveRendering({ antialias: 'msaa-8', renderScale: '1.5' }), { ...noPreset, antialias: 'msaa-8', samples: 8, filter: 'none', renderScale: 1.5 });
  assert.deepEqual(resolveRendering({ antialias: 'bogus', renderScale: 3 }, { antialias: 'smaa', renderScale: 0.75 }), { ...noPreset, antialias: 'smaa', samples: 0, filter: 'smaa', renderScale: 0.75 });
  assert.equal(resolveRendering({ antialias: 'fxaa' }).filter, 'fxaa');
  assert.equal(needsPasses(resolveRendering({ antialias: 'auto' })), false);
  assert.equal(needsPasses(resolveRendering({ antialias: 'off' })), false);
  assert.equal(needsPasses(resolveRendering({ antialias: 'msaa-2' })), true);
  assert.equal(needsPasses(resolveRendering({ antialias: 'fxaa' })), true);
  // A context made with the browser's multisampling cannot drop it: Off then needs an unsampled target; Auto does not.
  assert.equal(needsPasses(resolveRendering({ antialias: 'off' }), true), true);
  assert.equal(needsPasses(resolveRendering({ antialias: 'auto' }), true), false);
});

test('a stored rendering choice is validated, carried as launch parameters and stamped into built pages', () => {
  assert.deepEqual(renderingChoiceErrors(undefined), []);
  assert.deepEqual(renderingChoiceErrors({ antialias: 'msaa-4', renderScale: 1.25 }), []);
  assert.deepEqual(renderingChoiceErrors({ antialias: 'msaa-16', renderScale: 1.1, extra: 1 }).map((e) => e.field), ['rendering.extra', 'rendering.antialias', 'rendering.renderScale']);
  assert.deepEqual(renderingChoiceErrors([]).map((e) => e.field), ['rendering']);
  assert.deepEqual(renderingLaunchParameters(undefined), []);
  assert.deepEqual(renderingLaunchParameters({ antialias: 'fxaa', renderScale: 2 }), [['app-aa', 'fxaa'], ['app-render-scale', '2']]);
  const page = renderingDocument('<html><head><title>x</title></head></html>', { antialias: 'smaa', renderScale: 1.5 });
  assert.match(page, /<head><!--app-rendering--><script>globalThis.__APP_RENDERING__=\{"antialias":"smaa","renderScale":1.5\};<\/script><!--\/app-rendering--><title>/);
  assert.equal(renderingDocument(page, { antialias: 'off' }).match(/app-rendering-->/g)?.length, 2, 'a restamp replaces the block');
  assert.equal(renderingDocument(page, undefined), '<html><head><title>x</title></head></html>', 'no choice: no block');
});

test('Quality supplies defaults, while explicit Off and 100% survive every settings boundary', () => {
  const high = resolveRendering({ quality: 'high' });
  assert.deepEqual(high.qualityProfile, { shadowMapSize: 4096, shadowRadius: 3, bloomAllowed: true, renderScale: 1, ambientOcclusion: 'full', eyeWidth: 'full' });
  assert.equal(high.renderScale, 1);
  assert.equal(high.ambientOcclusion, 'full');
  assert.equal(resolveRendering({ quality: 'low' }).qualityProfile?.bloomAllowed, false);
  assert.equal(resolveRendering({ quality: 'invalid' }, { quality: 'medium' }).ambientOcclusion, 'half');
  const explicit = patchRendering({ quality: 'high' }, { ambientOcclusion: 'off', renderScale: 1 });
  assert.deepEqual(explicit, { quality: 'high', ambientOcclusion: 'off', renderScale: 1 });
  const url = new URLSearchParams(renderingLaunchParameters(explicit));
  assert.equal(url.get('app-quality'), 'high'); assert.equal(url.get('app-ao'), 'off');
  assert.deepEqual(renderingFromLaunch(key => url.get(key)), explicit);
  assert.match(renderingDocument('<!doctype html><head>', explicit), /"renderScale":1,"quality":"high","ambientOcclusion":"off"/);
  assert.deepEqual(patchRendering(explicit, { ambientOcclusion: null, renderScale: null }), { quality: 'high' });
  assert.deepEqual(renderingChoiceErrors({ quality: 'cinema', ambientOcclusion: 'quarter' }).map(e => e.field), ['rendering.quality', 'rendering.ambientOcclusion']);
  assert.equal(renderingChoiceErrors({ quality: null }).length, 1, 'null resets only in a panel patch');
});

test('the renderer asks for the browser multisampling only for auto in a 2D view', () => {
  const g = globalThis as typeof globalThis & Record<string, unknown>;
  try {
    assert.equal(rendererOptions().antialias, true);
    assert.equal(rendererOptions({ antialias: 'msaa-4' }).antialias, false);
    g.__APP_RENDERING__ = { antialias: 'off' };
    assert.equal(rendererOptions({ antialias: 'auto' }).antialias, false, 'the page stamp wins over the app default');
  } finally { delete g.__APP_RENDERING__; }
});

test('each eye is drawn through the anti-aliasing passes when present, into its own viewport', () => {
  const calls: string[] = [];
  const renderer = {
    setPixelRatio() {}, setSize() {}, setScissorTest(on: boolean) { calls.push(`scissor:${on}`); },
    setViewport(x: number) { calls.push(`viewport:${x}`); }, setScissor() {}, render() { calls.push('direct'); },
  } as unknown as THREE.WebGLRenderer;
  const view = new StereoRenderer(renderer, { widthM: 0.6, heightM: 0.34, tiltRad: 0, pixelsW: 1600, pixelsH: 900 }, true, { width: 800, height: 450 });
  view.passes = { render: (_scene, _camera, w, h) => calls.push(`passes:${w}x${h}`), dispose() {} };
  view.render(new THREE.Scene(), new THREE.PerspectiveCamera(), { left: [-0.03, 0, 0.6], right: [0.03, 0, 0.6] });
  assert.deepEqual(calls.filter((c) => c.startsWith('passes') || c === 'direct' || c.startsWith('viewport')), ['viewport:0', 'passes:800x450', 'viewport:800', 'passes:800x450', 'viewport:0']);
});

test('only the matching managed stereo test launch draws the two eye patterns', t => {
  const g = globalThis as typeof globalThis & { __APP_HOST__?: { handProfileRunId: string } };
  const prior = Object.getOwnPropertyDescriptor(g, 'location'), host = g.__APP_HOST__;
  t.after(() => {
    if (prior) Object.defineProperty(g, 'location', prior); else Reflect.deleteProperty(g, 'location');
    g.__APP_HOST__ = host;
  });
  const marks: unknown[][] = [];
  let scissor: number[] = [], color: unknown;
  const renderer = {
    render() {}, setViewport() {}, setScissorTest() {}, state: { buffers: { color: { setMask() {} } } },
    setScissor: (...rect: number[]) => { scissor = rect; }, setClearColor: (value: unknown) => { color = value; },
    getClearColor: (value: THREE.Color) => value, getClearAlpha: () => 1, clear: () => marks.push([...scissor, color]),
  } as unknown as THREE.WebGLRenderer;
  for (const [run, marker, stereo] of [['test', 'test', true], ['test', '', true], [null, 'test', true], ['next', 'test', true], ['test', 'test', false]] as const) {
    g.__APP_HOST__ = run ? { handProfileRunId: run } : undefined;
    Object.defineProperty(g, 'location', { configurable: true, value: new URL(`https://app.local/?app-video-eye-marker=${marker}`) });
    const view = new StereoRenderer(renderer, { widthM: 0.6, heightM: 0.34, tiltRad: 0, pixelsW: 160, pixelsH: 80 }, stereo, { width: 80, height: 80 });
    view.render(new THREE.Scene(), new THREE.PerspectiveCamera(), { left: [-.03, 0, .6], right: [.03, 0, .6] });
    assert.deepEqual(marks.splice(0), run === marker && stereo ? [
      [10, 60, 10, 10, 0xff00ff], [20, 60, 10, 10, 0x00ffff], [90, 60, 10, 10, 0x00ffff], [100, 60, 10, 10, 0xff00ff],
    ] : []);
  }
});

// Intent: Upscale (Off, 75%, 67%, 50%) and Upscaler (Linear, FSR1) reach every route the other Render fields use, FSR1 is the Type
// default (the plan's default_type answer) and a saved Linear stays Linear.
test('Upscale and Upscaler validate, travel as launch parameters and are stamped into built pages', () => {
  assert.deepEqual(renderingChoiceErrors({ upscale: '50', upscaler: 'linear' }), []);
  assert.deepEqual(renderingChoiceErrors({ upscaler: 'fsr1' }), []);
  assert.deepEqual(renderingChoiceErrors({ upscale: 'off' }, true), []);
  assert.deepEqual(renderingChoiceErrors({ upscale: null, upscaler: null }, true), []);
  assert.deepEqual(renderingChoiceErrors({ upscale: '60', upscaler: 'temporal' }).map(e => e.field), ['rendering.upscale', 'rendering.upscaler']);
  assert.deepEqual(renderingChoiceErrors({ upscale: 'app' }).map(e => e.field), ['rendering.upscale'], 'app is a runtime option, never a stored choice');
  const choice = { upscale: '67', upscaler: 'linear' } as const;
  assert.deepEqual(renderingLaunchParameters(choice), [['app-upscale', '67'], ['app-upscaler', 'linear']]);
  const launched = new Map(renderingLaunchParameters(choice));
  assert.deepEqual(renderingFromLaunch(name => launched.get(name) ?? null), choice);
  assert.match(renderingDocument('<html><head></head></html>', choice), /__APP_RENDERING__=\{"upscale":"67","upscaler":"linear"\}/);
  const fsr = new Map(renderingLaunchParameters({ upscaler: 'fsr1' }));
  assert.deepEqual(renderingFromLaunch(name => fsr.get(name) ?? null), { upscaler: 'fsr1' });
  assert.deepEqual(UPSCALER_TYPES, ['linear', 'fsr1']);
  assert.equal(resolveRendering({ upscale: '50' }).upscaler, 'fsr1', 'with no choice the Type is FSR1');
  assert.equal(resolveRendering({ upscale: '50', upscaler: 'linear' }).upscaler, 'linear', 'a saved Linear stays Linear');
  assert.deepEqual(patchRendering({ upscale: '50' }, { upscale: null }), {});
  assert.deepEqual(resolveRendering({ upscale: '75' }), { ...noPreset, antialias: 'auto', samples: 0, filter: 'none', renderScale: 1, upscale: '75' });
  assert.deepEqual(resolveRendering({ quality: 'high' }, { upscale: '50' }).upscale, '50', 'a preset leaves Upscale to its own choice');
  assert.equal(resolveRendering({ quality: 'high' }).upscale, 'off');
});

test('the per-eye scene size is the eye drawing size times Upscale, never below one pixel', () => {
  const eye = { width: 3840, height: 2160 };
  assert.deepEqual(upscaledSceneSize(eye, 'off'), eye);
  assert.deepEqual(upscaledSceneSize(eye, '75'), { width: 2880, height: 1620 });
  assert.deepEqual(upscaledSceneSize(eye, '67'), { width: 2573, height: 1447 });
  assert.deepEqual(upscaledSceneSize(eye, '50'), { width: 1920, height: 1080 });
  // Shares below 50% were asked for by the owner.
  assert.deepEqual(upscaledSceneSize(eye, '40'), { width: 1536, height: 864 });
  assert.deepEqual(upscaledSceneSize(eye, '33'), { width: 1267, height: 713 });
  assert.deepEqual(upscaledSceneSize(eye, '25'), { width: 960, height: 540 });
  assert.deepEqual(upscaledSceneSize({ width: 1, height: 1 }, '50'), { width: 1, height: 1 });
});

test('the runtime exposes Upscale, its scene size and who applies it, and logs each change of scene size once', t => {
  const g = globalThis as typeof globalThis & Record<string, unknown>;
  const original = { width: g.innerWidth, height: g.innerHeight };
  Object.assign(g, { innerWidth: 800, innerHeight: 450 });
  const lines: string[] = [];
  t.mock.method(console, 'log', (line: unknown) => { lines.push(String(line)); });
  const renderer = () => ({
    domElement: { style: {}, addEventListener() {}, removeEventListener() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 450 }), setPointerCapture() {} },
    xr: { isPresenting: false, enabled: false, getSession: () => null },
    setPixelRatio() {}, getPixelRatio: () => 1, setSize() {}, setScissorTest() {}, setViewport() {}, setScissor() {}, setAnimationLoop() {}, render() {},
  } as unknown as THREE.WebGLRenderer);
  try {
    g.__APP_RENDERING__ = { upscale: '50', upscaler: 'linear' };
    const idle = createApp(renderer(), { runtime: { pointer: false, rendering: { passes: false } }, autoStart: false });
    assert.deepEqual(idle.runtime.upscaleReport, { applied: 'unused', types: [] });
    assert.deepEqual(idle.runtime.sceneSize, { width: 800, height: 450 }, 'nobody applies Upscale: the scene stays at output size');
    idle.dispose();
    const app = createApp(renderer(), { runtime: { pointer: false, rendering: { passes: false, upscale: 'app' } }, autoStart: false });
    assert.equal(app.runtime.rendering.upscale, '50');
    assert.equal(app.runtime.rendering.upscaler, 'linear');
    assert.deepEqual(app.runtime.upscaleReport, { applied: 'app', types: ['linear'] });
    assert.deepEqual(app.runtime.sceneSize, { width: 400, height: 225 });
    assert.ok(lines.some(line => line === '[render] upscale 50% linear: scene 400x225 of 800x450 per eye (app)'), lines.join('\n'));
    lines.length = 0;
    app.runtime.setRendering({ upscale: '75' });
    assert.deepEqual(lines, ['[render] upscale 75% linear: scene 600x338 of 800x450 per eye (app)']);
    app.runtime.setRendering({ upscale: '75' });
    assert.equal(lines.length, 1, 'an unchanged scene size is not logged again');
    app.dispose();
  } finally {
    delete g.__APP_RENDERING__;
    if (original.width === undefined) delete g.innerWidth; else g.innerWidth = original.width;
    if (original.height === undefined) delete g.innerHeight; else g.innerHeight = original.height;
  }
});

test('the runtime reports the run settings and applies the render scale; an explicit scale wins over resolutionScale', () => {
  const g = globalThis as typeof globalThis & Record<string, unknown>;
  const original = { width: g.innerWidth, height: g.innerHeight };
  Object.assign(g, { innerWidth: 800, innerHeight: 450 });
  const ratios: number[] = [];
  const renderer = () => ({
    domElement: { style: {}, addEventListener() {}, removeEventListener() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 450 }), setPointerCapture() {} },
    xr: { isPresenting: false, enabled: false, getSession: () => null },
    setPixelRatio(r: number) { ratios.push(r); }, getPixelRatio: () => ratios.at(-1) ?? 1, setSize() {}, setScissorTest() {}, setViewport() {}, setScissor() {}, setAnimationLoop() {}, render() {},
  } as unknown as THREE.WebGLRenderer);
  try {
    const app = createApp(renderer(), { runtime: { pointer: false, rendering: { antialias: 'fxaa', renderScale: 1.5, passes: false } }, autoStart: false });
    assert.deepEqual({ ...app.runtime.rendering }, { ...noPreset, antialias: 'fxaa', samples: 0, filter: 'fxaa', renderScale: 1.5 });
    assert.equal(ratios.at(-1), 1.5);
    assert.throws(() => { (app.runtime.rendering as { renderScale: number }).renderScale = 2; }, 'the settings are read-only');
    app.dispose();
    const legacy = createApp(renderer(), { runtime: { pointer: false, resolutionScale: 0.8 }, autoStart: false });
    assert.equal(legacy.runtime.rendering.renderScale, 0.8, 'an app\'s own resolutionScale still applies when no Rendering scale is set');
    legacy.dispose();
    g.__APP_RENDERING__ = { renderScale: 2 };
    const stamped = createApp(renderer(), { runtime: { pointer: false, resolutionScale: 0.8 }, autoStart: false });
    assert.equal(stamped.runtime.rendering.renderScale, 2);
    stamped.dispose();
    g.__APP_RENDERING__ = { quality: 'high', ambientOcclusion: 'off' };
    assert.equal(pageRendering().quality, 'high');
    const preset = createApp(renderer(), { runtime: { pointer: false, resolutionScale: 0.8, rendering: { passes: false } }, autoStart: false });
    const updates: Array<[number, string]> = [];
    preset.runtime.onRenderingChange(s => updates.push([s.renderScale, s.ambientOcclusion]));
    assert.equal(preset.runtime.rendering.renderScale, 1);
    preset.runtime.setRendering({ quality: 'medium', ambientOcclusion: undefined });
    preset.runtime.setRendering({ renderScale: 1, ambientOcclusion: 'off' });
    preset.runtime.setRendering({ quality: 'low' });
    assert.deepEqual(updates, [[1, 'half'], [1, 'off'], [1, 'off']]);
    preset.dispose();
  } finally {
    delete g.__APP_RENDERING__;
    if (original.width === undefined) delete g.innerWidth; else g.innerWidth = original.width;
    if (original.height === undefined) delete g.innerHeight; else g.innerHeight = original.height;
  }
});

test('disposing an eye\'s passes releases every pass it made, the output pass included', async (t) => {
  const disposed: string[] = [];
  t.mock.method(OutputPass.prototype, 'dispose', () => { disposed.push('output'); });
  t.mock.method(ShaderPass.prototype, 'dispose', () => { disposed.push('shader'); });
  const renderer = { getPixelRatio: () => 1, getSize: (v: { set(x: number, y: number): unknown }) => v.set(1, 1) };
  const passes = await createEyePasses(renderer as never, { antialias: 'fxaa', samples: 0, filter: 'fxaa', renderScale: 1 });
  assert.ok(passes);
  passes.dispose();
  assert.ok(disposed.includes('output'), 'the output pass');
  assert.ok(disposed.includes('shader'), 'the FXAA pass (and the composer\'s copy pass)');
});

test('Off chosen live on a context made with the browser\'s multisampling draws each eye through an unsampled target', async () => {
  const g = globalThis as typeof globalThis & Record<string, unknown>;
  const original = { width: g.innerWidth, height: g.innerHeight };
  Object.assign(g, { innerWidth: 800, innerHeight: 450 });
  const renderer = {
    domElement: { style: {}, addEventListener() {}, removeEventListener() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 450 }), setPointerCapture() {} },
    xr: { isPresenting: false, enabled: false, getSession: () => null }, getContextAttributes: () => ({ antialias: true }),
    setPixelRatio() {}, getPixelRatio: () => 1, getSize: (v: { set(x: number, y: number): unknown }) => v.set(800, 450),
    setSize() {}, setScissorTest() {}, setViewport() {}, setScissor() {}, setAnimationLoop() {}, render() {},
  } as unknown as THREE.WebGLRenderer;
  const app = createApp(renderer, { runtime: { pointer: false }, autoStart: false });
  try {
    const runtime = app.runtime as unknown as { view: { passes: unknown }; setRendering(choice: object): void; rendering: { antialias: string } };
    assert.equal(runtime.rendering.antialias, 'auto');
    assert.equal(runtime.view.passes, null, 'Auto uses the context\'s own multisampling');
    runtime.setRendering({ antialias: 'off' });
    for (let i = 0; i < 50 && !runtime.view.passes; i++) await new Promise((r) => setTimeout(r, 10));
    assert.equal(runtime.rendering.antialias, 'off');
    assert.ok(runtime.view.passes, 'the scene no longer draws into the multisampled default framebuffer');
    runtime.setRendering({ antialias: 'auto' });
    assert.equal(runtime.view.passes, null, 'back to Auto: drawn directly again');
    assert.equal(needsPasses(resolveRendering({ antialias: 'off' }), false), false, 'a context without multisampling needs nothing for Off');
  } finally {
    app.dispose();
    if (original.width === undefined) delete g.innerWidth; else g.innerWidth = original.width;
    if (original.height === undefined) delete g.innerHeight; else g.innerHeight = original.height;
  }
});

// Intent: Eye width (Full, Panel) reaches every route the other Render fields use (XR2-362 part panel-width-eyes).
test('Eye width validates, travels as a launch parameter and is stamped into built pages', () => {
  assert.deepEqual(renderingChoiceErrors({ eyeWidth: 'panel' }), []);
  assert.deepEqual(renderingChoiceErrors({ eyeWidth: null }, true), []);
  assert.deepEqual(renderingChoiceErrors({ eyeWidth: 'half' }).map(e => e.field), ['rendering.eyeWidth']);
  const choice = { eyeWidth: 'panel' } as const;
  assert.deepEqual(renderingLaunchParameters(choice), [['app-eye-width', 'panel']]);
  const launched = new Map(renderingLaunchParameters(choice));
  assert.deepEqual(renderingFromLaunch(name => launched.get(name) ?? null), choice);
  assert.match(renderingDocument('<html><head></head></html>', choice), /__APP_RENDERING__=\{"eyeWidth":"panel"\}/);
  assert.deepEqual(patchRendering({ eyeWidth: 'panel' }, { eyeWidth: null }), {});
  assert.equal(resolveRendering().eyeWidth, 'full', 'Full is the default');
  assert.equal(resolveRendering({ quality: 'low' }).eyeWidth, 'panel', 'Low draws Panel width');
  assert.equal(resolveRendering({ quality: 'high' }).eyeWidth, 'full');
  assert.equal(resolveRendering({ quality: 'low' }, { eyeWidth: 'full' }).eyeWidth, 'full', 'an explicit Eye width beats the preset');
  assert.equal(resolveRendering({ eyeWidth: 'panel' }).eyeWidth, 'panel');
});

test('Eye width Panel narrows the drawing only where the window shows less than the page', () => {
  assert.equal(eyeWidthShare('panel', { page: 3840, shown: 1920 }), .5, 'a 3D display shows 1920 of a 3840-pixel eye');
  assert.equal(eyeWidthShare('full', { page: 3840, shown: 1920 }), null);
  assert.equal(eyeWidthShare('panel', { page: 1920, shown: 1920 }), null, 'a display that does not squeeze has nothing to narrow');
  assert.equal(eyeWidthShare('panel', null), null, 'a browser or an older host does not say');
  assert.ok(isEyeWidthReport({ page: 3840, shown: 1920 }));
  for (const bad of [{ page: 3840 }, { page: 3840, shown: 0 }, { page: 3840, shown: 1920.5 }, { page: 3840, shown: 1920, extra: 1 }, null, []]) assert.equal(isEyeWidthReport(bad), false);
});

test('Panel draws each eye at the shown width in its own viewport while the canvas box and viewSize keep the page width', () => {
  const calls: unknown[][] = [];
  const style: Record<string, string> = {};
  const renderer = {
    domElement: { style },
    setScissorTest() {}, setPixelRatio: (r: number) => calls.push(['ratio', r]), setSize: (...a: unknown[]) => calls.push(['size', ...a]),
    setViewport: (...a: unknown[]) => calls.push(['viewport', ...a]), setScissor() {}, render() {},
  } as unknown as THREE.WebGLRenderer;
  const view = new StereoRenderer(renderer, { widthM: 0.6, heightM: 0.34, tiltRad: 0, pixelsW: 3840, pixelsH: 2160 }, true, { width: 3840, height: 2160 }, { resolutionScale: 1.25 });
  view.setWidthShare(.5);
  view.applyCanvasSize();
  assert.deepEqual(calls, [['ratio', 1.25], ['size', 3840, 2160, false]], 'two eyes of 1920 units at the resolution scale');
  assert.deepEqual([style.width, style.height, style.imageRendering], ['7680px', '2160px', 'pixelated']);
  assert.deepEqual(view.viewSize(), { width: 3840, height: 2160 });
  assert.deepEqual(view.drawingSize(), { width: 2400, height: 2700 }, '1920 x 1.25 by 2160 x 1.25');
  calls.length = 0;
  view.render(new THREE.Scene(), new THREE.PerspectiveCamera(), { left: [-.03, 0, .6], right: [.03, 0, .6] });
  assert.deepEqual(calls.filter(c => c[0] === 'viewport'), [['viewport', 0, 0, 1920, 2160], ['viewport', 1920, 0, 1920, 2160], ['viewport', 0, 0, 3840, 2160]]);
  view.setWidthShare(null);
  view.applyCanvasSize();
  assert.equal(style.imageRendering, '', 'Full returns to ordinary sampling');
  assert.deepEqual(view.drawingSize(), { width: 4800, height: 2700 });
});

// The headset Render tab (Anti-aliasing On, Foveation): a headset session takes the context's anti-aliasing, so On is its own choice.
test('On asks for the browser multisampling whatever the view, and Foveation is a 0 to 1 choice that rides the launch', () => {
  assert.equal(rendererOptions({ antialias: 'on' }).antialias, true);
  assert.deepEqual(renderingChoiceErrors({ foveation: 0.5 }), []);
  assert.deepEqual(renderingChoiceErrors({ foveation: 1.5 }).map(e => e.field), ['rendering.foveation']);
  assert.deepEqual(renderingChoiceErrors({ foveation: 0.25 }).map(e => e.field), ['rendering.foveation'], 'steps of 0.1');
  assert.equal(resolveRendering({ foveation: '0.3' }).foveation, 0.3, 'a launch parameter is text');
  assert.equal(resolveRendering().foveation, FOVEATION.default);
  assert.ok(FOVEATION.default < FOVEATION.max, 'smoother than the 1 three.js uses when nothing sets it');
  const launched = new Map(renderingLaunchParameters({ foveation: 0 }));
  assert.deepEqual([...launched], [['app-foveation', '0']]);
  assert.deepEqual(renderingFromLaunch(name => launched.get(name) ?? null), { foveation: 0 }, 'Foveation 0 is a choice, not an absent one');
});

// XR2-1151 part foveation-readings: the panel accepts the draw-path fields of a headset readback and refuses a value it cannot read.
test('an XR readback carries the layer depth, the multisample extension and the draw path', () => {
  const base = { contextAntialias: true, layer: 'projection', width: 3360, height: 1760, foveation: 0, foveationSupported: true, framebufferScale: 1, chosen: { antialias: 'auto', renderScale: 1, foveation: 0 } };
  assert.ok(isXrReadback(base), 'a runtime that sends none of them is still read');
  assert.ok(isXrReadback({ ...base, ignoreDepthValues: true, multisampledRenderToTexture: false, drawPath: 'direct-multisampled' }));
  for (const bad of [{ ignoreDepthValues: 1 }, { multisampledRenderToTexture: 'yes' }, { drawPath: 'blit' }]) assert.equal(isXrReadback({ ...base, ...bad }), false, JSON.stringify(bad));
});
