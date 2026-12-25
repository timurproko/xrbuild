import { ColorField } from '/design-system/components/index.ts';
import { PropertyField } from '/design-system/composites/index.ts';
import { definePage } from '../library.ts';

export default definePage({
  description: 'A colour swatch that opens the shared colour picker.',
  usedIn: 'Plugin settings, Hands',
  variants: [
    { label: 'Default', node: <ColorField label="Colour" name="sample-color" value="#3366ff" /> },
    { label: 'In a setting', node: <PropertyField property={{ kind: 'color', label: 'Tint', name: 'sample-tint', value: '#3366ff' }} /> },
  ],
  usage: {
    import: "import { ColorField } from '/design-system/components/index.ts';",
    code: '<ColorField label="Accent" name="accent" value="#3366ff" />',
    live: <ColorField label="Accent" name="usage-accent" value="#ff6633" />,
  },
});
