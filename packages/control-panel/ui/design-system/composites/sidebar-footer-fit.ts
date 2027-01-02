/**
 * Pins the "+ New project" footer under the list while the list's tallest row and heading fit above it, and moves the
 * button into the list's end otherwise. `update` picks up changes to the rows without moving the button unless it
 * needs to move. `dispose` restores the React-owned structure before unmounting.
 */
export function fitProjectFooter(nav: HTMLElement, list: HTMLElement, footer: HTMLElement) {
  const button = footer.firstElementChild as HTMLElement;
  const gauge = document.createElement('span');
  gauge.className = 'project-sidebar-cap';
  gauge.setAttribute('aria-hidden', 'true');
  nav.append(gauge);
  let measured = new Set<Element>();
  const tallest = (elements: Element[]) => elements.reduce((height, element) => Math.max(height, element.getBoundingClientRect().height), 0);
  const fit = () => {
    const rows = [...list.querySelectorAll('.proj, .ds-sidebar-list-empty, .unregistered')];
    const headings = [...list.querySelectorAll('.ds-sidebar-list-label')];
    const next = new Set([...rows, ...headings]);
    for (const element of measured) if (!next.has(element)) observer.unobserve(element);
    for (const element of next) if (!measured.has(element)) observer.observe(element);
    measured = next;
    // The gauge measures the pinned height cap even when the sidebar is in normal page flow.
    const style = getComputedStyle(nav);
    const layout = list.getBoundingClientRect().top - nav.getBoundingClientRect().top
      + parseFloat(style.borderBottomWidth) + parseFloat(style.getPropertyValue('--card-inline'));
    const gap = list.lastElementChild?.matches('.ds-sidebar-list-empty') ? '--ds-space-stack' : '--ds-card-gap';
    const available = gauge.getBoundingClientRect().height - layout - parseFloat(style.getPropertyValue(gap)) - button.getBoundingClientRect().height;
    const pin = available >= tallest(rows) + tallest(headings);
    if (pin ? footer.isConnected : list.lastElementChild === button) return;
    const focused = document.activeElement === button;
    nav.toggleAttribute('data-project-footer-inline', !pin);
    if (pin) { list.after(footer); footer.append(button); }
    else { list.append(button); footer.remove(); }
    if (focused) {
      if (document.activeElement !== button) button.focus({ preventScroll: true });
      if (!pin) button.scrollIntoView({ block: 'nearest' });
    }
  };
  let frame: number | null = null;
  const observer = new ResizeObserver(() => {
    // Moving the footer resizes observed elements, so fit outside ResizeObserver delivery.
    if (frame !== null) return;
    frame = requestAnimationFrame(() => { frame = null; fit(); });
  });
  for (const element of [nav, gauge, button]) observer.observe(element);
  fit();
  return {
    update: fit,
    dispose() {
      observer.disconnect();
      if (frame !== null) cancelAnimationFrame(frame);
      if (footer.parentElement !== nav) { footer.append(button); list.after(footer); }
      gauge.remove();
      nav.removeAttribute('data-project-footer-inline');
    },
  };
}
