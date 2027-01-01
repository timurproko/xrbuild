import assert from 'node:assert/strict';
import test from 'node:test';
import { parsePortableRunValues, type RunPlatform } from '../src/portable-run-values.ts';
import { PortableRunValueError } from '../src/portable-run-plugins.ts';

const show = (value: unknown) => { try { return JSON.stringify(value); } catch { return String(value); } };
const refused = (platform: RunPlatform, raw: unknown, label = show(raw)) =>
  assert.throws(() => parsePortableRunValues(platform, raw), PortableRunValueError, `${platform} must refuse ${label}`);
const freeze = <T>(value: T): T => { if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value); } return value; };
const block = { owner: 'workspace:tracker', schema: 'smoothing', schemaVersion: '1.0.0', values: { enabled: false } };
const FULL = {
  browser: { general: { monitor: 'primary', inputs: ['mouse', 'hand'], fullscreen: false, perspective: true }, mouse: { cursor: 'ring-dot', cursorScale: 1.5 },
    hands: { presetId: 'p-office' }, render: { antialias: 'auto', ambientOcclusion: 'off', renderScale: 1, quality: 'high', preset: 'low' }, plugins: [block] },
  desktop: { general: { display: 'provider:stereo-panel', monitor: 'slot:left-wall', inputs: ['keyboard'], fullscreen: true, perspective: false }, mouse: { cursor: 'arrow', cursorScale: 5 },
    hands: { presetId: 'p-1' }, debug: { layoutIds: ['fps', 'latency'], overlay: true, closeButton: false }, render: { renderScale: 0.5 }, plugins: [block] },
  headset: { general: { inputs: ['hand', 'controller'], handRay: false, controllerModels: 'simple' }, hands: { presetId: 'p-headset' },
    pointer: { rayColor: '#ff8800', rayDot: false, dotStyle: 'ring-dot', dotScale: 2.7, dotColor: '#112233' },
    controllers: { left: { trigger: 'press' }, right: { trigger: 'press', 'button-a': 'fire' } }, plugins: [block] },
};

