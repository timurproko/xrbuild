// Each tile opens one of the app's right-click menus with the right-click it answers, drawn by its own code: the
// version menu (version-menu.js and page-menus.tsx), a preset row's actions (preset-menu.js) and the Hands view's display
// menu (fullscreen-screens.js). The reusable ContextMenu is on the Menu page.
import { Text } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

const frame = (state: string, height = 300) => ({ src: `/gallery/fixtures/context-menu.html?state=${state}`, height });

export default definePage({
  description: 'A short menu that opens where you right-click.',
  usedIn: 'Version fields, preset rows, Hands view',
  variants: [
    { label: 'Version', frame: frame('version') },
    { label: 'Preset row', frame: frame('preset') },
    { label: 'Preset row, delete asked', frame: frame('preset-delete') },
    { label: 'Preset row, locked', frame: frame('preset-locked') },
    { label: 'Hands view', frame: frame('display') },
    { label: 'Hands view, no choice', frame: frame('display-unsupported') },
  ],
  usage: {
    import: "import { createVersionMenu } from '/features/shell/version-menu.js';\nimport { installFullscreenScreenMenu } from '/features/hands/fullscreen-screens.js';",
    code: "createVersionMenu(menu, { closeMenu, placeMenu, selectedId })(input); // a preset row's menu is part of mountPresetMenu",
    live: <Text variant="help" as="p">Right-click inside a tile to open its menu.</Text>,
  },
});
