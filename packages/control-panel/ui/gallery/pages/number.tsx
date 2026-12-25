import { Field, NumberInput } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

const range = { min: 0, max: 10, step: 1 };

export default definePage({
  description: 'A number box with its step buttons.',
  usedIn: 'Render, Hands',
  variants: [
    { label: 'Default', node: <Field label="Number"><NumberInput label="number" name="sample-number" {...range} defaultValue={4} /></Field> },
    { label: 'Small', node: <Field label="Number"><NumberInput label="small number" size="sm" name="sample-number-small" {...range} defaultValue={4} /></Field> },
    { label: 'Invalid', node: <Field label="Number"><NumberInput label="invalid number" invalid name="sample-number-invalid" {...range} defaultValue={40} /></Field> },
    { label: 'Disabled', node: <Field label="Number"><NumberInput label="disabled number" disabled name="sample-number-disabled" {...range} defaultValue={4} /></Field> },
  ],
  usage: {
    import: "import { NumberInput } from '/design-system/components/index.ts';",
    code: '<NumberInput label="Count" name="count" min={0} max={10} step={1} defaultValue={4} />',
    live: <NumberInput label="Count" name="usage-count" {...range} defaultValue={4} />,
  },
});
