// Each tile opens one of the app's right-click menus with the right-click it answers, drawn by its own code: the
// version menu (version-menu.js and page-menus.tsx), a preset row's actions (preset-menu.js) and the Hands view's display
// menu (fullscreen-screens.js).
import { Menu, MenuItem } from '/design-system/composites/index.ts';
import { definePage } from '../library.ts';

const frame = (state: string, height = 300) => ({ src: `/gallery/fixtures/context-menu.html?state=${state}`, height });
const still = { position: 'static' } as const;

export default definePage({
  description: 'A short menu that opens where you right-click.',
  usedIn: 'Version fields, preset rows, Hands view',
  variants: [
    { label: 'Version', frame: frame('version') },
    { label: 'Preset row', frame: frame('preset') },
    { label: 'Hands view', frame: frame('display') },
  ],
  usage: {
    import: "import { Menu, MenuItem } from '/design-system/composites/index.ts';",
    code: '<Menu label="Preset actions"><MenuItem>Rename</MenuItem><MenuItem tone="danger">Delete</MenuItem></Menu>',
    live: <Menu label="Example actions" style={still}><MenuItem>Rename</MenuItem><MenuItem tone="danger">Delete</MenuItem></Menu>,
  },
});
