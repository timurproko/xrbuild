// The Run declaration catalog: built-in Desktop and Browser declarations and the public Headset one reproduce the
// merged-base fields literally; the slot table and undeclared targets are unchanged. Pure: no DOM, server or IO.
import assert from 'node:assert/strict';
import test from 'node:test';
import { BUILTIN_RUN_DECLARATIONS, PLATFORM_SLOT_MAPPING, platformCapabilities } from '../ui/shared/models/platform-declarations.ts';
import { HEADSET_DECLARATION, HEADSET_RUN, headsetRegistry } from './fixtures/headset-run-declaration.ts';
import { BASELINE_FIELDS } from './fixtures/run-model-baseline.ts';
import { admitRunDeclaration, runRegistryOf } from '../src/run-declarations.ts';

const shape = (d: any) => d.parameters.map((p: any) => ({ id: p.id, label: p.label, control: p.control, placement: p.placement, preset: p.preset, summary: p.summary,
  options: p.options?.map((o: any) => [o.value, o.label]), optionSource: p.optionSource, default: p.default }));

test('Desktop and Browser declare the base fields, switches and Dev server in base order', () => {
  for (const platform of ['desktop', 'browser'] as const) {
    const base = BASELINE_FIELDS[platform], d = shape(BUILTIN_RUN_DECLARATIONS[platform]);
    assert.deepEqual(d.map((p: any) => p.id), [...base.fields.map(f => f.id), ...base.switches.map(f => f.id), ...base.platformRow.map(f => f.id), ...(platform === 'desktop' ? ['frameGovernor'] : [])], platform);
    for (const field of base.fields) {
      const p = d.find((x: any) => x.id === field.id);
      assert.equal(p.label, field.label); assert.equal(p.control, field.control);
      if (Array.isArray(field.options)) assert.deepEqual(p.options, field.options);
      assert.deepEqual(p.default, field.default);
    }
    for (const sw of base.switches) {
      const p = BUILTIN_RUN_DECLARATIONS[platform].parameters.find(x => x.id === sw.id)!;
      const label = sw.id === 'flat' ? 'Camera' : sw.label;
      assert.deepEqual([p.label, p.control, p.tooltip, p.defaultSource], [label, 'switch', sw.tip, 'runDefaults'], `${platform} ${sw.id}`);
    }
    assert.deepEqual(d.find((x: any) => x.id === 'dev'), { id: 'dev', label: 'Dev server', control: 'switch', placement: 'platform-row', preset: false, summary: false, options: undefined, optionSource: undefined, default: false });
  }
  assert.equal(BUILTIN_RUN_DECLARATIONS.desktop.parameters[0].optionSource, 'displays', 'Desktop offers displays with monitors');
  assert.equal(BUILTIN_RUN_DECLARATIONS.browser.parameters[0].optionSource, 'monitors', 'Browser offers monitors only');
  const forced = BUILTIN_RUN_DECLARATIONS.desktop.parameters.find(p => p.id === 'fullscreen')!.forced;
  assert.deepEqual(forced, { when: { all: [{ equals: [{ fact: 'externalDisplay' }, true] }, { not: { equals: [{ fact: 'displayUnavailable' }, true] } }] }, value: true, reason: BASELINE_FIELDS.desktop.switches[0].forcedOnExternalDisplay.tip });
  assert.equal(BUILTIN_RUN_DECLARATIONS.browser.parameters.find(p => p.id === 'fullscreen')!.forced, undefined, 'Browser has no 3D display');
  assert.ok(Object.isFrozen(BUILTIN_RUN_DECLARATIONS.desktop.parameters[1].options));
});

