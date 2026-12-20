import { drawInto } from './draw.tsx';

export function mountDisplayMenu(menu: HTMLElement, onRefresh: () => void) {
  return drawInto(menu, <button type="button" role="menuitem" data-act="refresh-displays" onClick={onRefresh}>Refresh displays</button>);
}

export function mountVersionMenu(menu: HTMLElement, onBump: (kind: 'patch' | 'minor' | 'major') => void) {
  return drawInto(menu, <>
    {(['patch', 'minor', 'major'] as const).map(kind => <button key={kind} type="button" role="menuitem" data-version-bump={kind} onClick={() => onBump(kind)}><span>{kind[0].toUpperCase() + kind.slice(1)}</span><span className="version-next" aria-hidden="true" /></button>)}
  </>);
}
