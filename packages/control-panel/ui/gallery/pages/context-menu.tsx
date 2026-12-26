// Each tile opens one of the app's right-click menus with the right-click it answers, drawn by its own code: the
// version menu (version-menu.js and page-menus.tsx), a preset row's actions (preset-menu.js) and the Hands view's display
// menu (fullscreen-screens.js). The last tile opens the ContextMenu component itself at the pointer.
import { useState } from 'react';
import { ContextMenu, PresetActions } from '/design-system/composites/index.ts';
import { definePage } from '../library.ts';

const frame = (state: string, height = 300) => ({ src: `/gallery/fixtures/context-menu.html?state=${state}`, height });

function Pointer() {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  return <>
    <div className="ds-card" style={{ padding: 24 }} onContextMenu={event => { event.preventDefault(); setAt({ x: event.clientX, y: event.clientY }); }}>Right-click here</div>
    <ContextMenu label="Example actions" at={at} onClose={() => setAt(null)}><PresetActions locked={false} /></ContextMenu>
  </>;
}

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
    import: "import { ContextMenu, PresetActions } from '/design-system/composites/index.ts';",
    code: '<ContextMenu label="Preset actions" at={{ x, y }} onClose={close}><PresetActions locked={false} /></ContextMenu>',
    live: <Pointer />,
  },
});
