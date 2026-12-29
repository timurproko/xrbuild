// The public version-one Run declaration check: passive data, bounded, owner-safe. Pure: no device, setup or config IO.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RUN_DECLARATION_LIMITS, RUN_DECLARATION_VERSION, validateRunDeclaration } from '../index.ts';

const base = (parameters: unknown[], extra: object = {}) => ({ version: 1, platform: 'visor', presets: { kind: 'visor' }, parameters, ...extra });
const sw = (id: string, extra: object = {}) => ({ id, label: id, control: 'switch', ...extra });
const dd = (id: string, values: string[], extra: object = {}) => ({ id, label: id, control: 'dropdown', options: values.map(value => ({ value, label: value.toUpperCase() })), ...extra });
const problems = (value: unknown, options?: Parameters<typeof validateRunDeclaration>[1]) => {
  const result = validateRunDeclaration(value, options);
  assert.equal(result.ok, false, 'expected a refusal');
  return (result as { problems: string[] }).problems.join('\n');
};

test('a valid declaration is normalized, frozen and keeps declared order', () => {
  const input = base([
    { id: 'inputs', label: 'Input', control: 'multi-select', options: [{ value: 'hand', label: 'Hands' }, { value: 'controller', label: 'Controllers' }], default: ['hand', 'controller'], emptyLabel: 'No input' },
    dd('models', ['off', 'realistic', 'simple'], { default: 'realistic', visibleWhen: { includes: [{ param: 'inputs' }, 'controller'] } }),
    sw('ray', { visibleWhen: { includes: [{ param: 'inputs' }, 'hand'] } }),
    sw('dev', { preset: false, summary: false, placement: 'platform-row' }),
  ], { capabilities: { debugOverlay: false }, tabs: [{ feature: 'controller-left', visibleWhen: { includes: [{ param: 'inputs' }, 'controller'] } }, { feature: 'debug', visibleWhen: { equals: [{ capability: 'debugOverlay' }, true] } }] });
  const frozenInput = structuredClone(input);
  const result = validateRunDeclaration(input);
  assert.equal(result.ok, true, JSON.stringify(result));
  if (!result.ok) return;
  const d = result.declaration;
  assert.deepEqual(input, frozenInput, 'the input is not modified');
  assert.ok(Object.isFrozen(d) && Object.isFrozen(d.parameters[0]) && Object.isFrozen(d.parameters[0].options));
  assert.deepEqual(d.parameters.map(p => p.id), ['inputs', 'models', 'ray', 'dev']);
  assert.deepEqual(d.parameters.map(p => [p.default, p.preset, p.summary, p.placement]), [
    [['hand', 'controller'], true, true, 'fields'], ['realistic', true, true, 'fields'], [false, true, true, 'fields'], [false, false, false, 'platform-row']]);
  assert.deepEqual(d.tabs.map(t => t.feature), ['controller-left', 'debug']);
  assert.equal(RUN_DECLARATION_VERSION, 1);
});

// Intent: Sync render with tracking sits in the Render section, so a declaration can place a switch there.
test('a switch placed in Render keeps that placement', () => {
  const result = validateRunDeclaration(base([sw('adaptive', { placement: 'render' })]));
  assert.ok(result.ok, JSON.stringify(result));
  if (result.ok) assert.equal(result.declaration.parameters[0].placement, 'render');
});

// The 2D switch's chip reads 3D while off; a summary never shows an empty choice, so emptyLabel is accepted but unused.
test('a switch keeps its declared off label, and an earlier declaration with emptyLabel stays valid without it', () => {
  const result = validateRunDeclaration(base([sw('flat', { label: '2D', offLabel: '3D' }),
    { id: 'inputs', label: 'Input', control: 'multi-select', options: [{ value: 'hand', label: 'Hands' }], emptyLabel: 'No input' }]));
  assert.ok(result.ok, JSON.stringify(result));
  if (!result.ok) return;
  assert.equal((result.declaration.parameters[0] as { offLabel?: string }).offLabel, '3D');
  assert.equal('emptyLabel' in result.declaration.parameters[1], false);
});

