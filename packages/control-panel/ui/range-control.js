// Shared native-range enhancement. Values, bounds, keyboard and disabled semantics stay native.
const controls = new WeakMap();
export function enhanceRange(input) {
  if (!input?.matches?.('input[type="range"]') || controls.has(input)) return () => {};
  const hadClass = input.classList.contains('xrb-range'), progress = input.style.getPropertyValue('--range-progress');
  input.classList.add('xrb-range');
  const sync = () => {
    const min = input.min === '' ? 0 : Number(input.min), max = input.max === '' ? 100 : Number(input.max), value = Number(input.value);
    const fraction = Number.isFinite(value) && max > min ? Math.max(0, Math.min(1, (value - min) / (max - min))) : 0;
    const fill = input.hasAttribute('data-xrb-range-fill') && !input.classList.contains('xrb-hue') ? `${fraction * 100}%` : '0%';
    if (input.style.getPropertyValue('--range-progress') !== fill) input.style.setProperty('--range-progress', fill);
  };
  input.addEventListener('input', sync); input.addEventListener('change', sync); sync();
  const dispose = () => {
    input.removeEventListener('input', sync); input.removeEventListener('change', sync); controls.delete(input);
    if (!hadClass) input.classList.remove('xrb-range');
    if (progress) input.style.setProperty('--range-progress', progress); else input.style.removeProperty('--range-progress');
  };
  controls.set(input, { sync, dispose }); return dispose;
}
export function refreshRange(input) { controls.get(input)?.sync(); }
/** Covers initial/dynamic/plugin ranges and programmatic value updates, with one removable page loop. */
export function installRanges(root = document) {
  const entries = new Map(), doc = root.ownerDocument ?? root, view = doc.defaultView;
  let live = true, frame = null;
  const apply = node => {
    const inputs = [...(node.querySelectorAll?.('input[type="range"]') ?? [])];
    if (node.matches?.('input[type="range"]')) inputs.unshift(node);
    for (const input of inputs) if (!entries.has(input)) entries.set(input, enhanceRange(input));
  };
  apply(root);
  const observer = new MutationObserver(records => { for (const record of records) for (const node of record.addedNodes) if (node.nodeType === 1) apply(node); });
  observer.observe(root === doc ? doc.documentElement : root, { childList: true, subtree: true });
  const tick = () => {
    if (!live) return;
    for (const [input, dispose] of entries) { if (!root.contains(input)) { dispose(); entries.delete(input); } else refreshRange(input); }
    frame = view.requestAnimationFrame(tick);
  };
  frame = view.requestAnimationFrame(tick);
  return () => { live = false; view.cancelAnimationFrame(frame); observer.disconnect(); for (const dispose of entries.values()) dispose(); entries.clear(); };
}
