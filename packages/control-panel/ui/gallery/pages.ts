// The one list of the Design library's pages: the sidebar draws it, the pages' files are named by it and the tests read it.
// Each entry has a file `pages/<id>.tsx` that holds what the page shows. Order here is the order in the sidebar.
export const GROUPS = ['Foundations', 'Actions', 'Forms', 'Navigation', 'Overlays', 'Feedback', 'Layout', 'Data', 'Blocks'] as const;
export type Group = (typeof GROUPS)[number];
export type PageEntry = { readonly id: string; readonly group: Group; readonly name: string };

const page = (group: Group, ...names: string[]): PageEntry[] =>
  names.map(name => ({ id: name.toLowerCase().replace(/ /g, '-'), group, name }));

export const PAGES: readonly PageEntry[] = [
  ...page('Foundations', 'Colors', 'Typography', 'Spacing', 'Radius', 'Shadows', 'Motion', 'Icons', 'Tokens'),
  ...page('Actions', 'Button', 'Icon button', 'Toggle', 'Segmented', 'Filter chip'),
  ...page('Forms', 'Field', 'Input', 'Number', 'Select', 'Checkbox', 'Radio', 'Switch', 'Slider', 'Number slider', 'Color', 'Swatch', 'Search', 'Name editor', 'Setting field'),
  ...page('Navigation', 'Tabs', 'Secondary tabs', 'Sidebar', 'Menu', 'Context menu', 'Preset menu'),
  ...page('Overlays', 'Dialog', 'Progress dialog', 'Popover', 'Tooltip'),
  ...page('Feedback', 'Badge', 'Spinner', 'Alert', 'Toast', 'Empty', 'Recovery', 'Loading'),
  ...page('Layout', 'Card', 'Collapsible', 'Disclosure', 'Item', 'Separator', 'Stack', 'Flex', 'Grid', 'Panel', 'Section', 'Header', 'Toolbar', 'Scroll area', 'Split pane', 'Resizable'),
  ...page('Data', 'Glyph', 'Stat', 'Code block', 'Log', 'Media'),
  ...page('Blocks', 'Workflow card', 'Plugin card', 'Publisher', 'Run dock', 'Status bar', 'Hands panel', 'Controller map', 'Dependencies', 'Prerequisites'),
];

export const DEFAULT_PAGE = 'colors';
export const pageById = (id: string | null | undefined): PageEntry | undefined => PAGES.find(entry => entry.id === id);
