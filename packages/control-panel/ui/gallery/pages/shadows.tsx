import { definePage } from '../library.ts';

const box = (name: string) => <div className="design-swatch-box" style={{ boxShadow: `var(--xrb-shadow-${name})` }}><code>--xrb-shadow-{name}</code></div>;

export default definePage({
  description: 'Depth for menus, dialogs and drawers, and the inset and pressed looks of controls.',
  usedIn: 'Menus, dialogs, drawers',
  variants: [
    { label: 'Popover', node: box('popover') },
    { label: 'Overlay', node: box('overlay') },
    { label: 'Drawer', node: box('drawer') },
    { label: 'Inset', node: box('inset') },
    { label: 'Pressed', node: box('pressed') },
  ],
  usage: {
    import: "@import '/design-system/design-system.css';",
    code: '.menu { box-shadow: var(--xrb-shadow-popover); }',
    live: box('popover'),
  },
});
