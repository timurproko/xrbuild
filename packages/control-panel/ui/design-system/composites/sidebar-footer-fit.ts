/**
 * Pins the "+ New project" footer under the list while the list's tallest row and heading fit above it, and moves the
 * button into the list's end otherwise. Returns a cleanup that puts the footer back under its original parent, which
 * React needs to find it there when it unmounts.
 */
export function fitProjectFooter(nav: HTMLElement, list: HTMLElement, footer: HTMLElement): () => void {
  const button = footer.firstElementChild as HTMLElement;
  const gauge = document.createElement('span');
  gauge.className = 'project-sidebar-cap';
  gauge.setAttribute('aria-hidden', 'true');
  nav.append(gauge);
  const rows = [...list.querySelectorAll('.proj, .xrb-sidebar-list-empty, .unregistered')];
  const headings = [...list.querySelectorAll('.xrb-sidebar-list-label')];
  const tallest = (elements: Element[]) => elements.reduce((height, element) => Math.max(height, element.getBoundingClientRect().height), 0);
  const fit = () => {
    // The gauge measures the pinned height cap even when the sidebar is in normal page flow.
    const style = getComputedStyle(nav);
    const layout = list.getBoundingClientRect().top - nav.getBoundingClientRect().top
      + parseFloat(style.borderBottomWidth) + parseFloat(style.getPropertyValue('--card-inline'));
    const available = gauge.getBoundingClientRect().height - layout - button.getBoundingClientRect().height;
    const pin = available >= tallest(rows) + tallest(headings);
    if (pin === footer.isConnected) return;
    const focused = document.activeElement === button;
    nav.toggleAttribute('data-project-footer-inline', !pin);
    if (pin) { list.after(footer); footer.append(button); }
    else { list.append(button); footer.remove(); }
    if (focused) {
      if (document.activeElement !== button) button.focus({ preventScroll: true });
      if (!pin) button.scrollIntoView({ block: 'nearest' });
    }
  };
  fit();
  let frame: number | null = null;
  const observer = new ResizeObserver(() => {
    // Moving the footer resizes observed elements, so fit outside ResizeObserver delivery.
    if (frame !== null) return;
    frame = requestAnimationFrame(() => { frame = null; fit(); });
  });
  for (const element of [nav, gauge, button, ...rows, ...headings]) observer.observe(element);
  return () => {
    observer.disconnect();
    if (frame !== null) cancelAnimationFrame(frame);
    if (footer.parentElement !== nav) { footer.append(button); nav.append(footer); }
    gauge.remove();
    nav.removeAttribute('data-project-footer-inline');
  };
}
