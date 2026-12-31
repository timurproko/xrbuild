import { useEffect, useRef } from 'react';
import { raiseFloating } from '../design-system.js';

const MARGIN = 16;
const interactive = 'button, a, input, select, textarea, [role="button"], [contenteditable="true"]';

/**
 * A dialog that floats over a page whose header stays in use: it opens with show(), not showModal(), so the header's
 * controls keep working, and joins the top layer, whose scrim dims and blocks the page below the header. It opens centred
 * just under the header, its `.ds-dialog-header` band and drag handle move it (the handle's arrow keys too), and it keeps
 * the place it was dragged to while its content changes, pulled back between the header and the window's edges when the
 * window or the dialog resizes. Confirmations keep the modal dialog.
 */
export function useFloatingDialog() {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    d.classList.add('ds-dialog-floating');
    // show() would focus the first button, here the drag handle; a keyboard starts on the dialog itself instead.
    d.tabIndex = -1; d.autofocus = true;
    if (!d.open) d.show();
    // Above the page's drawn scrollbars and sticky parts; menus and notices opened later still go above it.
    raiseFloating(d);
    // A top-layer scrim lets clicks through, so the dimmed page is made inert instead: every part beside the path from
    // <body> to the dialog, except the one holding the header and the notices, which stay in use.
    const header = document.querySelector('.ds-app-bar, .top'), inert: HTMLElement[] = [];
    for (let node: Element = d; node.parentElement && node !== document.body; node = node.parentElement) {
      for (const part of node.parentElement.children) {
        if (part === node || !(part instanceof HTMLElement) || part.inert || (header && part.contains(header)) || part.matches('.ds-toasts, script, style')) continue;
        part.inert = true; inert.push(part);
      }
    }
    // The page can still be hidden while it loads (no box, or visibility hidden while pending), where show() cannot focus
    // the dialog. In the top layer the dialog may already have its size then, so no resize marks the page showing: focus
    // is tried again each frame until the dialog can be seen.
    let focused = false, frame = 0;
    const focus = () => {
      cancelAnimationFrame(frame);
      if (focused) return;
      if (!d.checkVisibility({ visibilityProperty: true })) { frame = requestAnimationFrame(focus); return; }
      focused = true;
      if (!d.contains(document.activeElement)) d.focus({ preventScroll: true });
    };
    // Where the person put it; null until a drag, so the opening place follows the header's height.
    let wanted: { x: number; y: number } | null = null, drag: { id: number; dx: number; dy: number } | null = null;
    const place = () => {
      // The page header stays uncovered, so its run controls can always be pressed: the dialog keeps below it and
      // scrolls inside when the window is too short for all of it.
      const header = Math.ceil(document.querySelector('.ds-app-bar, .top')?.getBoundingClientRect().bottom ?? 0), top = header + MARGIN;
      d.style.setProperty('--ds-dialog-floating-top', `${header}px`);
      d.style.maxHeight = `${Math.max(0, Math.floor(innerHeight - top - MARGIN))}px`;
      const box = d.getBoundingClientRect(), from = wanted ?? { x: (innerWidth - box.width) / 2, y: top };
      d.style.left = `${Math.round(Math.min(Math.max(MARGIN, from.x), Math.max(MARGIN, innerWidth - box.width - MARGIN)))}px`;
      d.style.top = `${Math.round(Math.min(Math.max(top, from.y), Math.max(top, innerHeight - box.height - MARGIN)))}px`;
    };
    const down = (event: PointerEvent) => {
      const target = event.target as Element, band = target.closest('.ds-dialog-header');
      if (event.button !== 0 || !band || !d.contains(band) || (target.closest(interactive) && !target.closest('.ds-drag-handle'))) return;
      const box = d.getBoundingClientRect();
      drag = { id: event.pointerId, dx: event.clientX - box.left, dy: event.clientY - box.top };
      // A pointer the browser no longer tracks cannot be captured; the drag then follows moves over the dialog only.
      try { d.setPointerCapture(event.pointerId); } catch { /* see above */ }
      d.dataset.dragging = '';
      event.preventDefault();
    };
    const move = (event: PointerEvent) => {
      if (!drag || event.pointerId !== drag.id) return;
      wanted = { x: event.clientX - drag.dx, y: event.clientY - drag.dy };
      place();
    };
    const up = (event: PointerEvent) => {
      if (!drag || event.pointerId !== drag.id) return;
      drag = null; delete d.dataset.dragging;
      // Keep the clamped place, so a later resize starts from where the dialog is, not from beyond the edge.
      const box = d.getBoundingClientRect(); wanted = { x: box.left, y: box.top };
    };
    const key = (event: KeyboardEvent) => {
      const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
      if (!step || !(event.target as Element).closest('.ds-drag-handle')) return;
      event.preventDefault();
      const box = d.getBoundingClientRect();
      wanted = { x: box.left + step[0]! * MARGIN, y: box.top + step[1]! * MARGIN }; place();
      const placed = d.getBoundingClientRect(); wanted = { x: placed.left, y: placed.top };
    };
    place(); focus();
    const resized = new ResizeObserver(() => { place(); focus(); }); resized.observe(d);
    d.addEventListener('pointerdown', down);
    d.addEventListener('pointermove', move);
    d.addEventListener('pointerup', up);
    d.addEventListener('pointercancel', up);
    d.addEventListener('keydown', key);
    addEventListener('resize', place);
    return () => {
      resized.disconnect(); removeEventListener('resize', place); cancelAnimationFrame(frame);
      for (const part of inert) part.inert = false;
      d.removeEventListener('pointerdown', down); d.removeEventListener('pointermove', move);
      d.removeEventListener('pointerup', up); d.removeEventListener('pointercancel', up); d.removeEventListener('keydown', key);
    };
  }, []);
  return dialog;
}
