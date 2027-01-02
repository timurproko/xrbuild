// The one list of the Design library's pages: the sidebar draws it, the pages' files are named by it and the tests read it.
// Each entry has a file `pages/<id>.tsx` that holds what the page shows. Order here is the order in the sidebar.
export const SECTIONS = ['Components', 'Samples'] as const;
export type Section = (typeof SECTIONS)[number];

// Components holds the stylesheet's own values (the Tokens group) and the design-system parts, Samples the app's own views
// drawn by the code the app runs. Each group belongs to one section, in sidebar order.
const GROUP_SECTION = {
  Tokens: 'Components', Actions: 'Components', Forms: 'Components', Navigation: 'Components', Overlays: 'Components', Feedback: 'Components', Layout: 'Components', Data: 'Components',
  Modals: 'Samples', Settings: 'Samples', Apps: 'Samples', Hands: 'Samples', Shell: 'Samples',
} as const satisfies Record<string, Section>;
export type Group = keyof typeof GROUP_SECTION;
export const GROUPS = Object.keys(GROUP_SECTION) as Group[];
export const sectionOf = (group: Group): Section => GROUP_SECTION[group];
export const groupsOf = (section: Section): Group[] => GROUPS.filter(group => GROUP_SECTION[group] === section);
export type PageEntry = { readonly id: string; readonly group: Group; readonly section: Section; readonly name: string };

const page = (group: Group, ...names: string[]): PageEntry[] =>
  names.map(name => ({ id: name.toLowerCase().replace(/ /g, '-'), group, section: GROUP_SECTION[group], name }));

export const PAGES: readonly PageEntry[] = [
  ...page('Tokens', 'Colors', 'Typography', 'Spacing', 'Radius', 'Shadows', 'Sizes', 'Motion', 'Icons'),
  ...page('Actions', 'Button', 'Icon button', 'Drag handle', 'Toggle', 'Segmented', 'Filter chip'),
  ...page('Forms', 'Field', 'Input', 'Number', 'Select', 'Checkbox', 'Radio', 'Switch', 'Slider', 'Timeline', 'Number slider', 'Color', 'Swatch', 'Search', 'Name editor', 'Setting field'),
  ...page('Navigation', 'Tabs', 'Secondary tabs', 'Sidebar', 'Menu', 'Preset menu'),
  ...page('Overlays', 'Dialog', 'Progress dialog', 'Popover', 'Tooltip'),
  ...page('Feedback', 'Badge', 'Status words', 'Spinner', 'Step dots', 'Countdown', 'Alert', 'Toast', 'Empty', 'Recovery'),
  ...page('Layout', 'Card', 'Prerequisites card', 'Collapsible', 'Disclosure', 'Item', 'Separator', 'Stack', 'Flex', 'Grid', 'Panel', 'Section', 'Header', 'Toolbar', 'Scroll area', 'Split pane', 'Resizable'),
  ...page('Data', 'Glyph', 'Stat', 'Data table', 'Code block', 'Log', 'Media', 'Media card'),
  ...page('Modals', 'Ask dialog', 'Error dialog', 'Job progress', 'Update conflict', 'Dependencies', 'Prerequisites'),
  { id: 'agents-key', group: 'Modals', section: 'Samples', name: 'AI key' },
  ...page('Modals', 'Preset save', 'Icon studio', 'Widget items', 'Debug test'),
  ...page('Settings', 'Plugin card', 'Publisher'),
  ...page('Apps', 'Workflow card', 'Run dock'),
  ...page('Hands', 'Hands panel', 'Controller map'),
  ...page('Shell', 'Status bar', 'Context menu', 'Loading'),
];

export const DEFAULT_PAGE = 'colors';
export const pageById = (id: string | null | undefined): PageEntry | undefined => PAGES.find(entry => entry.id === id);
