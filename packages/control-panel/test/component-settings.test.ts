import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { componentMetadataErrors, resolveComponentGroups, componentSceneProps, type ComponentMetadata, type ComponentLibrary } from '@app/runtime/core';
import { componentParameterShown, componentValueValid } from '@app/runtime/core';
import { uiKitThemeChoices } from '@xr-build/ui-kit/theme-choices';
// Provider suites bind these declaration contracts to their actual app theme defaults.
const kitTheme = { defaultTheme: 'accent', accentColor: '#4a7dff' };
const launcherTheme = { defaultTheme: 'accent' };
import { validateManifest } from '../src/projects.ts';
const root = path.resolve(import.meta.dirname, '../../..');
const library: ComponentLibrary = { parameters: { theme: { type: 'choice', label: 'Theme', options: uiKitThemeChoices, default: 'default' } } };
const consumer: ComponentMetadata = { componentLibraries: { 'bundled:ui-kit': { props: { theme: 'theme' }, defaults: { theme: 'default' } } } };
const libraries = new Map([['bundled:ui-kit', { name: 'UI Kit', componentLibrary: library }]]);

test('typed declarations match UI Kit registration and consumer defaults without loading app code', async () => {
  const kit = JSON.parse(await fs.readFile(path.join(root, 'embedded/projects/core/ui-kit/app.json'), 'utf8'));
  const launcher = JSON.parse(await fs.readFile(path.join(root, 'embedded/projects/core/launcher/app.json'), 'utf8'));
  // UI Kit declares the theme choice and Accent's colour, shown only for Accent.
  // The Accent style is offered first, as Default, and is both apps' default; ids stay stable for saved choices.
  assert.deepEqual(kit.componentLibrary, { parameters: { theme: { ...library.parameters.theme, default: 'accent' }, accentColor: { type: 'color', label: 'Color', default: kitTheme.accentColor, when: { theme: 'accent' } } } });
  assert.equal(kit.componentLibrary.parameters.theme.default, kitTheme.defaultTheme);
  assert.equal(launcher.componentLibraries['bundled:ui-kit'].defaults.theme, launcherTheme.defaultTheme);
  // UI Kit consumes its own library, so its Settings tab chooses the theme it shows when run.
  assert.deepEqual(kit.componentLibraries, { 'bundled:ui-kit': { props: { theme: 'theme', accentColor: 'accentColor' }, defaults: { theme: kitTheme.defaultTheme, accentColor: kitTheme.accentColor } } });
  assert.deepEqual(launcher.componentLibraries, { 'bundled:ui-kit': { props: { theme: 'theme' }, defaults: { theme: 'accent' } } });
  assert.deepEqual(uiKitThemeChoices.map(c => [c.value, c.label]), [['accent', 'Default'], ['default', 'Classic'], ['glass', 'Glass'], ['hardware', 'Hardware']]);
  assert.deepEqual(validateManifest(kit, root), []);
  assert.deepEqual(validateManifest(launcher, root), []);
  const registry = await fs.readFile(path.join(root, 'packages/runtime/src/ui/visual-theme.ts'), 'utf8');
  assert.match(registry, /Record<UiKitThemeId, UiKitTheme>/);
});

test('explicit references resolve defaults, saved values and scene props independently', () => {
  assert.equal(resolveComponentGroups(consumer, libraries)[0].values.theme, 'default');
  assert.equal(resolveComponentGroups({ componentLibraries: { 'bundled:ui-kit': { props: { theme: 'theme' }, defaults: { theme: 'accent' } } } }, libraries)[0].values.theme, 'accent');
  assert.deepEqual(resolveComponentGroups(consumer, new Map([['bundled:ui-kit', { name: 'Empty', componentLibrary: { parameters: {} } }]])), []);
  const selected = { ...consumer, componentSettings: { 'bundled:ui-kit': { theme: 'accent' } } };
  const groups = resolveComponentGroups(selected, libraries);
  assert.equal(groups[0].values.theme, 'accent');
  assert.deepEqual(componentSceneProps(consumer, Object.fromEntries(groups.map(g => [g.id, g.values]))), { theme: 'accent' });
  assert.equal(resolveComponentGroups(consumer, libraries)[0].values.theme, 'default');
  assert.deepEqual(resolveComponentGroups({}, libraries), []);
  assert.deepEqual(resolveComponentGroups(consumer, new Map([['workspace:ui-kit', libraries.get('bundled:ui-kit')!]])), []);
  assert.deepEqual(resolveComponentGroups(consumer, new Map()), []);
});

test('a second library and parameter require only declarations', () => {
  const declarations = new Map(libraries);
  declarations.set('workspace:shapes', { name: 'Shapes', componentLibrary: { parameters: { style: { type: 'choice', label: 'Style', default: 'plain', options: [{ value: 'plain', label: 'Plain' }] } } } });
  const both = { ...consumer, componentLibraries: { ...consumer.componentLibraries, 'workspace:shapes': { props: { style: 'shapeStyle' } } } };
  const groups = resolveComponentGroups(both, declarations);
  assert.deepEqual(groups.map(g => g.id), ['bundled:ui-kit', 'workspace:shapes']);
  assert.deepEqual(componentSceneProps(both, Object.fromEntries(groups.map(g => [g.id, g.values]))), { theme: 'default', shapeStyle: 'plain' });
});

