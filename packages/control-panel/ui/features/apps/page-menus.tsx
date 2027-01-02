import { flushSync } from 'react-dom';
import { createRootMount } from '../../shared/mount.tsx';
import { drawInto } from '../../design-system/components/draw.tsx';
import { MenuItem, MenuLink } from '../../design-system/composites/index.ts';
import { panelStore } from '../../state/panel-store.ts';
import { useStore } from '../../state/store.ts';
import type { ProjectToolsModel, IconMenuModel, VersionMenuModel } from '../../state/models/page-view-models.ts';

const toolsMount = createRootMount({ reactRoot: false });

function ProjectTools() {
  const { model } = useStore(panelStore.projectTools);
  if (!model) return null;
  return <>
    {model.folder ? <MenuItem id={model.folder.id} onClick={event => model.onChoose('folder', event.currentTarget)}>{model.folder.label}</MenuItem> : null}
    {model.hasManifest ? <>
      <MenuItem id="export-source" disabled={model.disabled} onClick={event => model.onChoose('export', event.currentTarget)}>Export ZIP…</MenuItem>
      {model.bundled ? <MenuItem id="open-manifest" onClick={event => model.onChoose('manifest', event.currentTarget)}>Open JSON…</MenuItem> : <MenuLink id="open-manifest" href={model.manifestUrl} onClick={event => model.onChoose('manifest', event.currentTarget)}>Open JSON…</MenuLink>}
    </> : null}
  </>;
}

export function showProjectTools(menu: HTMLElement, model: ProjectToolsModel) {
  panelStore.projectTools.publish(model);
  toolsMount.show(menu, <ProjectTools />);
}

export function mountDisplayMenu(menu: HTMLElement, onRefresh: () => void) {
  return drawInto(menu, <MenuItem data-act="refresh-displays" onClick={onRefresh}>Refresh displays</MenuItem>);
}

/** A microphone list's menu: Refresh asks the browser for the names while they are hidden and reads the list again. */
export function mountAudioInputMenu(menu: HTMLElement, onRefresh: () => void) {
  return drawInto(menu, <MenuItem data-act="refresh-audio-inputs" onClick={onRefresh}>Refresh</MenuItem>);
}

/** The Patch, Minor and Major rows with the version each would give; the Design library draws these same rows. */
export function VersionRows({ next, onBump }: { next?: Partial<Record<'patch' | 'minor' | 'major', string>>; onBump?: (kind: 'patch' | 'minor' | 'major') => void }) {
  return <>
    {(['patch', 'minor', 'major'] as const).map(kind => <MenuItem key={kind} data-version-bump={kind} onClick={() => onBump?.(kind)}><span>{kind[0].toUpperCase() + kind.slice(1)}</span><span className="version-next" aria-hidden="true">{next?.[kind] ?? ''}</span></MenuItem>)}
  </>;
}

function VersionMenu({ onBump }: { onBump: (kind: 'patch' | 'minor' | 'major') => void }) {
  const { model } = useStore(panelStore.versionMenu);
  return <VersionRows next={model ?? undefined} onBump={onBump} />;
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
    <div className="menu-colors ds-swatch-group" role="group" aria-label="Default icon colour" hidden={model?.custom}>{colors.map(([color, title, label]) => <button key={color} type="button" className={`swatch ds-swatch c-${color}`} data-swatch={color} data-icon-color={color} title={title} aria-label={label} aria-pressed={model ? model.color === color : undefined} onClick={event => onChoose(event.currentTarget)} />)}</div>
    <MenuItem data-act="upload-icon" onClick={event => onChoose(event.currentTarget)}>Upload image…</MenuItem>
    <MenuItem data-act="render-icon" hidden={!model?.hasModel} onClick={event => onChoose(event.currentTarget)}>Render 3D…</MenuItem>
    <MenuItem tone="danger" data-act="remove-icon" hidden={!model?.custom} onClick={event => onChoose(event.currentTarget)}>Remove</MenuItem>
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
    <MenuItem data-act="favicon" className="submenu-item" aria-haspopup="menu" aria-expanded="false" onClick={event => onChoose('favicon', event.currentTarget)}>Favicon</MenuItem>
    <MenuItem data-act="rebuild-app" onClick={event => onChoose('rebuild-app', event.currentTarget)}>Rebuild</MenuItem>
    <MenuItem data-act="migrate-runtime" hidden onClick={event => onChoose('migrate-runtime', event.currentTarget)}>Migrate app runtime</MenuItem>
    <MenuItem data-act="rename" onClick={event => onChoose('rename', event.currentTarget)}>Rename</MenuItem>
    <MenuItem data-act="duplicate" onClick={event => onChoose('duplicate', event.currentTarget)}>Duplicate</MenuItem>
    <MenuItem data-act="archive" onClick={event => onChoose('archive', event.currentTarget)}>Archive</MenuItem>
    <MenuItem tone="danger" data-act="delete" onClick={event => onChoose('delete', event.currentTarget)}>Delete</MenuItem>
  </>);
}

export function mountSectionMenu(menu: HTMLElement, onChoose: (action: 'new' | 'up' | 'down' | 'rename' | 'delete') => void) {
  return drawInto(menu, <>
    <MenuItem data-act="new" onClick={() => onChoose('new')}>New section…</MenuItem>
    <MenuItem data-act="up" onClick={() => onChoose('up')}>Move up</MenuItem>
    <MenuItem data-act="down" onClick={() => onChoose('down')}>Move down</MenuItem>
    <MenuItem data-act="rename" onClick={() => onChoose('rename')}>Rename</MenuItem>
    <MenuItem tone="danger" data-act="delete" onClick={() => onChoose('delete')}>Delete section</MenuItem>
  </>);
}

export function mountReleaseMenu(menu: HTMLElement, onChoose: (action: 'open-release' | 'delete-release') => void) {
  return drawInto(menu, <>
    <MenuLink data-act="open-release" href="#" target="_blank" rel="noopener" onClick={() => onChoose('open-release')}>Open…</MenuLink>
    <MenuItem tone="danger" data-act="delete-release" onClick={() => onChoose('delete-release')}>Delete</MenuItem>
  </>);
}
