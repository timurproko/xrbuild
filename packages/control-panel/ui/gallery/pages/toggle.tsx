import { definePage } from '../library.ts';

const toggle = (label: string, props: { defaultChecked?: boolean; disabled?: boolean }, compact = false) => (
  <label className={`toggle xrb-toggle-pill${compact ? ' xrb-toggle-pill-compact' : ''}`}><input type="checkbox" {...props} />{label}</label>
);

export default definePage({
  description: 'A pill with a checkbox for a yes or no that sits in a row of actions.',
  usedIn: 'Workflow card (Dev server, WiFi)',
  variants: [
    { label: 'On', plain: true, node: toggle('Dev server', { defaultChecked: true }) },
    { label: 'Off', plain: true, node: toggle('Dev server', {}) },
    { label: 'Compact', plain: true, node: toggle('Embedded', { defaultChecked: true }, true) },
    { label: 'Disabled', plain: true, node: toggle('Dev server', { defaultChecked: true, disabled: true }) },
  ],
  usage: {
    import: "import '/design-system/design-system.js';",
    code: '<label class="toggle xrb-toggle-pill"><input type="checkbox">Dev server</label>',
    live: toggle('Dev server', {}),
  },
});
