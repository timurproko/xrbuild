// Shared right-hand panel resizing for tool workspaces. Each consumer owns its CSS property and storage key.
export function mountRightPanelSplitter(workspace, splitter, { key, property, panel, min = null, resizingClass = 'panel-resizing' }) {
  const styles = getComputedStyle(workspace);
  min ??= parseFloat(styles.getPropertyValue('--xrb-sidebar-min')) || 270;
  const defaultWidth = parseFloat(styles.getPropertyValue('--xrb-tool-sidebar-w')) || 340;
  const read = () => { try { return Number(localStorage.getItem(key)); } catch { return 0; } };
  const store = value => { try { localStorage.setItem(key, String(value)); } catch {} };
  const width = () => workspace.querySelector(panel).getBoundingClientRect().width;
  const apply = (value, save = false) => {
    const stacked = getComputedStyle(workspace).gridTemplateColumns.trim().split(/\s+/).length === 1;
    const max = Math.max(min, Math.round(workspace.clientWidth * .6), stacked ? value : 0);
    const next = Math.round(Math.min(max, Math.max(min, value)));
    workspace.style.setProperty(property, `${next}px`);
    splitter.setAttribute('aria-valuemin', String(min));
    splitter.setAttribute('aria-valuemax', String(max));
    splitter.setAttribute('aria-valuenow', String(next));
    if (save) store(next);
    return next;
  };
  const saved = read();
  apply(Number.isFinite(saved) && saved > 0 ? saved : defaultWidth);
  let finishDrag = null;
  const down = event => {
    if (event.button !== 0) return;
    event.preventDefault(); splitter.setPointerCapture(event.pointerId);
    const startX = event.clientX, startWidth = width();
    document.body.classList.add(resizingClass);
    const move = e => apply(startWidth - (e.clientX - startX));
    const end = e => {
      splitter.removeEventListener('pointermove', move); splitter.removeEventListener('pointerup', end); splitter.removeEventListener('pointercancel', end);
      document.body.classList.remove(resizingClass); finishDrag = null;
      if (e) apply(startWidth - (e.clientX - startX), true);
    };
    finishDrag = () => end(null);
    splitter.addEventListener('pointermove', move); splitter.addEventListener('pointerup', end); splitter.addEventListener('pointercancel', end);
  };
  const keyed = event => {
    const step = event.shiftKey ? 64 : 16;
    if (event.key === 'ArrowLeft') { event.preventDefault(); apply(width() + step, true); }
    else if (event.key === 'ArrowRight') { event.preventDefault(); apply(width() - step, true); }
  };
  const reset = () => {
    workspace.style.removeProperty(property);
    try { localStorage.removeItem(key); } catch {}
    apply(defaultWidth);
  };
  const resize = () => { const current = Number(splitter.getAttribute('aria-valuenow')); if (current) apply(current); };
  splitter.addEventListener('pointerdown', down); splitter.addEventListener('keydown', keyed); splitter.addEventListener('dblclick', reset);
  addEventListener('resize', resize);
  return () => {
    finishDrag?.(); splitter.removeEventListener('pointerdown', down); splitter.removeEventListener('keydown', keyed); splitter.removeEventListener('dblclick', reset);
    removeEventListener('resize', resize);
  };
}
