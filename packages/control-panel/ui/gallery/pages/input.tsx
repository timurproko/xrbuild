import { Field, Input } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

export default definePage({
  description: 'A single-line text box.',
  usedIn: 'Settings, Publish',
  variants: [
    { label: 'Default', node: <Field label="Text"><Input id="example-text" name="sample-input" defaultValue="Example" /></Field> },
    { label: 'Small', node: <Field label="Text"><Input name="sample-input-small" size="sm" defaultValue="Example" /></Field> },
    { label: 'Invalid', node: <Field label="Text" error="Enter a name."><Input name="sample-input-invalid" invalid defaultValue="" /></Field> },
    { label: 'Disabled', node: <Field label="Text"><Input name="sample-input-disabled" disabled defaultValue="Unavailable" /></Field> },
    { label: 'Read only', node: <Field label="Text"><Input name="sample-input-readonly" readOnly defaultValue="Read only" /></Field> },
  ],
  usage: {
    import: "import { Input } from '/design-system/components/index.ts';",
    code: '<Input name="title" defaultValue="Studio" />',
    live: <Input name="usage-title" defaultValue="Studio" />,
  },
});
