import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { BUILTIN_RUN_DECLARATIONS } from '../ui/shared/models/platform-declarations.js';
import { validateRunDeclaration } from '../ui/shared/models/run-declaration.js';
import { runFields } from '../ui/shared/models/run-model.js';
import { runFieldValues } from '../ui/shared/models/run-settings-state.js';
import { appSourceSync } from './app-source.ts';
import { designSystemSource } from './design-system-source.ts';

const read = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');
const system = designSystemSource(), app = appSourceSync(), css = read('../ui/design-system/design-system.css');

function switchWithSides(input: string, options: { off?: string; on?: string; reversed?: boolean }): string {
  const line = system.split(/\r?\n/).find(text => text.startsWith('export function switchWithSides('))!;
  const context: Record<string, unknown> = {};
  runInNewContext(`${line.replace(/^export /, '')}; this.fn = switchWithSides;`, context);
  return (context.fn as (input: string, options: object) => string)(input, options);
}

test('the shared switch names both positions on its sides, mirrored when its on value reads first', () => {
  assert.equal(switchWithSides('<input>', { off: 'Off', on: 'On' }),
    '<span class="xrb-switch xrb-switch-sides"><span class="xrb-switch-side" data-side="off" aria-hidden="true">Off</span><input><span class="xrb-switch-side" data-side="on" aria-hidden="true">On</span></span>');
  assert.equal(switchWithSides('<input>', { off: '3D', on: '2D', reversed: true }),
    '<span class="xrb-switch xrb-switch-sides xrb-switch-reversed"><span class="xrb-switch-side" data-side="on" aria-hidden="true">2D</span><input><span class="xrb-switch-side" data-side="off" aria-hidden="true">3D</span></span>');
  assert.match(switchWithSides('<input>', { off: '<b>', on: 'x' }), /&lt;b&gt;/);
  assert.equal(switchWithSides('<input>', { on: 'Orthographic' }),
    '<span class="xrb-switch xrb-switch-sides"><input><span class="xrb-switch-side" data-side="on" aria-hidden="true">Orthographic</span></span>', 'a single trailing label needs no empty leading side');
  // Side labels keep one fixed muted style: no rule styles them by the switch state; a reversed switch is mirrored.
  assert.doesNotMatch(css, /[^\n]*:(checked|disabled)[^{\n]*\.xrb-switch-side/);
  assert.equal(css.match(/\.xrb-switch-side[\s{,\[]/g)?.length, 1, 'one side-label rule');
  assert.match(css, /\.xrb-switch\.xrb-switch-reversed input\[type="checkbox"\] \{ transform: scaleX\(-1\); \}/);
  // Mirroring keeps the standard look: the thumb on the right shows the accent track, on the left the grey one.
  assert.match(css, /\.xrb-switch\.xrb-switch-reversed input\[type="checkbox"\]:not\(:checked\) \{ background: var\(--xrb-interactive\); border-color: var\(--xrb-interactive\); \}/);
  assert.match(css, /\.xrb-switch\.xrb-switch-reversed input\[type="checkbox"\]:checked \{ background: var\(--xrb-surface-subtle\); border-color: var\(--xrb-border-default\); \}/);
  assert.match(css, /\.xrb-switch\.xrb-switch-reversed:hover input\[type="checkbox"\]:not\(:disabled\)/);
  // The sided switch adds no track, thumb or size rules of its own beyond the mirror: sizes stay the standard switch's.
  assert.doesNotMatch(css, /\.xrb-switch-sides[^{]*input[^{]*\{[^}]*(width|height|::before)/);
  // Side labels are subordinate to the field title: smaller, regular weight, muted; the active side only changes colour.
  assert.match(css, /\.xrb-switch-side \{ font-size: var\(--xrb-font-size-xs\); font-weight: var\(--xrb-font-weight-regular\); line-height: var\(--xrb-line-height-none\); color: var\(--xrb-text-secondary\);/);
  assert.doesNotMatch(css, /\.xrb-switch-side[^{]*\{[^}]*font-weight: [5-9]00/);
  assert.match(read('../ui/design-system/DESIGN-SYSTEM.md'), /switchWithSides\(inputHtml, \{ off, on, reversed \}\)/);
  assert.match(read('../ui/design-system/DESIGN-SYSTEM.md'), /regular\s+weight and muted, in one fixed style/);
  assert.match(read('../ui/gallery/components.html'), /id="example-switch-sides-reversed"/);
});

test('Desktop and Browser label Camera and store a positive Perspective', () => {
  for (const platform of ['desktop', 'browser'] as const) {
    const declaration = BUILTIN_RUN_DECLARATIONS[platform];
    const flat = declaration.parameters.find((p: { id: string }) => p.id === 'flat');
    assert.deepEqual({ label: flat.label, inverted: flat.inverted, sides: flat.sides, onLabel: flat.onLabel, path: flat.record.path, preference: flat.binding.preference },
      { label: 'Camera', inverted: true, sides: undefined, onLabel: '2D', path: 'flat', preference: 'flat' }, platform);
    const field = runFields(declaration, { values: { display: 'desktop:0', inputs: [], fullscreen: false, flat: true, dev: false } }).find(f => f.id === 'flat')!;
    assert.deepEqual([field.label, field.inverted, field.sides, field.value], ['Camera', true, undefined, true], platform);
    // The switch shows `flat` inverted; the saved Run value is Perspective itself, positive, and no chip names it.
    for (const flatValue of [true, false]) assert.deepEqual(runFieldValues({ platform, values: {} }, 'flat', flatValue), { general: { perspective: !flatValue } }, `${platform} ${flatValue}`);
  }
  // An inverted switch is checked while its value is off and writes the opposite of its checked state.
  assert.match(app, /const on = f\.inverted \? !f\.value : !!f\.value;/);
  assert.match(app, /checked: input\.hasAttribute\('data-run-inverted'\) \? !input\.checked : input\.checked/);
  assert.match(app, /f\.sides \? \{ off: f\.offLabel, on: f\.onLabel, reversed: f\.sides === 'on-left' \} : null/);
  assert.doesNotMatch(app + system, /switchWithState/, 'the state label variant is gone');
});

test('side labels are a switch option that needs both labels', () => {
  const declare = (flat: Record<string, unknown>) => validateRunDeclaration({ version: 1, platform: 'visor', presets: { kind: 'visor' },
    parameters: [{ id: 'flat', control: 'switch', default: false, ...flat }], tabs: [] });
  assert.equal(declare({ label: 'Camera', onLabel: '2D', offLabel: '3D', sides: 'on-left' }).ok, true);
  assert.equal(declare({ label: 'Camera', onLabel: '2D', sides: 'on-left' }).ok, false);
  assert.equal(declare({ label: 'Camera', onLabel: '2D', offLabel: '3D', sides: 'middle' }).ok, false);
  assert.equal(declare({ label: 'Camera' }).ok, true);
  assert.equal(declare({ label: 'Perspective', inverted: true }).ok, true);
  assert.equal(declare({ label: 'Camera', onLabel: '2D', offLabel: '3D', sides: 'state-reversed' }).ok, false, 'no state label variant');
  assert.equal(declare({ label: 'Camera', inverted: false }).ok, false);
  assert.equal(validateRunDeclaration({ version: 1, platform: 'visor', presets: { kind: 'visor' },
    parameters: [{ id: 'mode', label: 'Mode', control: 'dropdown', options: [{ value: 'a', label: 'A' }], default: 'a', onLabel: 'On' }], tabs: [] }).ok, false);
});