test('each platform keeps its complete payload as detached intent', () => {
  for (const platform of ['browser', 'desktop', 'headset'] as const) {
    const input = freeze(structuredClone(FULL[platform])), parsed = parsePortableRunValues(platform, input) as any;
    assert.deepEqual(parsed, FULL[platform]);
    parsed.plugins[0].values.enabled = true; parsed.general.inputs.length = 0;
    assert.deepEqual(input, FULL[platform]);
    assert.deepEqual(parsePortableRunValues(platform, JSON.parse(JSON.stringify(input))), FULL[platform]);
    assert.deepEqual(parsePortableRunValues(platform, {}), {});
  }
});
test('explicit false, empty and default-looking choices survive; only empty groups are dropped', () => {
  const explicit = { general: { inputs: [], fullscreen: false, perspective: false }, debug: { layoutIds: [] }, render: { antialias: 'auto', ambientOcclusion: 'off', renderScale: 1 } };
  assert.deepEqual(parsePortableRunValues('desktop', explicit), explicit);
  assert.deepEqual(parsePortableRunValues('desktop', { general: {}, mouse: {}, render: {}, plugins: [] }), {});
  assert.deepEqual(parsePortableRunValues('browser', { render: { renderScale: 1 } }), { render: { renderScale: 1 } }, 'Inherit stays absent beside an explicit choice');
});
test('inputs, layouts and scales have one stored form', () => {
  assert.deepEqual(parsePortableRunValues('browser', { general: { inputs: ['hand', 'keyboard', 'mouse'] } }).general!.inputs, ['mouse', 'keyboard', 'hand']);
  assert.deepEqual(parsePortableRunValues('headset', { general: { inputs: ['controller', 'hand'] } }).general!.inputs, ['hand', 'controller']);
  assert.deepEqual(parsePortableRunValues('desktop', { debug: { layoutIds: ['b', 'a', 'b'] } }).debug!.layoutIds, ['a', 'b']);
  assert.equal(parsePortableRunValues('browser', { mouse: { cursorScale: 1.1 + 0.1 } }).mouse!.cursorScale, 1.2);
});
test('saved ray and model choices survive every input subset', () => {
  let saved: any = parsePortableRunValues('headset', { general: { inputs: ['hand', 'controller'], handRay: true, controllerModels: 'off' } });
  for (const inputs of [['hand'], ['controller'], [], ['hand', 'controller']]) {
    saved = parsePortableRunValues('headset', { ...saved, general: { ...saved.general, inputs } });
    assert.deepEqual(saved, { general: { inputs, handRay: true, controllerModels: 'off' } });
  }
  const withoutInputs = { general: { handRay: true, controllerModels: 'off' } };
  assert.deepEqual(parsePortableRunValues('headset', withoutInputs), withoutInputs);
});
test('cursor and render choices follow the runtime validators', () => {
  for (const cursor of ['auto', 'system', 'ring', 'ring-dot', 'arrow']) assert.deepEqual(parsePortableRunValues('desktop', { mouse: { cursor } }), { mouse: { cursor } });
  for (const cursorScale of [1, 5, 2.3]) assert.deepEqual(parsePortableRunValues('desktop', { mouse: { cursorScale } }), { mouse: { cursorScale } });
  for (const cursorScale of [0.9, 5.1, 1.05, NaN, Infinity, '2', null]) refused('desktop', { mouse: { cursorScale } }, `cursorScale ${cursorScale}`);
  for (const bad of [{ cursor: 'pointer' }, { cursor: 1 }, { preview: true }, { dot: true }]) refused('browser', { mouse: bad });
  for (const antialias of ['auto', 'off', 'msaa-2', 'msaa-4', 'msaa-8', 'fxaa', 'smaa']) assert.deepEqual(parsePortableRunValues('browser', { render: { antialias } }), { render: { antialias } });
  for (const bad of [{ antialias: 'taa' }, { antialias: null }, { ambientOcclusion: 'quarter' }, { renderScale: 0.6 }, { renderScale: 2.25 }, { renderScale: '1' }, { quality: 'ultra' }, { preset: 'custom' }, { preset: null }, { shadows: true }]) refused('browser', { render: bad });
});
test('Hands and Debug references are checked by shape only', () => {
  assert.deepEqual(parsePortableRunValues('browser', { hands: { presetId: 'p-deleted-long-ago' } }), { hands: { presetId: 'p-deleted-long-ago' } });
  assert.deepEqual(parsePortableRunValues('desktop', { debug: { layoutIds: ['deleted-layout'] } }), { debug: { layoutIds: ['deleted-layout'] } });
  for (const presetId of ['default', 'custom', '', 'office', `p-${'a'.repeat(65)}`, null, 3]) refused('desktop', { hands: { presetId } });
  assert.deepEqual(parsePortableRunValues('headset', { hands: { presetId: 'p-1' } }), { hands: { presetId: 'p-1' } }); refused('headset', { hands: { presetId: 'default' } });
  refused('desktop', { hands: {} }); refused('desktop', { hands: { presetId: 'p-1', smoothing: 1 } });
  for (const id of ['none', '~custom', 'Upper', '', '../x', 'a'.repeat(49), 4]) refused('desktop', { debug: { layoutIds: [id] } });
  refused('desktop', { debug: { layoutIds: ['a'], cards: [] } });
  // Overlay and Close button are Debug choices of their own: each may be stored without layouts, and only as on or off.
  assert.deepEqual(parsePortableRunValues('desktop', { debug: { overlay: false } }), { debug: { overlay: false } });
  assert.deepEqual(parsePortableRunValues('desktop', { debug: { closeButton: true } }), { debug: { closeButton: true } });
  assert.deepEqual(parsePortableRunValues('desktop', { debug: {} }), {});
  for (const bad of [{ overlay: 'on' }, { overlay: null }, { closeButton: 1 }]) refused('desktop', { debug: bad });
  const many = Array.from({ length: 65 }, (_, i) => `l${i}`);
  assert.equal(parsePortableRunValues('desktop', { debug: { layoutIds: many.slice(1) } }).debug!.layoutIds.length, 64);
  refused('desktop', { debug: { layoutIds: many } }, '65 layouts');
});
test('display and monitor choices are logical identities, never hardware', () => {
  for (const display of ['desktop', 'provider:stereo-panel']) assert.deepEqual(parsePortableRunValues('desktop', { general: { display } }), { general: { display } });
  for (const display of ['desktop:0', 'provider:', 'provider:Panel', 'provider:a/b', `provider:${'a'.repeat(49)}`, 'stereo-panel', 0, null]) refused('desktop', { general: { display } });
  for (const monitor of [0, 1, '1', 'desktop:0', 'slot:', 'slot:1', 'slot:SN_123', 'primary ', null]) refused('browser', { general: { monitor } });
});
test('fields outside the portable payload are refused, not stripped', () => {
  const excluded = ['platform', 'runPlatform', 'dev', 'devServer', 'settings', 'appSettings', 'uiKit', 'controllerMapping', 'bindings', 'actions', 'id', 'title', 'version', 'embed',
    'publish', 'deployment', 'appearance', 'theme', 'recording', 'calibration', 'serial', 'secrets', 'path', 'parameters', 'headset', 'renderingDefaults', 'renderingPreset', 'flat', 'display', 'input', 'cameraView', 'closeButton'];
  for (const platform of ['browser', 'desktop', 'headset'] as const) for (const key of excluded) {
    refused(platform, { [key]: 'x' });
    refused(platform, { general: { [key]: true } });
  }
  for (const plugins of [{ desktop: { monitor: 1 } }, { tracker: { serial: 'x' } }, 'x', null]) refused('desktop', { plugins });
  refused('browser', { general: { display: 'desktop' } }); refused('browser', { debug: { layoutIds: [] } });
  for (const key of ['mouse', 'debug']) refused('headset', { [key]: (FULL.desktop as any)[key] });
  for (const bad of [{ ambientOcclusion: 'off' }, { upscale: '50' }, { eyeWidth: 'panel' }, { quality: 'high' }, { preset: 'low' }]) refused('headset', { render: bad });
  for (const key of ['monitor', 'fullscreen', 'perspective']) refused('headset', { general: { [key]: (FULL.desktop.general as any)[key] } });
  for (const mode of ['vr', 'mr'] as const) assert.deepEqual(parsePortableRunValues('headset', { general: { mode } }), { general: { mode } });
  refused('desktop', { general: { mode: 'vr' } });
  refused('browser', { general: { mode: 'vr' } });
  for (const key of ['handRay', 'controllerModels']) refused('desktop', { general: { [key]: (FULL.headset.general as any)[key] } });
});
test('wrong types, nesting and prototype tricks are refused', () => {
  for (const raw of [null, undefined, [], 'x', 1, new Date(), new Map(), Object.create({ general: {} })]) refused('browser', raw);
  for (const general of [null, [], 'x', { fullscreen: 'yes' }, { perspective: 1 }, { inputs: 'mouse' }, { inputs: ['mouse', 'mouse'] }, { inputs: ['controller'] }, { inputs: ['none'] }, { inputs: [['mouse']] }]) refused('browser', { general });
  for (const general of [{ inputs: ['mouse'] }, { inputs: ['hand', 'hand'] }, { handRay: 'on' }, { handRay: null }, { controllerModels: 'ghost' }, { controllerModels: true }, { mode: 'ar' }, { mode: 'VR' }, { mode: true }]) refused('headset', { general });
  refused('browser', JSON.parse('{"__proto__":{"general":{}}}'), '__proto__');
  refused('browser', JSON.parse('{"general":{"__proto__":{"fullscreen":true}}}'), 'nested __proto__');
  refused('browser', { constructor: {} }); refused('browser', { general: { toString: true } }, 'toString');
  refused('browser', { general: { fullscreen: undefined } }, 'undefined'); refused('browser', { general: { get fullscreen() { return true; } } }, 'accessor');
  refused('browser', { general: { inputs: new Array(2) } }, 'sparse list'); refused('browser', { [Symbol('x')]: 1 }, 'symbol');
  for (const platform of ['Browser', 'visor', '', 'constructor', undefined]) refused(platform as RunPlatform, {}, `platform ${platform}`);
});
// Intent: Headset's whole first settings block, Controllers included, is one Run preset system, so a Headset Run value
// carries both controllers' bindings.
test('Headset Run values carry both controllers\' bindings whole, as a schema would', () => {
  const mirror = { left: { trigger: 'press', squeeze: 'grab' }, right: {} };
  assert.deepEqual(parsePortableRunValues('headset', { controllers: mirror }), { controllers: mirror });
  for (const controllers of [{ left: { trigger: 'press' } }, { right: {} }, { left: {}, right: {}, extra: {} }, { left: { trigger: 3 }, right: {} },
    { left: { 'not-an-input': 'press' }, right: {} }, { left: {}, right: { menu: 'press' } }, { left: [], right: {} }, null, 'default'])
    refused('headset', { controllers });
  refused('headset', { general: { controllers: mirror } });
  for (const platform of ['browser', 'desktop'] as const) refused(platform, { controllers: mirror });
});
test('refusals do not repeat supplied values', () => {
  for (const raw of [{ general: { monitor: 'SECRET-1' } }, { 'SECRET-1': 1 }, { plugins: [{ ...block, values: { note: 'SECRET-1' } }] }])
    assert.throws(() => parsePortableRunValues('desktop', raw), (error: Error) => !error.message.includes('SECRET-1'));
});

