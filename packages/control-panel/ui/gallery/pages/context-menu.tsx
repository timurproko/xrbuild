// The right-click menus: the Hands view menu is the ContextMenu component, which opens at the pointer; the version and
// preset-row menus are the same rows inside their page's menu. Each tile draws the rows with the shared menu classes.
import { Menu, MenuItem } from '/design-system/composites/index.ts';
import { definePage } from '../library.ts';

const still = { position: 'static' } as const;
const bump = { display: 'flex', justifyContent: 'space-between', gap: 16 } as const;

const version = <Menu label="Version" style={still}>
  <MenuItem style={bump}><span>Patch</span><span className="version-next" aria-hidden="true">1.2.4</span></MenuItem>
  <MenuItem style={bump}><span>Minor</span><span className="version-next" aria-hidden="true">1.3.0</span></MenuItem>
  <MenuItem style={bump}><span>Major</span><span className="version-next" aria-hidden="true">2.0.0</span></MenuItem>
</Menu>;

const preset = <Menu label="Preset actions" style={still}>
  <MenuItem>Rename</MenuItem><MenuItem>Duplicate</MenuItem><MenuItem tone="danger">Delete</MenuItem>
</Menu>;

const view = <Menu label="Choose a display" className="xrb-choice-menu" style={still}>
  <MenuItem checked>Built-in display</MenuItem><MenuItem checked={false}>Second display</MenuItem>
  <hr />
  <MenuItem checked={false}>Keep the panel on top</MenuItem>
</Menu>;

export default definePage({
  description: 'A short menu that opens where you right-click.',
  usedIn: 'Version fields, preset rows, Hands view',
  variants: [
    { label: 'Version', node: version },
    { label: 'Preset row', node: preset },
    { label: 'Hands view', node: view },
  ],
  usage: {
    import: "import { ContextMenu, MenuItem } from '/design-system/composites/index.ts';",
    code: '<ContextMenu label="Preset actions" at={{ x, y }} onClose={close}><MenuItem>Rename</MenuItem><MenuItem tone="danger">Delete</MenuItem></ContextMenu>',
    live: <Menu label="Example actions" style={still}><MenuItem>Rename</MenuItem><MenuItem tone="danger">Delete</MenuItem></Menu>,
  },
});
