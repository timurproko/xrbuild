import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { drawInto } from './draw.tsx';
import { panelStore } from './panel-store.ts';
import { useStore } from './store.ts';

export type ProjectToolsModel = { folder: { id: string; label: string } | null; hasManifest: boolean; disabled: boolean; bundled: boolean; manifestUrl: string; onChoose: (action: string, element: HTMLElement) => void };
export type IconMenuModel = { custom: boolean; color: string; hasModel: boolean };
export type VersionMenuModel = { patch: string; minor: string; major: string };
let toolsRoot: Root | null = null;
let toolsContainer: HTMLElement | null = null;

function ProjectTools() {
  const { model } = useStore(panelStore.projectTools);
  if (!model) return null;
  return <>
    {model.folder ? <button type="button" role="menuitem" id={model.folder.id} onClick={event => model.onChoose('folder', event.currentTarget)}>{model.folder.label}</button> : null}
    {model.hasManifest ? <>
      <button type="button" role="menuitem" id="export-source" disabled={model.disabled} onClick={event => model.onChoose('export', event.currentTarget)}>Export ZIP…</button>
      {model.bundled ? <button type="button" role="menuitem" id="open-manifest" onClick={event => model.onChoose('manifest', event.currentTarget)}>Open JSON…</button> : <a role="menuitem" id="open-manifest" href={model.manifestUrl} onClick={event => model.onChoose('manifest', event.currentTarget)}>Open JSON…</a>}
    </> : null}
  </>;
}

export function showProjectTools(menu: HTMLElement, model: ProjectToolsModel) {
  if (toolsContainer !== menu) { toolsRoot?.unmount(); toolsContainer = menu; toolsRoot = createRoot(menu); }
  flushSync(() => { panelStore.projectTools.publish(model); toolsRoot!.render(<ProjectTools />); });
}

export function mountDisplayMenu(menu: HTMLElement, onRefresh: () => void) {
  return drawInto(menu, <button type="button" role="menuitem" data-act="refresh-displays" onClick={onRefresh}>Refresh displays</button>);
}

function VersionMenu({ onBump }: { onBump: (kind: 'patch' | 'minor' | 'major') => void }) {
  const { model } = useStore(panelStore.versionMenu);
  return <>
    {(['patch', 'minor', 'major'] as const).map(kind => <button key={kind} type="button" role="menuitem" data-version-bump={kind} onClick={() => onBump(kind)}><span>{kind[0].toUpperCase() + kind.slice(1)}</span><span className="version-next" aria-hidden="true">{model?.[kind] ?? ''}</span></button>)}
  </>;
}

export function mountVersionMenu(menu: HTMLElement, onBump: (kind: 'patch' | 'minor' | 'major') => void) {
  return drawInto(menu, <VersionMenu onBump={onBump} />);
}

export function updateVersionMenu(model: VersionMenuModel) {
  flushSync(() => panelStore.versionMenu.publish(model));
}

function IconMenu({ onChoose }: { onChoose: (button: HTMLButtonElement) => void }) {
  const { model } = useStore(panelStore.iconMenu);
  const colors = [['blue', 'Blue (default)', 'Blue'], ['green', 'Green', 'Green'], ['amber', 'Amber', 'Amber'], ['red', 'Red', 'Red'], ['purple', 'Purple', 'Purple'], ['teal', 'Teal', 'Teal'], ['grey', 'Grey', 'Grey']];
  return <>
    <div className="menu-colors xrb-swatch-group" role="group" aria-label="Default icon colour" hidden={model?.custom}>{colors.map(([color, title, label]) => <button key={color} type="button" className={`swatch xrb-swatch c-${color}`} data-swatch={color} data-icon-color={color} title={title} aria-label={label} aria-pressed={model ? model.color === color : undefined} onClick={event => onChoose(event.currentTarget)} />)}</div>
    <button type="button" role="menuitem" data-act="upload-icon" onClick={event => onChoose(event.currentTarget)}>Upload image…</button>
    <button type="button" role="menuitem" data-act="render-icon" hidden={!model?.hasModel} onClick={event => onChoose(event.currentTarget)}>Render 3D…</button>
    <button type="button" role="menuitem" className="danger-item" data-act="remove-icon" hidden={!model?.custom} onClick={event => onChoose(event.currentTarget)}>Remove</button>
  </>;
}

export function mountIconMenu(menu: HTMLElement, onChoose: (button: HTMLButtonElement) => void) {
  return drawInto(menu, <IconMenu onChoose={onChoose} />);
}

export function updateIconMenu(model: IconMenuModel) {
  flushSync(() => panelStore.iconMenu.publish(model));
}

export function mountProjectMenu(menu: HTMLElement, onChoose: (action: string, button: HTMLButtonElement) => void) {
  return drawInto(menu, <>
    <button type="button" role="menuitem" data-act="favicon" className="submenu-item" aria-haspopup="menu" aria-expanded="false" onClick={event => onChoose('favicon', event.currentTarget)}>Favicon</button>
    <button type="button" role="menuitem" data-act="rebuild-app" onClick={event => onChoose('rebuild-app', event.currentTarget)}>Rebuild</button>
    <button type="button" role="menuitem" data-act="migrate-runtime" hidden onClick={event => onChoose('migrate-runtime', event.currentTarget)}>Migrate app runtime</button>
    <button type="button" role="menuitem" data-act="rename" onClick={event => onChoose('rename', event.currentTarget)}>Rename</button>
    <button type="button" role="menuitem" data-act="duplicate" onClick={event => onChoose('duplicate', event.currentTarget)}>Duplicate</button>
    <button type="button" role="menuitem" data-act="archive" onClick={event => onChoose('archive', event.currentTarget)}>Archive</button>
    <button type="button" role="menuitem" data-act="delete" className="danger-item" onClick={event => onChoose('delete', event.currentTarget)}>Delete</button>
  </>);
}

export function mountSectionMenu(menu: HTMLElement, onChoose: (action: 'new' | 'up' | 'down' | 'rename' | 'delete') => void) {
  return drawInto(menu, <>
    <button type="button" role="menuitem" data-act="new" onClick={() => onChoose('new')}>New section…</button>
    <button type="button" role="menuitem" data-act="up" onClick={() => onChoose('up')}>Move up</button>
    <button type="button" role="menuitem" data-act="down" onClick={() => onChoose('down')}>Move down</button>
    <button type="button" role="menuitem" data-act="rename" onClick={() => onChoose('rename')}>Rename</button>
    <button type="button" role="menuitem" className="danger-item" data-act="delete" onClick={() => onChoose('delete')}>Delete section</button>
  </>);
}

export function mountReleaseMenu(menu: HTMLElement, onChoose: (action: 'open-release' | 'delete-release') => void) {
  return drawInto(menu, <>
    <a role="menuitem" data-act="open-release" href="#" target="_blank" rel="noopener" onClick={() => onChoose('open-release')}>Open…</a>
    <button type="button" role="menuitem" className="danger-item" data-act="delete-release" onClick={() => onChoose('delete-release')}>Delete</button>
  </>);
}