// The desktop host reads plugins.desktop.frameGovernor; Browser and Headset have no such switch.
test('the Sync render with tracking switch is a desktop value that reaches the host config', async () => {
  const { projectPortableValues } = await import('../ui/shared/models/portable-run-adapter.ts');
  assert.deepEqual(parsePortableRunValues('desktop', { general: { frameGovernor: false } }), { general: { frameGovernor: false } });
  refused('desktop', { general: { frameGovernor: 'off' } });
  refused('browser', { general: { frameGovernor: false } });
  refused('headset', { general: { frameGovernor: false } });
  const off = projectPortableValues('desktop', { plugins: { desktop: { fullscreen: true } } }, { general: { frameGovernor: false } });
  assert.deepEqual(off.manifest.plugins.desktop, { fullscreen: true, frameGovernor: false });
  const unset = projectPortableValues('desktop', { plugins: { desktop: { fullscreen: true } } }, { general: {} });
  assert.equal('frameGovernor' in unset.manifest.plugins.desktop, false, 'an unset switch leaves the app\'s own value');
});
// Intent: the owner asked for a lowest render rate (for example 45 fps), a "how hard to keep tracking ready" setting and,
// on the approved mockup, a Rate step.
test('Sync render with tracking steppers are desktop values in 5-step positions that reach the host config', async () => {
  const { projectPortableValues } = await import('../ui/shared/models/portable-run-adapter.ts');
  const general = { frameGovernorMinFps: 45, frameGovernorTargetHz: 35, frameGovernorStepFps: 5 };
  assert.deepEqual(parsePortableRunValues('desktop', { general }), { general });
  for (const bad of [15, 65, 47, 45.5, '45', null]) {
    refused('desktop', { general: { frameGovernorMinFps: bad } }, `render target ${bad}`);
    refused('desktop', { general: { frameGovernorTargetHz: bad } }, `tracking target ${bad}`);
  }
  for (const bad of [0, 20, 7, 7.5, '5', null]) refused('desktop', { general: { frameGovernorStepFps: bad } }, `rate step ${bad}`);
  refused('browser', { general: { frameGovernorMinFps: 45 } });
  refused('headset', { general: { frameGovernorTargetHz: 45 } });
  refused('browser', { general: { frameGovernorStepFps: 5 } });
  assert.deepEqual(projectPortableValues('desktop', { plugins: { desktop: { fullscreen: true } } }, { general }).manifest.plugins.desktop, { fullscreen: true, ...general });
  assert.deepEqual(projectPortableValues('desktop', {}, { general: {} }).manifest.plugins?.desktop, undefined, 'unset steppers leave the host defaults');
});
// Intent: a Run preset's render group stores Upscale and Upscaler like the other Render fields.
test('Run presets accept Upscale and Upscaler and refuse values the runtime would refuse', () => {
  for (const upscale of ['off', '75', '67', '50', '40', '33', '25']) assert.deepEqual(parsePortableRunValues('browser', { render: { upscale, upscaler: 'linear' } }), { render: { upscale, upscaler: 'linear' } });
  assert.deepEqual(parsePortableRunValues('desktop', { render: { upscale: 'off' } }), { render: { upscale: 'off' } }, 'an explicit Off survives');
  for (const bad of [{ upscale: '60' }, { upscale: 50 }, { upscale: 'app' }, { upscale: null }, { upscaler: 'temporal' }, { upscaler: null }]) refused('browser', { render: bad });
  refused('headset', { render: { upscale: '50' } });
});

