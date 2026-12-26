import { ContextMenu, Menu, MenuItem, MenuLink } from '/design-system/composites/index.ts';
import { definePage } from '../library.ts';

const still = { position: 'static' } as const;
const sample = (label: string, children: React.ReactNode, className?: string) => <Menu label={label} className={className} style={still}>{children}</Menu>;

export default definePage({
  description: 'A list of actions that opens from a button or a right-click.',
  usedIn: 'Page menu, status bar, Hands',
  variants: [
    { label: 'Items', node: sample('Items', <><MenuItem>Rename</MenuItem><MenuItem>Duplicate</MenuItem><MenuItem>Archive</MenuItem></>) },
    { label: 'Checked', node: sample('Checked', <><MenuItem checked>Sorted by name</MenuItem><MenuItem checked={false}>Sorted by date</MenuItem></>, 'ds-choice-menu') },
    { label: 'Link', node: sample('Link', <><MenuLink href="#docs">Open docs</MenuLink><MenuItem>Copy address</MenuItem></>) },
    { label: 'Danger', node: sample('Danger', <><MenuItem>Rename</MenuItem><MenuItem tone="danger">Delete</MenuItem></>) },
    { label: 'Disabled', node: sample('Disabled', <><MenuItem>Rename</MenuItem><MenuItem disabled>Unavailable</MenuItem></>) },
    { label: 'Separator', node: sample('Separator', <><MenuItem>First action</MenuItem><hr role="separator" /><MenuItem>Second action</MenuItem></>) },
  ],
  usage: {
    import: "import { ContextMenu, Menu, MenuItem, MenuLink } from '/design-system/composites/index.ts';",
    code: '// ContextMenu places a Menu at the pointer: <ContextMenu label="Actions" at={{ x, y }} onClose={close}>…</ContextMenu>\n<Menu label="Actions" onClose={close}><MenuItem onClick={rename}>Rename</MenuItem><MenuItem tone="danger">Delete</MenuItem></Menu>',
    live: sample('Actions', <><MenuItem>Rename</MenuItem><MenuItem tone="danger">Delete</MenuItem></>),
  },
});
