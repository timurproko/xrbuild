import { PropertyField, type Property } from '/design-system/composites/index.ts';
import { definePage } from '../library.ts';

const field = (property: Property, surface: 'react' | 'drawn' = 'react') => <PropertyField property={property} surface={surface} />;
const text: Property = { kind: 'text', label: 'Name', name: 'gallery-name', value: 'Studio', hint: 'Shown in the list.' };

export default definePage({
  description: 'One declared setting, drawn as the control its kind needs.',
  usedIn: 'Plugins, Settings, Hands layers',
  variants: [
    { label: 'Boolean', node: field({ kind: 'boolean', label: 'Enabled', name: 'gallery-enabled', checked: true }) },
    { label: 'Drawn boolean', plain: true, node: field({ kind: 'boolean', label: 'Enabled', name: 'gallery-drawn-enabled', checked: true }, 'drawn') },
    { label: 'Select', node: field({ kind: 'select', select: { label: 'Quality', name: 'gallery-quality', value: 'high', options: ['low', 'high'], labels: { low: 'Low', high: 'High' } } }) },
    { label: 'Text', node: field(text) },
    { label: 'Shortcut', node: field({ kind: 'text', label: 'Shortcut', name: 'gallery-shortcut', value: '', shortcut: true }) },
    { label: 'Number', node: field({ kind: 'number', label: 'Count', name: 'gallery-count', value: 3, min: 0, max: 10, step: 1 }) },
    { label: 'Range', node: field({ kind: 'range', label: 'Opacity', name: 'gallery-opacity', value: 40, min: 0, max: 100, step: 1, unit: '%' }) },
    { label: 'Color', node: field({ kind: 'color', label: 'Tint', name: 'gallery-tint', value: '#3366ff' }) },
    { label: 'Error', node: field({ kind: 'text', label: 'With an error', name: 'gallery-error', value: 'x', error: 'Use at least two characters.' }) },
    { label: 'Drawn page', plain: true, node: field({ kind: 'text', label: 'Name', name: 'gallery-drawn', value: 'Studio', hint: 'Drawn on a page a script builds.' }, 'drawn') },
  ],
  usage: {
    import: "import { FormField, PropertyField } from '/design-system/composites/index.ts';",
    code: "// FormField is the same renderer for a declared setting in a form\n<PropertyField property={{ kind: 'text', label: 'Name', name: 'name', value: 'Studio' }} />",
    live: field({ kind: 'text', label: 'Name', name: 'usage-name', value: 'Studio' }),
  },
});
