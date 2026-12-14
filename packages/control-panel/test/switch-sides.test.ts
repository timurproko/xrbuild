import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { BUILTIN_RUN_DECLARATIONS } from '../ui/platform-declarations.js';
import { validateRunDeclaration } from '../ui/run-declaration.js';
import { runChipObservations, runFields } from '../ui/run-model.js';
import { runParameterTags } from '../ui/run-parameter-summary.js';

const read = (file: string) => readFileSync(new URL(file, import.meta.url), 'utf8');
const system = read('../ui/design-system.js'), app = read('../ui/app.js'), css = read('../ui/design-system.css');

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
  // Side labels keep one fixed muted style: no rule styles them by the switch state; a reversed switch is mirrored.
  assert.doesNotMatch(css, /[^\n]*:(checked|disabled)[^{\n]*\.xrb-switch-side/);
  assert.equal(css.match(/\.xrb-switch-side[\s{,\[]/g)?.length, 1, 'one side-label rule');
  assert.match(css, /\.xrb-switch\.xrb-switch-reversed input\[type="checkbox"\] \{ transform: scaleX\(-1\); \}/);
  // Mirroring keeps the standard look: the thumb on the right shows the accent track, on the left the grey one.
  assert.match(css, /\.xrb-switch\.xrb-switch-reversed input\[type="checkbox"\]:not\(:checked\) \{ background: var\(--accent\); border-color: var\(--accent\); \}/);
  assert.match(css, /\.xrb-switch\.xrb-switch-reversed input\[type="checkbox"\]:checked \{ background: var\(--surface-2\); border-color: var\(--line\); \}/);
  assert.match(css, /\.xrb-switch\.xrb-switch-reversed:hover input\[type="checkbox"\]:not\(:disabled\)/);
  // The sided switch adds no track, thumb or size rules of its own beyond the mirror: sizes stay the standard switch's.
  assert.doesNotMatch(css, /\.xrb-switch-sides[^{]*input[^{]*\{[^}]*(width|height|::before)/);
  // Side labels are subordinate to the field title: smaller, regular weight, muted; the active side only changes colour.
  assert.match(css, /\.xrb-switch-side \{ font-size: \.72rem; font-weight: 400; line-height: 1; color: var\(--muted\);/);
  assert.doesNotMatch(css, /\.xrb-switch-side[^{]*\{[^}]*font-weight: [5-9]00/);
  assert.match(read('../ui/DESIGN-SYSTEM.md'), /switchWithSides\(inputHtml, \{ off, on, reversed \}\)/);
  assert.match(read('../ui/DESIGN-SYSTEM.md'), /regular\s+weight and muted, in one fixed style/);
  assert.match(read('../ui/design-system/components.html'), /id="example-switch-sides-reversed"/);
});

test('Desktop and Browser show Camera with one state label on the right (3d on, 2d off), storing flat and chipping 2D or 3D as before', () => {
  for (const platform of ['desktop', 'browser'] as const) {
    const declaration = BUILTIN_RUN_DECLARATIONS[platform];
    const flat = declaration.parameters.find((p: { id: string }) => p.id === 'flat');
    assert.deepEqual({ label: flat.label, onLabel: flat.onLabel, offLabel: flat.offLabel, sides: flat.sides, path: flat.record.path, preference: flat.binding.preference },
      { label: 'Camera', onLabel: '2D', offLabel: '3D', sides: 'state-reversed', path: 'flat', preference: 'flat' }, platform);
    const field = runFields(declaration, { values: { display: 'desktop:0', inputs: [], fullscreen: false, flat: true, dev: false } }).find(f => f.id === 'flat')!;
    assert.deepEqual([field.label, field.sides, field.onLabel, field.offLabel, field.value], ['Camera', 'state-reversed', '2D', '3D', true], platform);
    for (const [flatValue, chip] of [[true, '2D'], [false, '3D']] as const) {
      const tags = runParameterTags(runChipObservations(declaration, { display: 'desktop:0', inputs: [], fullscreen: false, flat: flatValue, dev: false }));
      assert.ok(tags.includes(chip) && !tags.includes('Camera'), `${platform} ${flatValue}: ${tags}`);
    }
  }
  // The Run switch renderer uses the design-system component for a declared pair.
  assert.match(app, /state \? switchWithState\(input, \{ off: f\.offLabel, on: f\.onLabel, reversed: f\.sides === 'state-reversed' \}\)/);
  assert.match(app, /f\.sides \? switchWithSides\(input, \{ off: f\.offLabel, on: f\.onLabel, reversed: f\.sides === 'on-left' \}\)/);
});

function switchWithState(input: string, options: { off?: string; on?: string; reversed?: boolean }): string {
  const line = system.split(/\r?\n/).find(text => text.startsWith('export function switchWithState('))!;
  const context: Record<string, unknown> = {};
  runInNewContext(`${line.replace(/^export /, '')}; this.fn = switchWithState;`, context);
  return (context.fn as (input: string, options: object) => string)(input, options);
}

test('the state switch names the current position in one label on its right, swapped live by CSS, lower case and fixed in style', () => {
  assert.equal(switchWithState('<input>', { off: '3D', on: '2D', reversed: true }),
    '<span class="xrb-switch xrb-switch-state xrb-switch-reversed"><input><span class="xrb-switch-side xrb-switch-state-label" aria-hidden="true"><span data-state="on">2D</span><span data-state="off">3D</span></span></span>');
  assert.match(switchWithState('<input>', { off: '<b>', on: 'x' }), /&lt;b&gt;/);
  // Only the text follows the state: the checked switch hides the off text, the unchecked one the on text.
  assert.match(css, /\.xrb-switch-state:has\(input:checked\) \.xrb-switch-state-label > \[data-state="off"\], \.xrb-switch-state:has\(input:not\(:checked\)\) \.xrb-switch-state-label > \[data-state="on"\] \{ display: none; \}/);
  assert.match(css, /\.xrb-switch-state-label \{ text-transform: lowercase;/);
  assert.doesNotMatch(css, /\.xrb-switch-state-label[^{]*\{[^}]*color/, 'no colour of its own: the side labels\' muted style');
  assert.match(read('../ui/DESIGN-SYSTEM.md'), /switchWithState\(inputHtml, \{ off, on, reversed \}\)/);
  assert.match(read('../ui/design-system/components.html'), /id="example-switch-state-3d"/);
  const declare = (sides: string) => validateRunDeclaration({ version: 1, platform: 'visor', presets: { kind: 'visor' },
    parameters: [{ id: 'flat', control: 'switch', default: false, label: 'Camera', onLabel: '2D', offLabel: '3D', sides }], tabs: [] }).ok;
  assert.equal(declare('state'), true); assert.equal(declare('state-reversed'), true);
});

test('side labels are a switch option that needs both labels', () => {
  const declare = (flat: Record<string, unknown>) => validateRunDeclaration({ version: 1, platform: 'visor', presets: { kind: 'visor' },
    parameters: [{ id: 'flat', control: 'switch', default: false, ...flat }], tabs: [] });
  assert.equal(declare({ label: 'Camera', onLabel: '2D', offLabel: '3D', sides: 'on-left' }).ok, true);
  assert.equal(declare({ label: 'Camera', onLabel: '2D', sides: 'on-left' }).ok, false);
  assert.equal(declare({ label: 'Camera', onLabel: '2D', offLabel: '3D', sides: 'middle' }).ok, false);
  assert.equal(declare({ label: 'Camera' }).ok, true);
  assert.equal(validateRunDeclaration({ version: 1, platform: 'visor', presets: { kind: 'visor' },
    parameters: [{ id: 'mode', label: 'Mode', control: 'dropdown', options: [{ value: 'a', label: 'A' }], default: 'a', onLabel: 'On' }], tabs: [] }).ok, false);
});
