// Every setting in the tabs of an app's Run settings block (Display, Render, Debug and Other; on Headset also Pointer, Hands
// and Controller) is a Run value: a change shows Custom, a Run preset saves it, choosing the preset brings it back and Reset
// clears it. This check reads which controls those tabs draw, from their sources and the platforms' Run declarations, and fails
// for one that the Run values cannot hold or that the list below does not name yet. The App card (the app's own settings, its
// libraries and AI) stays outside Run presets.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parsePortableRunValues, type RunPlatform } from '../src/portable-run-values.ts';
import { GOVERNOR_TUNING } from '../ui/shared/models/frame-governor-tuning.ts';
import { BUILTIN_RUN_DECLARATIONS } from '../ui/shared/models/platform-declarations.ts';
import { matchingPortablePreset } from '../ui/shared/models/portable-run-adapter.ts';
import { runFieldValues, runGroupValues } from '../ui/shared/models/run-settings-state.ts';
import { HEADSET_RUN } from './fixtures/headset-run-declaration.ts';

type Samples = Partial<Record<RunPlatform, object>>;
const read = (file: string) => readFileSync(new URL(`../ui/${file}`, import.meta.url), 'utf8');
const DECLARATIONS: Record<RunPlatform, { parameters: readonly any[] }> = { desktop: BUILTIN_RUN_DECLARATIONS.desktop, browser: BUILTIN_RUN_DECLARATIONS.browser, headset: HEADSET_RUN };

/** The block's tabs by section key, in their order. A new tab needs its settings in the Run values and in this file. */
const TABS = ['main', 'general', 'mouse', 'pointer', 'hands', 'debug', 'render', 'controllers'];
const host = (values: object): Samples => ({ desktop: values, browser: values });
const everywhere = (values: object): Samples => ({ desktop: values, browser: values, headset: values });
/**
 * Each control the tabs draw by name (a switch read by its id as `#id`), with the Run values it saves on each platform that
 * draws it. The declared controls (Output, Input, Fullscreen, Camera, Sync render with tracking, Mode and the Pointer
 * switches) are checked from the Run declarations instead.
 */
const CONTROLS: Record<string, Samples> = {
  domain: { desktop: { main: { domain: 'Studio' } } },
  cursor: host({ mouse: { cursor: 'arrow' } }),
  cursorDot: host({ mouse: { cursor: 'ring-dot' } }),
  cursorScale: host({ mouse: { cursorScale: 1.5 } }),
  handPreset: everywhere({ hands: { presetId: 'p-office' } }),
  debugLayouts: { desktop: { debug: { layoutIds: ['fps'] } } },
  '#settings-debug-overlay': { desktop: { debug: { overlay: true } } },
  closeButton: { desktop: { debug: { closeButton: false } } },
  pointerController: { headset: { general: { controllerModels: 'simple' } } },
  pointerMode: { headset: { general: { handRay: true, controllerRay: false } } },
  pointerDotMode: { headset: { pointer: { rayDot: true, handDot: false, controllerDot: true } } },
  pointerRayColor: { headset: { pointer: { rayColor: '#ff8800' } } },
  pointerDotStyle: { headset: { pointer: { dotStyle: 'ring' } } },
  pointerDotColor: { headset: { pointer: { dotColor: '#112233' } } },
  pointerDotScale: { headset: { pointer: { dotScale: 2 } } },
  'rendering.quality': host({ render: { preset: 'low' } }),
  'rendering.antialias': { ...host({ render: { antialias: 'fxaa' } }), headset: { render: { antialias: 'off' } } },
  'rendering.ambientOcclusion': host({ render: { ambientOcclusion: 'half' } }),
  'rendering.renderScale': everywhere({ render: { renderScale: 1.5 } }),
  'rendering.upscale': host({ render: { upscale: '50' } }),
  'rendering.upscaler': host({ render: { upscaler: 'linear' } }),
  'rendering.eyeWidth': host({ render: { eyeWidth: 'panel' } }),
  'rendering.foveation': { headset: { render: { foveation: 0.3 } } },
  ...Object.fromEntries(GOVERNOR_TUNING.map(setting => [setting.key, { desktop: { general: { [setting.key]: setting.min } } }])),
  // Headset's Environment, once the Display tab draws it.
  environmentColor: { headset: { general: { environment: { color: '#336699' } } } },
  // MR's look is saved beside the Color, each value left out at its default.
  environmentBrightness: { headset: { general: { environment: { brightness: 60 } } } },
  environmentTint: { headset: { general: { environment: { tint: '#3366ff' } } } },
  environmentTintStrength: { headset: { general: { environment: { tintStrength: 40 } } } },
};
/** The Controller tab draws no form fields: its bindings are one Headset Run value. */
const UNNAMED: Record<string, Samples> = { 'Controller bindings': { headset: { controllers: { left: { trigger: 'press' }, right: { trigger: 'press', 'button-a': 'fire' } } } } };

