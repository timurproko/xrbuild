// Drag-and-drop tab reordering for every ARIA tablist (text or icon tabs, any page). The order is remembered per
// page and tab strip in this browser and re-applied whenever the strip is rendered again. Tabs keep their ids,
// selection and handlers; only their position changes. Keyboard arrows follow the visible order.

const STORAGE_PREFIX = 'xrb.tabOrder.';
/**
 * A strip's identity: the same strip on every project (Run/Publish/Build) shares one order. A strip marked
 * `data-xrb-tabs-order-shared` (the console on every page) keeps one order for all pages.
 */
const stripKey = (list) => `${list.hasAttribute('data-xrb-tabs-order-shared') ? '*' : location.pathname}|${list.dataset.xrbTabsOrder ?? list.getAttribute('aria-label') ?? list.id ?? ''}`;
/** A tab's stable identity within its strip. */
const tabKey = (tab) => tab.dataset.surface ?? tab.dataset.view ?? tab.dataset.tab ?? (tab.id || tab.getAttribute('aria-controls') || tab.textContent.trim());
const tabsOf = (list) => Array.from(list.children).filter((child) => child.getAttribute?.('role') === 'tab');
/** The selection underline follows its tab to the new place: re-announcing the selection makes the strip re-measure. */
const resyncSelection = (list) => { const selected = list.querySelector(':scope > [role="tab"][aria-selected="true"]'); selected?.setAttribute('aria-selected', 'true'); };

function readOrder(list) {
  try { const value = JSON.parse(localStorage.getItem(STORAGE_PREFIX + stripKey(list)) ?? 'null'); return Array.isArray(value) ? value : null; }
  catch { return null; }
}
function saveOrder(list) {
  try { localStorage.setItem(STORAGE_PREFIX + stripKey(list), JSON.stringify(tabsOf(list).map(tabKey))); } catch { /* storage unavailable: this view only */ }
}

/** Puts the strip's tabs in the saved order (unknown tabs keep their place after the known ones). Returns true if moved. */
export function applyTabOrder(list, order = readOrder(list)) {
  const tabs = tabsOf(list);
  if (!order || tabs.length < 2) return false;
  const rank = (tab) => { const i = order.indexOf(tabKey(tab)); return i < 0 ? order.length + tabs.indexOf(tab) : i; };
  const sorted = [...tabs].sort((a, b) => rank(a) - rank(b));
  if (sorted.every((tab, i) => tab === tabs[i])) return false;
  // Re-insert the tabs as one run where the first tab stood; other children (spacers, actions) keep their places.
  let at = tabs[0].previousSibling;
  for (const tab of sorted) { list.insertBefore(tab, at ? at.nextSibling : list.firstChild); at = tab; }
  return true;
}

