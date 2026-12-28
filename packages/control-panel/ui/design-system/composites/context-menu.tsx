import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { openFloating, ownsFloatingScroll } from '../design-system.js';
import { Menu } from './menu.tsx';

export interface ContextMenuProps {
  label: string;
  /** Where the person right-clicked; the menu is shown there while this is set and hidden when it is null. */
  at: { x: number; y: number } | null;
  /** Where the menu is attached: a fullscreen element or modal dialog when the page is in one, else the body. */
  host?: HTMLElement;
  className?: string;
  /** A press outside, Escape or a choice that ends the menu; `escape` is true when the key did it, so focus can go back to the control. */
  onClose: (reason: { escape: boolean }) => void;
  children: ReactNode;
}

/**
 * A menu that opens at the pointer where the person right-clicked: it moves inside the window, takes the focus on its
 * first row, and closes on Escape or a press outside it. Its rows are MenuItems (or the page's own checkable rows).
 */
export function ContextMenu({ label, at, host, className, onClose, children }: ContextMenuProps) {
  const menu = useRef<HTMLDivElement>(null);
  // React never sets `hidden` after the first draw: the shared floating helpers own it, so a redraw cannot reopen a closed menu.
  useLayoutEffect(() => {
    const element = menu.current;
    if (!element) return;
    if (at) openFloating(element, at); else element.hidden = true;
  }, [at]);
  useEffect(() => {
    if (!at) return;
    const outside = (event: PointerEvent) => { if (!menu.current?.contains(event.target as Node) && !ownsFloatingScroll(menu.current, event.target)) onClose({ escape: false }); };
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.preventDefault(); onClose({ escape: true }); } };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', key); };
  }, [at]);
  const node = <Menu ref={menu} label={label} className={className} hidden>{children}</Menu>;
  return host ? createPortal(node, host) : node;
}