test('defaults follow the control when undeclared: off, first option, nothing selected', () => {
  const result = validateRunDeclaration(base([sw('a'), dd('b', ['x', 'y']), { id: 'c', label: 'C', control: 'multi-select', options: [{ value: 'x', label: 'X' }] }]));
  assert.ok(result.ok);
  if (result.ok) assert.deepEqual(result.declaration.parameters.map(p => p.default), [false, 'x', []]);
});

const refusals: Array<[string, unknown, RegExp]> = [
  ['unsupported version', { ...base([]), version: 2 }, /version 2 is not supported/],
  ['missing version', { platform: 'visor', presets: { kind: 'visor' }, parameters: [] }, /version null is not supported/],
  ['not an object', [], /must be an object|version/],
  ['duplicate ids', base([sw('a'), sw('a')]), /duplicate parameter a/],
  ['bad id', base([sw('Bad id')]), /identifier id/],
  ['unknown control', base([{ id: 'a', label: 'A', control: 'slider' }]), /control must be/],
  ['missing label', base([{ id: 'a', control: 'switch' }]), /needs a label/],
  ['switch with options', base([sw('a', { options: [{ value: 'x', label: 'X' }] })]), /a switch has no options/],
  ['switch default not boolean', base([sw('a', { default: 'on' })]), /default must be true or false/],
  ['off label on a dropdown', base([dd('a', ['x'], { offLabel: 'None' })]), /offLabel is only a switch's label/],
  ['blank off label', base([sw('a', { offLabel: '' })]), /offLabel is only a switch's label/],
  ['dropdown default not an option', base([dd('a', ['x'], { default: 'z' })]), /default must be one of its options/],
  ['dropdown without options', base([{ id: 'a', label: 'A', control: 'dropdown' }]), /needs options or an optionSource/],
  ['repeated option', base([dd('a', ['x', 'x'])]), /repeats option x/],
  ['multi default repeats', base([{ id: 'a', label: 'A', control: 'multi-select', options: [{ value: 'x', label: 'X' }], default: ['x', 'x'] }]), /distinct options/],
  ['unknown option source', base([{ id: 'a', label: 'A', control: 'dropdown', optionSource: 'files' }]), /optionSource must be/],
  ['unknown reference', base([sw('a', { visibleWhen: { equals: [{ param: 'b' }, true] } })]), /unknown parameter b/],
  ['unknown fact', base([sw('a', { visibleWhen: { equals: [{ fact: 'gpu' }, true] } })]), /unknown fact gpu/],
  ['unknown operator', base([sw('a', { visibleWhen: { matches: [{ fact: 'surface' }, 'run'] } })]), /unknown operator matches/],
  ['self cycle', base([sw('a', { visibleWhen: { equals: [{ param: 'a' }, true] } })]), /cycle: a -> a/],
  ['indirect cycle', base([sw('a', { visibleWhen: { equals: [{ param: 'b' }, true] } }), sw('b', { disabledWhen: [{ when: { equals: [{ param: 'a' }, true] }, reason: 'no' }] })]), /cycle/],
  ['deep condition', base([sw('a', { visibleWhen: Array.from({ length: 9 }).reduce<object>(c => ({ not: c }), { equals: [{ fact: 'running' }, true] }) })]), /nests more than 8 levels/],
  ['manifest path escape', base([sw('a', { binding: { path: 'headset.handRay' } })]), /outside this owner's admitted bindings/],
  ['prototype path', base([sw('a', { binding: { path: 'headset.constructor' } })], {}), /outside this owner's admitted bindings/],
  ['preference not admitted', base([sw('a', { binding: { preference: 'fullscreen' } })]), /outside this owner's admitted bindings/],
  ['legacy record not admitted', { ...base([]), presets: { kind: 'visor', legacy: { fallback: true } } }, /reserved for reviewed compatibility owners/],
  ['record without legacy', base([sw('a', { record: { path: 'flag' } })]), /needs a legacy preset record/],
  ['unknown field', base([sw('a', { run: 'code' })]), /unknown field parameter a.run/],
  ['unknown placement', base([sw('a', { placement: 'header' })]), /placement must be fields, platform-row, render or pointer/],
  // Render takes switches only (Sync render with tracking): its dropdowns are the panel's own rendering choices.
  ['dropdown placed in Render', base([dd('a', ['x'], { placement: 'render' })]), /placement render is only a switch's/],
  ['unknown tab', base([], { tabs: [{ feature: 'cameras' }] }), /must name a feature/],
  ['duplicate tab', base([], { tabs: [{ feature: 'mouse' }, { feature: 'mouse' }] }), /duplicate tab mouse/],
  ['unknown capability', base([], { capabilities: { gpu: true } }), /unknown capability gpu/],
  ['function value', base([sw('a', { visibleWhen: () => true })]), /contains a function/],
  ['class instance', base([sw('a', { default: new Date(0) })]), /non-plain object/],
  ['non-finite number', base([sw('a', { visibleWhen: { equals: [{ fact: 'running' }, Infinity] } })]), /contains a number|invalid value/],
  ['too many parameters', base(Array.from({ length: RUN_DECLARATION_LIMITS.parameters + 1 }, (_, i) => sw(`p${i}`))), /at most 64 parameters/],
  ['too many options', base([dd('a', Array.from({ length: RUN_DECLARATION_LIMITS.options + 1 }, (_, i) => `v${i}`))]), /at most 200 choices/],
  ['too many tabs', base([], { tabs: Array.from({ length: RUN_DECLARATION_LIMITS.tabs + 1 }, () => ({ feature: 'mouse' })) }), /at most 16 feature tabs/],
  ['oversized', base([sw('a', { tooltip: 'x'.repeat(500) })], { padding: 'x'.repeat(RUN_DECLARATION_LIMITS.bytes) }), /larger than 65536 bytes/],
];
for (const [name, value, expected] of refusals) test(`refused: ${name}`, () => assert.match(problems(value), expected));

test('a cyclic object is refused without recursion', () => {
  const value: Record<string, unknown> = base([]);
  value.self = value;
  assert.match(problems(value), /cycle/);
});

test('reviewed compatibility owners may bind only what they were admitted', () => {
  const admitted = { paths: ['headset'], legacyRecords: true };
  const headset = { version: 1, platform: 'headset', presets: { kind: 'headset', legacy: { marker: 'headset', constants: { display: 'desktop', monitor: 0 } } }, parameters: [
    { id: 'inputs', label: 'Input', control: 'multi-select', options: [{ value: 'hand', label: 'Hands' }, { value: 'controller', label: 'Controllers' }], default: ['hand', 'controller'],
      binding: { membership: { hand: 'headset.hands', controller: 'headset.controllers' }, elideDefault: true }, record: { membership: { hand: 'headset.hands', controller: 'headset.controllers' }, list: 'inputs' } },
    sw('handRay', { label: 'Hand ray', binding: { path: 'headset.handRay', elideDefault: true }, record: { path: 'headset.handRay' } }),
  ] };
  assert.equal(validateRunDeclaration(headset, { admitted }).ok, true);
  assert.match(problems(headset), /reserved for reviewed compatibility owners/, 'the same data from an unreviewed owner is refused');
  assert.match(problems({ ...headset, parameters: [sw('x', { binding: { path: 'display' } })] }, { admitted }), /outside this owner's admitted bindings/);
  assert.match(problems({ ...headset, parameters: [sw('x', { binding: { path: 'headsetX.y' } })] }, { admitted }), /outside this owner's admitted bindings/, 'a prefix is a whole segment');
});