export function installTabReorder(root = document) {
  let dragged = null;
  // One drop line, centred in the gap where the tab will land and half the tab text's height.
  const line = document.createElement('span');
  line.className = 'xrb-tab-drop-line';
  line.setAttribute('aria-hidden', 'true');
  const clear = () => line.remove();
  const showLine = (tab, where) => {
    const list = tab.parentElement, tabs = tabsOf(list), at = tabs.indexOf(tab);
    const neighbour = tabs[where === 'before' ? at - 1 : at + 1];
    const box = list.getBoundingClientRect(), r = tab.getBoundingClientRect(), n = neighbour?.getBoundingClientRect();
    const x = where === 'before' ? (n ? (n.right + r.left) / 2 : r.left - 6) : (n ? (r.right + n.left) / 2 : r.right + 6);
    const height = Math.max(8, Math.round(parseFloat(getComputedStyle(tab).fontSize) || 12));
    if (getComputedStyle(list).position === 'static') list.style.position = 'relative';
    line.style.left = `${x - box.left - 1}px`;
    line.style.top = `${r.top - box.top + (r.height - height) / 2}px`;
    line.style.height = `${height}px`;
    if (line.parentElement !== list) list.append(line);
  };
  const prepare = (list) => {
    for (const tab of tabsOf(list)) if (!tab.draggable) tab.draggable = true;
    if (applyTabOrder(list)) resyncSelection(list);
  };
  const scan = (node) => {
    if (!(node instanceof Element)) return;
    if (node.matches('[role="tablist"]')) prepare(node);
    node.querySelectorAll('[role="tablist"]').forEach(prepare);
    const parent = node.parentElement;
    if (node.getAttribute('role') === 'tab' && parent?.matches('[role="tablist"]')) prepare(parent);
  };
  /**
   * Where a drop lands, from the pointer's x alone: anywhere on the page counts, so dragging past the last tab
   * puts it last and past the first puts it first; there is no "not allowed" area while a tab is dragged.
   */
  const slotAt = (event) => {
    const tabs = tabsOf(dragged.parentElement), x = event.clientX;
    const rects = tabs.map((tab) => tab.getBoundingClientRect());
    if (x <= rects[0].left) return { tab: tabs[0], where: 'before' };
    for (let i = 0; i < tabs.length; i++) {
      const r = rects[i];
      if (x <= r.right) return { tab: tabs[i], where: x < r.left + r.width / 2 ? 'before' : 'after' };
      if (i + 1 < tabs.length && x < rects[i + 1].left) return { tab: tabs[i], where: 'after' };
    }
    return { tab: tabs.at(-1), where: 'after' };
  };
  /** Dropping right beside itself (or on itself) leaves the tab where it is. */
  const unchanged = ({ tab, where }) => {
    const tabs = tabsOf(tab.parentElement), at = tabs.indexOf(tab);
    return tab === dragged || tabs[where === 'before' ? at - 1 : at + 1] === dragged;
  };
  const start = (event) => {
    const tab = event.target.closest?.('[role="tab"]');
    if (!tab || !tab.parentElement?.matches('[role="tablist"]') || tabsOf(tab.parentElement).length < 2) return;
    dragged = tab;
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', tabKey(tab));
    // The pointer carries a small floating chip of the tab (its label or icon), not a snapshot of the strip.
    const ghost = document.createElement('div');
    ghost.className = 'xrb-tab-drag-ghost';
    for (const child of tab.childNodes) ghost.append(child.cloneNode(true));
    ghost.querySelectorAll('[id]').forEach((node) => node.removeAttribute('id'));
    // Rendered on screen at the pointer for the snapshot (an off-screen element is not always captured); removed at once.
    ghost.style.left = `${event.clientX}px`;
    ghost.style.top = `${event.clientY}px`;
    document.body.append(ghost);
    const box = ghost.getBoundingClientRect();
    event.dataTransfer.setDragImage?.(ghost, box.width / 2, box.height / 2);
    setTimeout(() => ghost.remove(), 0);
    requestAnimationFrame(() => tab.classList.add('xrb-tab-dragging'));
  };
  // Entering any element must accept the drag too, or the cursor flashes "not allowed" between dragover events.
  const enter = (event) => {
    if (!dragged) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  };
  const over = (event) => {
    if (!dragged) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    const slot = slotAt(event);
    // No line where dropping would leave the tab in place: on itself, or in the gap right beside it.
    if (unchanged(slot)) clear(); else showLine(slot.tab, slot.where);
  };
  const drop = (event) => {
    if (!dragged) return;
    event.preventDefault();
    event.stopPropagation();  // a tab drop belongs to its strip, never to another drop area under the pointer
    const slot = slotAt(event), { tab } = slot, list = tab.parentElement;
    if (!unchanged(slot)) {
      list.insertBefore(dragged, slot.where === 'before' ? tab : tab.nextSibling);
      saveOrder(list);
      list.dispatchEvent(new CustomEvent('xrb-tabs-reordered', { bubbles: true, detail: { order: tabsOf(list).map(tabKey) } }));
      resyncSelection(list);
    }
    clear();
  };
  const end = () => { dragged?.classList.remove('xrb-tab-dragging'); dragged = null; clear(); };
  scan(root === document ? document.documentElement : root);
  const observer = new MutationObserver((records) => { for (const record of records) for (const node of record.addedNodes) scan(node); });
  observer.observe(root === document ? document.documentElement : root, { childList: true, subtree: true });
  // Capture phase: other drag areas on the page (sidebar sections, platform tabs) cannot swallow a tab drag.
  root.addEventListener('dragstart', start);
  root.addEventListener('dragenter', enter, true);
  root.addEventListener('dragover', over, true);
  root.addEventListener('drop', drop, true);
  root.addEventListener('dragend', end);
  return () => { observer.disconnect(); root.removeEventListener('dragstart', start); root.removeEventListener('dragenter', enter, true); root.removeEventListener('dragover', over, true); root.removeEventListener('drop', drop, true); root.removeEventListener('dragend', end); };
}
