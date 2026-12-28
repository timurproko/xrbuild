import { useEffect, useRef } from 'react';
import { openFloating, ownsFloatingScroll, positionFloating } from '../design-system.js';

/**
 * The open and close behaviour of a menu that floats under a button: it opens aligned to the button's right edge, follows
 * the button while any scroll container moves, and closes on a press outside. React never sets the menu's `hidden`
 * after the first draw (the shared floating helpers own it), so a redraw cannot reopen a menu the person closed.
 */
export function useFloatingMenu<Owner extends HTMLElement>() {
  const owner = useRef<Owner>(null), button = useRef<HTMLButtonElement>(null), menu = useRef<HTMLDivElement>(null);
  const place = () => { if (menu.current && !menu.current.hidden && button.current) positionFloating(menu.current, { anchor: button.current, align: 'end' }); };
  const close = (focus = false) => {
    if (!menu.current || menu.current.hidden) return;
    menu.current.hidden = true; button.current?.setAttribute('aria-expanded', 'false');
    if (focus) button.current?.focus();
  };
  useEffect(() => {
    const outside = (event: PointerEvent) => { if (menu.current && !menu.current.hidden && !owner.current?.contains(event.target as Node) && !ownsFloatingScroll(menu.current, event.target)) close(); };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('scroll', place, { capture: true });
    return () => { document.removeEventListener('pointerdown', outside, true); document.removeEventListener('scroll', place, { capture: true }); };
  }, []);
  const toggle = () => {
    const popup = menu.current, anchor = button.current;
    if (!popup || !anchor) return;
    if (!popup.hidden) { close(); return; }
    anchor.setAttribute('aria-expanded', 'true'); openFloating(popup, { anchor, align: 'end' });
  };
  return { owner, button, menu, toggle, close, place };
}
