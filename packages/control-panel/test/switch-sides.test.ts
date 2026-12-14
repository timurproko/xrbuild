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
  // The active side is emphasized and a reversed switch is mirrored, in the shared stylesheet.
  assert.match(css, /\.xrb-switch:has\(input\[type="checkbox"\]:checked\) > \.xrb-switch-side\[data-side="on"\], \.xrb-switch:has\(input\[type="checkbox"\]:not\(:checked\)\) > \.xrb-switch-side\[data-side="off"\] \{ color: var\(--fg\); \}/);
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
  assert.match(read('../ui/DESIGN-SYSTEM.md'), /regular\s+weight and muted/);
  assert.match(read('../ui/design-system/components.html'), /id="example-switch-sides-reversed"/);
});

test('Desktop and Browser show the 2D/3D switch as Camera with 2D on the left, storing flat and chipping 2D or 3D as before', () => {
  for (const platform of ['desktop', 'browser'] as const) {
    const declaration = BUILTIN_RUN_DECLARATIONS[platform];
    const flat = declaration.parameters.find((p: { id: string }) => p.id === 'flat');
    assert.deepEqual({ label: flat.label, onLabel: flat.onLabel, offLabel: flat.offLabel, sides: flat.sides, path: flat.record.path, preference: flat.binding.preference },
      { label: 'Camera', onLabel: '2D', offLabel: '3D', sides: 'on-left', path: 'flat', preference: 'flat' }, platform);
    const field = runFields(declaration, { values: { display: 'desktop:0', inputs: [], fullscreen: false, flat: true, dev: false } }).find(f => f.id === 'flat')!;
    assert.deepEqual([field.label, field.sides, field.onLabel, field.offLabel, field.value], ['Camera', 'on-left', '2D', '3D', true], platform);
    for (const [flatValue, chip] of [[true, '2D'], [false, '3D']] as const) {
      const tags = runParameterTags(runChipObservations(declaration, { display: 'desktop:0', inputs: [], fullscreen: false, flat: flatValue, dev: false }));
      assert.ok(tags.includes(chip) && !tags.includes('Camera'), `${platform} ${flatValue}: ${tags}`);
    }
  }
  // The Run switch renderer uses the design-system component for a declared pair.
  assert.match(app, /f\.sides \? switchWithSides\(input, \{ off: f\.offLabel, on: f\.onLabel, reversed: f\.sides === 'on-left' \}\)/);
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