test('malformed declarations and unsafe keys never become parameters', () => {
  for (const componentLibrary of [null, [], { parameters: null }, { parameters: { theme: { ...library.parameters.theme, default: 'missing' } } }, { parameters: { theme: { ...library.parameters.theme, options: [{ value: 'a', label: 'A' }, { value: 'a', label: 'A' }] } } }]) {
    assert.ok(componentMetadataErrors({ componentLibrary } as any).length);
  }
  assert.ok(componentMetadataErrors({ componentLibraries: { 'bundled:ui-kit': { props: { theme: 'constructor' } } } }).length);
  assert.ok(componentMetadataErrors({ componentSettings: { 'ui-kit': { theme: 'default' } } }).length);
});

test('the panel refuses an app.json whose library marks subtab on a setting that is not a heading', () => {
  const manifest = (parameter: object) => ({ name: 'Voice', kind: 'app', componentLibrary: { parameters: { audio: { type: 'heading', label: 'Audio', subtab: true }, quiet: parameter } } });
  assert.deepEqual(validateManifest(manifest({ type: 'toggle', label: 'Quiet', default: 'on' }), root), []);
  assert.deepEqual(validateManifest(manifest({ type: 'toggle', label: 'Quiet', default: 'on', subtab: true }), root).map(e => e.field), ['componentLibrary.parameters.quiet']);
});

test('colour parameters hold #rrggbb values and show only while their when siblings match', () => {
  const colored: ComponentLibrary = { parameters: { ...library.parameters, accentColor: { type: 'color', label: 'Accent color', default: '#4a7dff', when: { theme: 'accent' } } } };
  assert.deepEqual(componentMetadataErrors({ componentLibrary: colored }), []);
  for (const bad of [
    { type: 'color', label: 'C', default: 'blue' },
    { type: 'color', label: 'C', default: '#4A7DFF' },
    { type: 'color', label: 'C', default: '#4a7dff', when: { theme: 'missing' } },
    { type: 'color', label: 'C', default: '#4a7dff', when: { nope: 'accent' } },
    { type: 'color', label: 'C', default: '#4a7dff', when: { c: '#000000' } },
  ]) assert.notDeepEqual(componentMetadataErrors({ componentLibrary: { parameters: { ...library.parameters, c: bad as never } } }), [], JSON.stringify(bad));
  const p = colored.parameters.accentColor;
  assert.equal(componentValueValid(p, '#ff6a3d'), true);
  assert.equal(componentValueValid(p, '#FF6A3D'), false);
  assert.equal(componentValueValid(p, 'red'), false);
  assert.equal(componentParameterShown(p, { theme: 'accent' }), true);
  assert.equal(componentParameterShown(p, { theme: 'glass' }), false);
  const kit = { componentLibraries: { 'bundled:ui-kit': { props: { theme: 'theme', accentColor: 'accentColor' } } } };
  const groups = resolveComponentGroups({ ...kit, componentSettings: { 'bundled:ui-kit': { theme: 'accent', accentColor: '#ff6a3d' } } }, new Map([['bundled:ui-kit', { name: 'UI Kit', componentLibrary: colored }]]));
  assert.deepEqual(groups[0].values, { theme: 'accent', accentColor: '#ff6a3d' });
  // An invalid saved colour falls back to the declared default.
  const fallback = resolveComponentGroups({ ...kit, componentSettings: { 'bundled:ui-kit': { accentColor: 'nope' } } }, new Map([['bundled:ui-kit', { name: 'UI Kit', componentLibrary: colored }]]));
  assert.equal(fallback[0].values.accentColor, '#4a7dff');
  assert.deepEqual(componentSceneProps(kit, { 'bundled:ui-kit': { theme: 'accent', accentColor: '#ff6a3d' } }), { theme: 'accent', accentColor: '#ff6a3d' });
});

test('an app using a component library gets every library setting per app, and its scene receives them', () => {
  const library = { name: 'UI Kit', componentLibrary: { parameters: {
    theme: { type: 'choice', label: 'Theme', options: [{ value: 'accent', label: 'Default' }, { value: 'default', label: 'Classic' }], default: 'accent' },
    accentColor: { type: 'color', label: 'Color', default: '#4a7dff', when: { theme: 'accent' } },
  } } } as const;
  const libraries = new Map([['bundled:ui-kit', library as any]]);
  // The consumer maps only `theme`; Color is still offered and stored for this app.
  const app: ComponentMetadata = { componentLibraries: { 'bundled:ui-kit': { props: { theme: 'theme' }, defaults: { theme: 'accent' } } }, componentSettings: { 'bundled:ui-kit': { accentColor: '#ff8800' } } };
  const [group] = resolveComponentGroups(app, libraries);
  assert.deepEqual(Object.keys(group.parameters), ['theme', 'accentColor']);
  assert.deepEqual(group.values, { theme: 'accent', accentColor: '#ff8800' });
  assert.deepEqual(componentSceneProps(app, app.componentSettings!), { theme: 'accent', accentColor: '#ff8800' }, 'an unmapped setting keeps its own prop name');
  const other: ComponentMetadata = { componentLibraries: app.componentLibraries };
  assert.equal(resolveComponentGroups(other, libraries)[0].values.accentColor, '#4a7dff', 'another app keeps its own (default) colour');
});
