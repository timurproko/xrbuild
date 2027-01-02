import { useEffect, useRef } from 'react';
import { raiseFloating } from '../design-system.js';

const MARGIN = 16;
const interactive = 'button, a, input, select, textarea, [role="button"], [contenteditable="true"]';
/** The bottom chrome that stays uncovered and in use: the status bar and the drawer it opens. */
const BOTTOM = '.ds-status-bar, .ds-console';

/**
 * A dialog that floats over a page whose header, status bar and drawer stay in use: it opens with show(), not
 * showModal(), so their controls keep working, and joins the top layer, whose opaque backdrop hides and blocks the page
 * between the header and the top of the status bar or the open drawer. It opens centred just under the header, its
 * `.ds-dialog-header` band and drag handle move it (the handle's arrow keys too), and it keeps the place it was dragged
 * to while its content changes, pulled back between the header, the window's sides and the status bar or open drawer when
 * the window, the drawer or the dialog resizes. Confirmations keep the modal dialog.
 */
export function useFloatingDialog({ scaleKey = null }: { scaleKey?: string | null } = {}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    const body = d.querySelector<HTMLElement>(':scope > .ds-dialog-frame') ?? d;
    d.classList.add('ds-dialog-floating');
    // show() would focus the first button, here the drag handle; a keyboard starts on the dialog itself instead.
    d.tabIndex = -1; d.autofocus = true;
    if (!d.open) d.show();
    // Above the page's drawn scrollbars and sticky parts; menus and notices opened later still go above it.
    raiseFloating(d);
    // A top-layer backdrop lets clicks through, so the hidden page is made inert instead: every part beside the path from
    // <body> to the dialog, except the one holding the header, the bottom chrome (with the status bar's More menu) and
    // the notices, which stay in use.
    const header = document.querySelector('.ds-app-bar, .top'), inert: HTMLElement[] = [];
    for (let node: Element = d; node.parentElement && node !== document.body; node = node.parentElement) {
      for (const part of node.parentElement.children) {
        if (part === node || !(part instanceof HTMLElement) || part.inert || (header && part.contains(header)) || part.matches(`${BOTTOM}, .ds-status-more-menu, .ds-toasts, .ds-scrollbar-layer, script, style`)) continue;
        part.inert = true; inert.push(part);
      }
    }
    // The page's drawn scrollbars share one layer, the drawer's among them, and bars come and go with their regions: each
    // bar of the hidden page, a region around the dialog or inside a part made inert, is made inert as it appears.
    const bars = new MutationObserver(() => deaden());
    const deaden = () => {
      for (const layer of document.querySelectorAll<HTMLElement>('body > .ds-scrollbar-layer')) {
        bars.observe(layer, { childList: true });
        for (const bar of layer.children) {
          if (!(bar instanceof HTMLElement) || bar.inert) continue;
          const region = document.getElementById(bar.getAttribute('aria-controls') ?? '');
          if (region && !region.contains(d) && !inert.some(part => part.contains(region))) continue;
          bar.inert = true; inert.push(bar);
        }
      }
    };
    bars.observe(document.body, { childList: true }); deaden();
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
    // A window that scales (scaleKey): `preferred` is the size the person chose, 1 being the smallest, the size it opens at;
    // `scale` is what fits the browser window now, and the choice comes back when the room does. The scale is CSS zoom,
    // so text, controls and spacing grow together and stay sharp; its lengths below are divided by it.
    let preferred = 1, scale = 1, grow: { id: number; width: number; height: number } | null = null;
    if (scaleKey) { try { preferred = Math.max(1, Number(localStorage.getItem(scaleKey)) || 1); } catch { /* unreadable: the smallest size */ } }
    const cap = (height: number) => d.style.setProperty('--ds-dialog-max-height', `${Math.max(0, height)}px`);
    const remember = () => { if (scaleKey) try { localStorage.setItem(scaleKey, String(preferred)); } catch { /* not kept */ } };
    const place = () => {
      // The page header, the status bar and the open drawer stay uncovered, so their controls can always be pressed: the
      // dialog keeps between them and scrolls inside when the space is too short for all of it.
      const header = Math.ceil(document.querySelector('.ds-app-bar, .top')?.getBoundingClientRect().bottom ?? 0), top = header + MARGIN;
      const floor = Math.floor(Math.min(innerHeight, ...[...document.querySelectorAll(BOTTOM)].map(part => part.getBoundingClientRect()).filter(box => box.height > 0).map(box => box.top)));
      d.style.setProperty('--ds-dialog-floating-top', `${header}px`);
      d.style.setProperty('--ds-dialog-floating-bottom', `${innerHeight - floor}px`);
      cap(floor - top - MARGIN);
      if (scaleKey) {
        // The size at the smallest scale, then the largest scale whose window fits between the header and the bottom chrome.
        const small = smallest(), room = Math.max(1, Math.min((innerWidth - 2 * MARGIN) / small.width, (floor - top - MARGIN) / small.height));
        scale = Math.min(Math.max(1, preferred), room);
        d.style.zoom = String(scale); d.dataset.scale = scale.toFixed(3);
        d.style.setProperty('--ds-dialog-floating-top', `${header / scale}px`);
        d.style.setProperty('--ds-dialog-floating-bottom', `${(innerHeight - floor) / scale}px`);
      }
      cap((floor - top - MARGIN) / scale);
      const box = d.getBoundingClientRect(), from = wanted ?? { x: (innerWidth - box.width) / 2, y: top };
      const round = (value: number) => Math.round(value * 100) / 100;
      d.style.left = `${round(Math.min(Math.max(MARGIN, from.x), Math.max(MARGIN, innerWidth - box.width - MARGIN)) / scale)}px`;
      d.style.top = `${round(Math.min(Math.max(top, from.y), Math.max(top, floor - box.height - MARGIN)) / scale)}px`;
    };
    /** The window's whole size on screen at the smallest scale: its width, and its height if nothing scrolled. */
    const smallest = () => {
      const box = d.getBoundingClientRect();
      return { width: box.width / scale, height: Math.max(1, body.scrollHeight, body.clientHeight) };
    };
    const resizing = (event: PointerEvent) => {
      if (!grow || event.pointerId !== grow.id) return;
      const box = d.getBoundingClientRect();
      // The top-left corner stays; the pointer's distance from it, against the smallest size, sets the scale in proportion.
      preferred = Math.max(1, ((event.clientX - box.left) / grow.width + (event.clientY - box.top) / grow.height) / 2);
      wanted = { x: box.left, y: box.top }; place();
      // What the person sees is what they chose: dragging past the largest fit does not pile up a size to pull back from.
      preferred = scale;
    };
    const down = (event: PointerEvent) => {
      const grip = scaleKey ? (event.target as Element).closest('.ds-dialog-resize') : null;
      if (grip && event.button === 0) {
        const small = smallest(), box = d.getBoundingClientRect();
        grow = { id: event.pointerId, width: small.width, height: small.height };
        wanted = { x: box.left, y: box.top };
        try { grip.setPointerCapture(event.pointerId); } catch { /* see below */ }
        d.dataset.resizing = '';
        event.preventDefault();
        return;
      }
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
      if (grow) { resizing(event); return; }
      if (!drag || event.pointerId !== drag.id) return;
      wanted = { x: event.clientX - drag.dx, y: event.clientY - drag.dy };
      place();
    };
    const up = (event: PointerEvent) => {
      if (grow && event.pointerId === grow.id) { grow = null; delete d.dataset.resizing; remember(); const box = d.getBoundingClientRect(); wanted = { x: box.left, y: box.top }; return; }
      if (!drag || event.pointerId !== drag.id) return;
      drag = null; delete d.dataset.dragging;
      // Keep the clamped place, so a later resize starts from where the dialog is, not from beyond the edge.
      const box = d.getBoundingClientRect(); wanted = { x: box.left, y: box.top };
    };
    const key = (event: KeyboardEvent) => {
      if (scaleKey && (event.target as Element).closest('.ds-dialog-resize')) {
        const change = { ArrowRight: 0.1, ArrowUp: 0.1, ArrowLeft: -0.1, ArrowDown: -0.1 }[event.key];
        if (change === undefined && event.key !== 'Home') return;
        event.preventDefault();
        const box = d.getBoundingClientRect(); wanted = { x: box.left, y: box.top };
        preferred = Math.max(1, event.key === 'Home' ? 1 : scale + change!); place(); preferred = scale; remember();
        return;
      }
      const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
      if (!step || !(event.target as Element).closest('.ds-drag-handle')) return;
      event.preventDefault();
      const box = d.getBoundingClientRect();
      wanted = { x: box.left + step[0]! * MARGIN, y: box.top + step[1]! * MARGIN }; place();
      const placed = d.getBoundingClientRect(); wanted = { x: placed.left, y: placed.top };
    };
    place(); focus();
    // The drawer opening, closing or being resized moves the floor the dialog keeps above.
    const resized = new ResizeObserver(() => { place(); focus(); }); resized.observe(d);
    for (const part of document.querySelectorAll(BOTTOM)) resized.observe(part);
    d.addEventListener('pointerdown', down);
    d.addEventListener('pointermove', move);
    d.addEventListener('pointerup', up);
    d.addEventListener('pointercancel', up);
    d.addEventListener('keydown', key);
    const reset = (event: MouseEvent) => { if (scaleKey && (event.target as Element).closest('.ds-dialog-resize')) { preferred = 1; place(); remember(); } };
    d.addEventListener('dblclick', reset);
    addEventListener('resize', place);
    return () => {
      resized.disconnect(); bars.disconnect(); removeEventListener('resize', place); cancelAnimationFrame(frame);
      for (const part of inert) part.inert = false;
      d.removeEventListener('pointerdown', down); d.removeEventListener('pointermove', move);
      d.removeEventListener('pointerup', up); d.removeEventListener('pointercancel', up); d.removeEventListener('keydown', key); d.removeEventListener('dblclick', reset);
    };
  }, []);
  return dialog;
}
