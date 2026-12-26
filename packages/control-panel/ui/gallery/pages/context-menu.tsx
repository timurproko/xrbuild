// The right-click menus. Each tile draws the rows the app draws: the version rows (features/apps/page-menus.tsx), the preset
// row actions (PresetActions) and the Hands view rows (features/hands/fullscreen-screens-view.tsx); the last tile opens the
// ContextMenu component itself at the pointer.
import { useState } from 'react';
import { ContextMenu, Menu, PresetActions } from '/design-system/composites/index.ts';
import { VersionRows } from '/features/apps/page-menus.tsx';
import { ScreenRows } from '/features/hands/fullscreen-screens-view.tsx';
import { definePage } from '../library.ts';

const frame = (state: string, height = 300) => ({ src: `/gallery/fixtures/context-menu.html?state=${state}`, height });
const still = { position: 'static' } as const;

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
    { label: 'Version', node: <Menu label="Version" style={still}><VersionRows next={{ patch: '1.2.4', minor: '1.3.0', major: '2.0.0' }} /></Menu> },
    { label: 'Preset row', node: <Menu label="Preset actions" style={still}><PresetActions locked={false} /></Menu> },
    { label: 'Preset row, delete asked', node: <Menu label="Preset actions" style={still}><PresetActions locked={false} confirmText="Confirm delete" /></Menu> },
    { label: 'Preset row, locked', node: <Menu label="Preset actions" style={still}><PresetActions locked /></Menu> },
    { label: 'Hands view', node: <Menu label="Fullscreen display" className="ds-fullscreen-screens" style={still}>
      <ScreenRows choices={[{ key: '0', name: 'Built-in display', size: '1920 × 1080', checked: true }, { key: '1', name: 'Second display', size: '2560 × 1440', checked: false }]}
        keepPanel={{ label: 'Keep the panel on top', checked: false }} autoFullscreen={{ label: 'Fullscreen when Hands starts', checked: false }}
        onChoose={() => {}} onKeepPanel={() => {}} onAutoFullscreen={() => {}} /></Menu> },
    { label: 'Hands view, no display', node: <Menu label="Fullscreen display" className="ds-fullscreen-screens" style={still}>
      <ScreenRows message="No other display is connected" onChoose={() => {}} onKeepPanel={() => {}} onAutoFullscreen={() => {}} /></Menu> },
  ],
  usage: {
    import: "import { ContextMenu, PresetActions } from '/design-system/composites/index.ts';",
    code: '<ContextMenu label="Preset actions" at={{ x, y }} onClose={close}><PresetActions locked={false} /></ContextMenu>',
    live: <Pointer />,
  },
});
