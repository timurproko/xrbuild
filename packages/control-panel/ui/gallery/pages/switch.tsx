import { Field, Switch } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

export default definePage({
  description: 'An on and off switch that says which side it is on. Only its track takes a hover or a click; the words beside it and its field\'s name do not.',
  usedIn: 'Settings, Plugins, Debug, Mouse',
  variants: [
    { label: 'On', node: <Field as="div" label="Switch (On and Off)"><Switch name="sample-switch" aria-label="Switch" defaultChecked /></Field> },
    { label: 'Off', node: <Field as="div" label="Switch off"><Switch name="sample-switch-off" aria-label="Switch off" /></Field> },
    { label: 'Disabled', node: <Field as="div" label="Switch disabled"><Switch name="sample-switch-disabled" aria-label="Switch disabled" defaultChecked disabled /></Field> },
    { label: 'Sides', node: <Field as="div" label="Switch with sides"><Switch sides={{ off: '3D', on: '2D' }} name="sample-sides" aria-label="Switch with sides" /></Field> },
    { label: 'Reversed', node: <Field as="div" label="Switch with reversed sides"><Switch sides={{ off: 'Off', on: 'On', reversed: true }} name="sample-sides-reversed" aria-label="Switch with reversed sides" /></Field> },
    { label: 'Bare', node: <Field as="div" label="Bare switch"><Switch bare name="sample-bare" aria-label="Bare switch" defaultChecked /></Field> },
  ],
  usage: {
    import: "import { Switch } from '/design-system/components/index.ts';",
    code: '<Switch name="fullscreen" aria-label="Fullscreen" defaultChecked />',
    live: <Switch name="usage-fullscreen" aria-label="Fullscreen" defaultChecked />,
  },
});
