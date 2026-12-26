import { definePage } from '../library.ts';
import { TokenTable, tokenPage } from '../token-table.tsx';

export default definePage({
  description: 'Depth for menus, dialogs and drawers, and the inset and pressed looks of controls.',
  usedIn: 'Menus, dialogs, drawers',
  variants: [],
  tokens: [{ label: 'Shadows', wide: true, node: <TokenTable match={name => tokenPage(name) === 'shadows'} /> }],
  usage: {
    import: "@import '/design-system/design-system.css';",
    code: '.menu { box-shadow: var(--ds-shadow-popover); }',
    live: <TokenTable match={name => name === '--ds-shadow-popover'} />,
  },
});
