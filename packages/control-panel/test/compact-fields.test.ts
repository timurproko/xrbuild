// Asked for: a standard way for switches and number steppers to share one settings column, two or three to it.
// These check which fields packFields puts in one column; compact-fields-browser.test.ts checks the columns on the page.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadReact } from './helpers/react-markup.ts';

type Field = { kind: 'select' | 'slider' | 'switch' | 'number'; name: string; label: string };
type Markup = { cells(fields: Field[]): string[] };
const entry = `
  import { renderToStaticMarkup } from 'react-dom/server';
  import { Field, NumberInput, NumberSlider, SelectField, Switch, packFields } from './design-system/components/index.ts';
  const node = f => f.kind === 'select' ? <SelectField label={f.label} name={f.name} value="a" options={['a', 'b']} raw />
    : f.kind === 'slider' ? <Field as="div" label={f.label}><NumberSlider label={f.label} name={f.name} min={0} max={100} step={1} defaultValue={60} unit="%" /></Field>
    : f.kind === 'switch' ? <Field label={f.label}><Switch name={f.name} aria-label={f.label} defaultChecked /></Field>
    : <Field label={f.label}><NumberInput label={f.label} name={f.name} min={20} max={60} step={5} defaultValue={30} /></Field>;
  export const cells = fields => packFields(fields.map(f => ({ key: f.name, compact: f.kind === 'switch' || f.kind === 'number', node: node(f) })))
    .map(cell => renderToStaticMarkup(cell));
`;
let loaded: Promise<Markup> | undefined;
/** The grid's cells, each as the names of the fields it holds and whether it is a shared compact column. */
const columns = async (t: any, fields: Field[]) => (await (loaded ??= loadReact<Markup>(t, entry))).cells(fields)
  .map(cell => ({ shared: cell.startsWith('<div class="xrb-compact-fields">'), names: [...cell.matchAll(/ name="([^"]+)"/g)].map(match => match[1]) }));
const sw = (name: string, label: string): Field => ({ kind: 'switch', name, label });

test('consecutive switches share one column beside the fields before them', async t => {
  // The Sound section of the app in the request: Master volume, Sound effects, Ambient sound.
  assert.deepEqual(await columns(t, [
    { kind: 'slider', name: 'appSettings.masterVolume', label: 'Master volume' }, sw('appSettings.soundEffects', 'Sound effects'), sw('appSettings.ambientSound', 'Ambient sound'),
  ]), [{ shared: false, names: ['appSettings.masterVolume'] }, { shared: true, names: ['appSettings.soundEffects', 'appSettings.ambientSound'] }]);
});

test('three number steppers share one column', async t => {
  const steppers: Field[] = [['frameGovernorMinFps', 'Render'], ['frameGovernorTargetHz', 'Tracking'], ['frameGovernorStepFps', 'Rate step']].map(([name, label]) => ({ kind: 'number', name: name!, label: label! }));
  assert.deepEqual(await columns(t, steppers), [{ shared: true, names: ['frameGovernorMinFps', 'frameGovernorTargetHz', 'frameGovernorStepFps'] }]);
});

test('more than three compact fields fill columns of two or three, never one alone', async t => {
  const switches = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map(name => sw(name, name.toUpperCase()));
  const shape = async (count: number) => (await columns(t, switches.slice(0, count))).map(cell => cell.names.join(''));
  assert.deepEqual(await shape(4), ['ab', 'cd']);
  assert.deepEqual(await shape(5), ['abc', 'de']);
  assert.deepEqual(await shape(7), ['abc', 'de', 'fg']);
});

test('a lone switch keeps its column and a dropdown between switches splits their runs', async t => {
  assert.deepEqual(await columns(t, [sw('fullscreen', 'Fullscreen'), { kind: 'select', name: 'display', label: 'Display' }, sw('flat', 'Camera')]), [
    { shared: false, names: ['fullscreen'] }, { shared: false, names: ['display'] }, { shared: false, names: ['flat'] },
  ]);
});
