import { drawInto } from './draw.tsx';

export function mountDisplayMenu(menu: HTMLElement, onRefresh: () => void) {
  return drawInto(menu, <button type="button" role="menuitem" data-act="refresh-displays" onClick={onRefresh}>Refresh displays</button>);
}