// Intent: a Run preset's render group stores Eye width like the other Render fields.
test('Run presets accept Eye width and refuse values the runtime would refuse', () => {
  for (const eyeWidth of ['full', 'panel']) assert.deepEqual(parsePortableRunValues('browser', { render: { eyeWidth } }), { render: { eyeWidth } });
  for (const bad of [{ eyeWidth: 'half' }, { eyeWidth: 1 }, { eyeWidth: null }]) refused('browser', { render: bad });
});

// Intent: the Pointer tab's saved look travels with a headset preset, and a bad value is refused instead of kept.
test('a headset Pointer look is kept whole or in part, and any bad field is refused', () => {
  assert.deepEqual(parsePortableRunValues('headset', { pointer: { dotScale: 2.7 } }), { pointer: { dotScale: 2.7 } });
  assert.deepEqual(parsePortableRunValues('headset', { pointer: { rayDot: false } }), { pointer: { rayDot: false } });
  for (const pointer of [{ rayColor: 'red' }, { rayColor: '#fff' }, { rayDot: 'on' }, { dotStyle: 'star' }, { dotScale: 2.74 }, { dotScale: 5.1 }, { dotScale: 0.9 }, { dotColor: 3 }, { extra: 1 }, []])
    refused('headset', { pointer });
  refused('desktop', { pointer: { rayDot: true } }); refused('browser', { pointer: { rayDot: true } });
});