/** The names the tabs' controls carry, read from the sections and the models they draw. */
function drawnNames(): Set<string> {
  const names = new Set<string>(GOVERNOR_TUNING.map(setting => setting.key));
  const add = (source: string, pattern: RegExp, prefix = '') => { for (const match of source.matchAll(pattern)) names.add(prefix + match[1]); };
  for (const file of sectionFiles()) {
    const source = read(`features/settings/sections/${file}`);
    add(source, /\bname="([\w.]+)"/g);
    for (const [tag] of source.matchAll(/<Switch\b[^>]*>/g)) if (!/\bname=|\{\.\.\./.test(tag)) add(tag, /\bid="(settings-[\w-]+)"/g, '#');
  }
  const models = read('features/apps/run-params/settings-models.js'), rendering = read('features/apps/run-params/rendering-model.js');
  add(models, /\b(?:selectModel|mode|colour)\('([\w.]+)'/g); add(models, /\bname: '([\w.]+)'/g);
  add(rendering, /\bchoose\('[^']*', '(\w+)'/g, 'rendering.'); add(rendering, /\bname: '([\w.]+)'/g);
  return names;
}
const sectionFiles = () => [...read('features/settings/sections/index.ts').matchAll(/^import '\.\/([\w-]+\.tsx)';/gm)].map(match => match[1]);

/** The Run values one declared control saves when it changes from its default. */
function declaredSample(platform: RunPlatform, parameter: any): object {
  const view = { platform, values: {} };
  if (parameter.optionSource === 'monitors') return { general: { monitor: 'slot:left-wall' } };
  if (parameter.optionSource === 'displays') return runGroupValues(runFieldValues(view, 'display', { display: 'provider:holo' }), 'general', { monitor: 'slot:left-wall' });
  assert.equal(parameter.optionSource, undefined, `${platform} ${parameter.id}: say here which Run value its options save`);
  const changed = parameter.control === 'switch' ? !(parameter.default ?? false)
    : parameter.control === 'multi-select' ? [parameter.options.find((option: any) => !parameter.default.includes(option.value))?.value ?? parameter.options[0].value].slice(0, 1)
    : parameter.control === 'dropdown' ? parameter.options.find((option: any) => option.value !== parameter.default)?.value
    : assert.fail(`${platform} ${parameter.id}: a ${parameter.control} needs a sample here`);
  return runFieldValues(view, parameter.id, changed);
}

/** Kept whole by the Run values, and not what an empty preset holds, so a change of it shows Custom. */
function assertRunValue(platform: RunPlatform, values: object, what: string) {
  assert.ok(Object.keys(values).length, `${what} saves nothing on ${platform}`);
  let parsed: unknown;
  assert.doesNotThrow(() => { parsed = parsePortableRunValues(platform, values); }, `${what} is no ${platform} Run value: add it to the portable Run values (src/portable-run-values.ts)`);
  assert.deepEqual(parsed, values, `${what} is not kept whole by a ${platform} Run preset`);
  assert.equal(matchingPortablePreset([{ id: 'empty', values: {} }], values as any), null, `${what} on ${platform} changes no preset match`);
}

test('the Run settings block has the tabs this check knows; the App card is none of them', () => {
  const keys = sectionFiles().map(file => /registerSection\(\{\s*key: '(\w+)'/.exec(read(`features/settings/sections/${file}`))?.[1]);
  assert.deepEqual(keys, TABS, 'a new tab needs its settings in Run presets and in this check');
});

test('every declared Run control of Desktop, Browser and Headset is saved by Run presets, except the Dev server choice of this computer', () => {
  for (const [platform, declaration] of Object.entries(DECLARATIONS) as Array<[RunPlatform, { parameters: readonly any[] }]>) {
    const kept = declaration.parameters.filter(parameter => parameter.preset !== false);
    assert.ok(kept.length >= 3, `${platform} declares its controls`);
    assert.deepEqual(declaration.parameters.filter(parameter => parameter.preset === false).map(parameter => [parameter.id, parameter.placement]), [['dev', 'platform-row']],
      `${platform}: only Dev server, beside the platform and outside the tabs, is left out of Run presets`);
    for (const parameter of kept) assertRunValue(platform, declaredSample(platform, parameter), `${parameter.id} (${parameter.label})`);
  }
});

test('every other control of the tabs is saved by Run presets on each platform that draws it', () => {
  const names = drawnNames();
  for (const name of ['domain', 'cursor', 'handPreset', 'debugLayouts', '#settings-debug-overlay', 'closeButton', 'rendering.antialias', 'pointerDotStyle'])
    assert.ok(names.has(name), `the check still finds ${name}: if its name changed, update CONTROLS`);
  const missing = [...names].filter(name => !Object.hasOwn(CONTROLS, name));
  assert.deepEqual(missing, [], 'drawn in the Run settings tabs but not known as a Run value: save it with the Run values and add it to CONTROLS');
  for (const [name, samples] of [...Object.entries(CONTROLS).filter(([name]) => names.has(name)), ...Object.entries(UNNAMED)])
    for (const [platform, values] of Object.entries(samples) as Array<[RunPlatform, object]>) assertRunValue(platform, values, name);
});
