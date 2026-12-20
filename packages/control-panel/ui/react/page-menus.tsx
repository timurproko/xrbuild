import { drawInto } from './draw.tsx';

export function mountDisplayMenu(menu: HTMLElement, onRefresh: () => void) {
  return drawInto(menu, <button type="button" role="menuitem" data-act="refresh-displays" onClick={onRefresh}>Refresh displays</button>);
}

export function mountVersionMenu(menu: HTMLElement, onBump: (kind: 'patch' | 'minor' | 'major') => void) {
  return drawInto(menu, <>
    {(['patch', 'minor', 'major'] as const).map(kind => <button key={kind} type="button" role="menuitem" data-version-bump={kind} onClick={() => onBump(kind)}><span>{kind[0].toUpperCase() + kind.slice(1)}</span><span className="version-next" aria-hidden="true" /></button>)}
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
