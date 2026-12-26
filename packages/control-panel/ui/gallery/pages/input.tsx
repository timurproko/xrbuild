import { useState } from 'react';
import { Field, IconButton, Input } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

function WithAction({ invalid, disabled }: { invalid?: boolean; disabled?: boolean }) {
  const [shown, show] = useState(false);
  const label = shown ? 'Hide sample' : 'Show sample';
  const id = `sample-input-action${invalid ? '-invalid' : disabled ? '-disabled' : ''}`;
  return <Field as="div" label={<label htmlFor={id}>Password</label>} error={invalid ? 'Enter a password.' : undefined}>
    <Input id={id} type={shown ? 'text' : 'password'} invalid={invalid} disabled={disabled} defaultValue={invalid ? '' : 'Sample'}
      trailingAction={<IconButton size="sm" icon="eye" label={label} tooltip={label} disabled={disabled} onClick={() => show(!shown)} />} />
  </Field>;
}

export default definePage({
  description: 'A single-line text box. A trailing action keeps its own focus ring without highlighting the field.',
  usedIn: 'Settings, Publish',
  variants: [
    { label: 'Default', node: <Field label="Text"><Input id="example-text" name="sample-input" defaultValue="Example" /></Field> },
    { label: 'Trailing action', node: <WithAction /> },
    { label: 'Invalid with trailing action', node: <WithAction invalid /> },
    { label: 'Disabled with trailing action', node: <WithAction disabled /> },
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
