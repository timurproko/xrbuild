// Shared horizontal insertion geometry; callers retain their own drag visuals and persistence.
export function horizontalDropSlot(items, x) {
  if (!items.length) return null;
  const rects = items.map(item => item.getBoundingClientRect());
  if (x <= rects[0].left) return { tab: items[0], where: 'before' };
  for (let i = 0; i < items.length; i++) {
    const r = rects[i];
    if (x <= r.right) return { tab: items[i], where: x < r.left + r.width / 2 ? 'before' : 'after' };
    if (i + 1 < items.length && x < rects[i + 1].left) return { tab: items[i], where: 'after' };
  }
  return { tab: items.at(-1), where: 'after' };
}
export function unchangedHorizontalDrop(items, dragged, { tab, where }) {
  const at = items.indexOf(tab);
  return tab === dragged || items[where === 'before' ? at - 1 : at + 1] === dragged;
}
