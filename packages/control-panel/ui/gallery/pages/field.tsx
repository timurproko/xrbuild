import { Field, Input, NumberInput, Switch, CompactFields } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

export default definePage({
  description: 'A control with its label, an optional hint and an error line. A hint is a sentence, or a value such as a folder path shown exactly as written.',
  usedIn: 'Settings card, Plugins, Hands, App Domain (path hint)',
  variants: [
    { label: 'Label', node: <Field label="Name"><Input name="field-label" defaultValue="Studio" /></Field> },
    { label: 'Hint', node: <Field label="Name" hint="Shown in the list."><Input name="field-hint" defaultValue="Studio" /></Field> },
    { label: 'Path hint', node: <Field label="Domain" hint={'%LOCALAPPDATA%\\..\\LocalLow\\Example Company\\Showroom'} hintAsWritten><Input name="field-path-hint" defaultValue="Example Company" /></Field> },
    { label: 'Error', node: <Field label="Name" error="Enter a name."><Input name="field-error" invalid defaultValue="" /></Field> },
    { label: 'Compact grid', wide: true, node: (
      <CompactFields>
        {['Render', 'Tracking', 'Rate step'].map(label => (
          <Field key={label} label={`${label}, fps`}><NumberInput label={label} name={`field-grid-${label.toLowerCase().replace(' ', '-')}`} min={5} max={90} step={5} defaultValue={30} /></Field>
        ))}
      </CompactFields>
    ) },
  ],
  usage: {
    import: "import { CompactFields, Field, Help, Input, Text } from '/design-system/components/index.ts';",
    code: '<Field label="Name" hint="Shown in the list."><Input name="name" /></Field>\n// Text and Help set the words around a field: <Text variant="help">…</Text>, <Help>…</Help>',
    live: <Field label="Name" hint="Shown in the list."><Input name="usage-name" defaultValue="Studio" /></Field>,
  },
});