// Intent (XR2-1016): Domain is a Desktop Run value in Main, saved in presets; Browser and Headset have no Main. It is judged by the
// packager's own rule, and an explicit empty Domain means no Domain rather than the app's own.
test('Main stores a Domain on Desktop only, as the package storage rule allows, and an empty one is kept', async () => {
  const { projectPortableValues } = await import('../ui/shared/models/portable-run-adapter.ts');
  assert.deepEqual(parsePortableRunValues('desktop', { main: { domain: 'Example Company' } }), { main: { domain: 'Example Company' } });
  assert.deepEqual(parsePortableRunValues('desktop', { main: { domain: '' } }), { main: { domain: '' } }, 'an empty Domain is an explicit choice');
  for (const bad of ['../other', 'a/b', 'Америя', 'CON', 'ends.', 'x'.repeat(65), null, 7, ['Example Company']]) refused('desktop', { main: { domain: bad } }, `Domain ${show(bad)}`);
  refused('desktop', { main: { domain: 'Example Company', extra: 1 } });
  refused('browser', { main: { domain: 'Example Company' } });
  refused('headset', { main: { domain: 'Example Company' } });
  const app = { domain: 'Old Company' };
  assert.equal(projectPortableValues('desktop', app, { main: { domain: 'Example Company' } }).manifest.domain, 'Example Company', 'a preset\'s Domain replaces the app\'s');
  assert.equal(projectPortableValues('desktop', app, {}).manifest.domain, 'Old Company', 'a preset without a Domain keeps the app\'s own');
  assert.equal('domain' in projectPortableValues('desktop', app, { main: { domain: '' } }).manifest, false, 'an empty Domain clears the app\'s');
  assert.equal(app.domain, 'Old Company', 'the app is not changed');
});

// Intent: Save preset stores the Domain shown even when empty; a preset saved with no Domain must stay checked after a reload,
// when the shown values carry no Domain, while a different Domain is still a different choice.
test('a preset with an empty Domain matches values with none, and a different Domain does not', async () => {
  const { samePortableValues } = await import('../ui/shared/models/portable-run-adapter.ts');
  const saved = { main: { domain: '' }, general: { fullscreen: true } };
  assert.equal(samePortableValues(saved, { general: { fullscreen: true } }), true);
  assert.equal(samePortableValues(saved, { main: { domain: 'Example Company' }, general: { fullscreen: true } }), false);
});
