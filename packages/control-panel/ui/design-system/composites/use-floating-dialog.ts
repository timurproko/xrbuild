import { useEffect, useRef } from 'react';

const MARGIN = 16;
const interactive = 'button, a, input, select, textarea, [role="button"], [contenteditable="true"]';

/**
 * A dialog that floats over a page the person keeps using: it opens with show(), not showModal(), so the page behind is
 * neither dimmed nor inert. It opens centred just under the page header, its `.ds-dialog-header` drags it, and it keeps
 * the place it was dragged to while its content changes, pulled back between the header and the window's edges when the
 * window or the dialog resizes. Confirmations keep the modal dialog.
 */
export function useFloatingDialog() {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    d.classList.add('ds-dialog-floating');
    if (!d.open) d.show();
    // A keyboard starts in the dialog, as in a modal one, but on the dialog itself rather than its first button, which may
    // end the work (Stop test). The page can still be hidden while it loads, where focus cannot land, so this waits for
    // the dialog's first size.
    let focused = false;
    const focus = () => {
      if (focused || !d.getClientRects().length) return;
      focused = true;
      if (!d.contains(document.activeElement)) { d.tabIndex = -1; d.focus({ preventScroll: true }); }
    };
    // Where the person put it; null until a drag, so the opening place follows the header's height.
    let wanted: { x: number; y: number } | null = null, drag: { id: number; dx: number; dy: number } | null = null;
    const place = () => {
      // The page header stays uncovered, so its run controls can always be pressed: the dialog keeps below it and
      // scrolls inside when the window is too short for all of it.
      const top = Math.ceil((document.querySelector('.ds-app-bar, .top')?.getBoundingClientRect().bottom ?? 0) + MARGIN);
      d.style.maxHeight = `${Math.max(0, Math.floor(innerHeight - top - MARGIN))}px`;
      const box = d.getBoundingClientRect(), from = wanted ?? { x: (innerWidth - box.width) / 2, y: top };
      d.style.left = `${Math.round(Math.min(Math.max(MARGIN, from.x), Math.max(MARGIN, innerWidth - box.width - MARGIN)))}px`;
      d.style.top = `${Math.round(Math.min(Math.max(top, from.y), Math.max(top, innerHeight - box.height - MARGIN)))}px`;
    };
    const down = (event: PointerEvent) => {
      const handle = (event.target as Element).closest('.ds-dialog-header');
      if (event.button !== 0 || !handle || !d.contains(handle) || (event.target as Element).closest(interactive)) return;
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
    place(); focus();
    const resized = new ResizeObserver(() => { place(); focus(); }); resized.observe(d);
    d.addEventListener('pointerdown', down);
    d.addEventListener('pointermove', move);
    d.addEventListener('pointerup', up);
    d.addEventListener('pointercancel', up);
    addEventListener('resize', place);
    return () => {
      resized.disconnect(); removeEventListener('resize', place);
      d.removeEventListener('pointerdown', down); d.removeEventListener('pointermove', move);
      d.removeEventListener('pointerup', up); d.removeEventListener('pointercancel', up);
    };
  }, []);
  return dialog;
}