test('the public Headset declaration gives the base Headset fields and is admitted only for its reviewed owner', () => {
  const base = BASELINE_FIELDS.headset, d = shape(HEADSET_DECLARATION);
  // Declared in summary order (Output, Input, Hand ray, Controller models), Output first as on Desktop, then the
  // controller's ray that the Pointer tab's Controller switch added after the baseline; laid out as dropdowns, then the switches line.
  assert.deepEqual(d.map((p: any) => p.id), ['mode', 'inputs', 'handRay', 'controllerModels', 'controllerRay', 'dev']);
  const laidOut = [...d.filter((p: any) => p.control !== 'switch'), ...d.filter((p: any) => p.control === 'switch')];
  assert.deepEqual(laidOut.map((p: any) => [p.id, p.label, p.control, p.default]), [...base.fields.map(f => [f.id, f.label, f.control, f.default]), ...base.switches.map(f => [f.id, f.label, 'switch', f.default]),
    ['controllerRay', 'Controller ray', 'switch', true], ['dev', 'Dev server', 'switch', false]]);
  assert.deepEqual(d[3].options, [['off', 'Off'], ['simple', 'Simple ray'], ['realistic', 'Realistic']], 'Off first');
  assert.deepEqual([d[0].label, d[0].default, d[0].options], ['Output', 'mr', [['mr', 'MR'], ['vr', 'VR']]], 'MR then VR, MR by default');
  assert.equal(HEADSET_DECLARATION.parameters.find(p => p.id === 'mode')!.tooltip, "VR uses the app's own background, or the Environment you choose when the app sets none. MR shows your room behind the app when the headset browser supports it.");
  assert.deepEqual(HEADSET_DECLARATION.tabs.map(t => t.feature), ['pointer', 'hands', 'controller-left', 'controller-right'], 'a headset has a Pointer tab for its rays; it tracks hands itself, so its Hands tab holds the preset layers');
  assert.deepEqual(HEADSET_DECLARATION.capabilities, {}, 'no Debug overlay on Headset');
  const workspaceCopy = admitRunDeclaration(HEADSET_RUN, { pluginKey: 'workspace:platform-headset', platform: 'headset', where: 'workspace:platform-headset' });
  assert.equal(workspaceCopy.declaration, null);
  assert.match(workspaceCopy.problem!, /^workspace:platform-headset: Run declaration is unavailable: .*reserved for reviewed compatibility owners/);
  assert.match(admitRunDeclaration({ ...HEADSET_RUN, presets: { ...HEADSET_RUN.presets, kind: 'other' } }, { pluginKey: 'bundled:platform-headset', platform: 'headset', where: 'x' }).problem!, /preset kind must be its platform/);
});

test('the registry holds built-ins first, owner identities, build targets and reserved markers', () => {
  const registry = headsetRegistry();
  assert.deepEqual(registry.entries.map(e => [e.runPlatform, e.ownerKey, e.builds]), [
    ['core:desktop', 'desktop', { target: 'host' }], ['core:browser', 'browser', null], ['bundled:platform-headset/headset', 'headset', { target: 'webxr', platform: 'headset' }]]);
  assert.deepEqual(runRegistryOf().entries.map(e => e.runPlatform), ['core:desktop', 'core:browser'], 'without Headset, only built-ins');
  assert.deepEqual(runRegistryOf().reservedMarkers, ['headset'], 'its records stay its own while it is unavailable');
  const impostor = runRegistryOf([{ packager: { name: 'desktop' }, run: BUILTIN_RUN_DECLARATIONS.browser }]);
  assert.equal(impostor.entries.length, 2, 'a packager named like a built-in never replaces it');
});

test('slot table and undeclared target capabilities are unchanged', () => {
  assert.deepEqual(PLATFORM_SLOT_MAPPING, { desktop: { run: 'host:', build: 'host:', publish: 'host:' }, alt: { run: 'webxr:', build: 'host:station', publish: 'webxr:' }, headset: { run: 'webxr:headset', build: 'webxr:headset', publish: 'webxr:headset' } });
  assert.equal(platformCapabilities({ platform: 'station' }, {}).debugOverlay, true);
  assert.equal(platformCapabilities({ target: 'webxr' }, {}).debugOverlay, undefined);
});
