// Drag-and-drop tab reordering for every ARIA tablist (text or icon tabs, any page). The order is remembered per
// page and tab strip in this browser and re-applied whenever the strip is rendered again. Tabs keep their ids,
// selection and handlers; only their position changes. Keyboard arrows follow the visible order.

import { horizontalDropSlot, unchangedHorizontalDrop } from './horizontal-drop.js';

const STORAGE_PREFIX = 'xrb.tabOrder.';
/**
 * A strip's identity: the same strip on every project (Run/Publish/Build) shares one order. A strip marked
 * `data-xrb-tabs-order-shared` (the console on every page) keeps one order for all pages.
 */
const stripKey = (list) => `${list.hasAttribute('data-xrb-tabs-order-shared') ? '*' : location.pathname}|${list.dataset.xrbTabsOrder ?? list.getAttribute('aria-label') ?? list.id ?? ''}`;
/** A tab's stable identity within its strip. */
const tabKey = (tab) => tab.dataset.surface ?? tab.dataset.view ?? tab.dataset.tab ?? (tab.id || tab.getAttribute('aria-controls') || tab.textContent.trim());
const tabsOf = (list) => Array.from(list.children).filter((child) => child.getAttribute?.('role') === 'tab');
/**
 * A tab marked `data-xrb-tab-pinned` keeps its place after the others: it is never dragged, moved or a
 * drop target, and the order saved for its strip names only the movable tabs.
 */
const pinned = (tab) => tab.hasAttribute('data-xrb-tab-pinned');
const movableOf = (list) => tabsOf(list).filter((tab) => !pinned(tab));
/** The selection underline follows its tab to the new place: re-announcing the selection makes the strip re-measure. */
const resyncSelection = (list) => { const selected = list.querySelector(':scope > [role="tab"][aria-selected="true"]'); selected?.setAttribute('aria-selected', 'true'); };

function readSaved(key) {
  try { const value = JSON.parse(localStorage.getItem(STORAGE_PREFIX + key) ?? 'null'); return Array.isArray(value) ? value : null; }
  catch { return null; }
}
const readOrder = (list) => readSaved(stripKey(list));
/** The order saved for the strip shared across pages under `id` (the console's tabs), hidden tabs included, or null. */
export const sharedTabOrder = (id) => readSaved(`*|${id}`);
/**
 * The saved order after the visible movable tabs took `visible`'s order: a tab not shown now (a section the platform hides)
 * keeps its saved place, and a tab saved for the first time joins at the end.
 */
export function mergedTabOrder(saved, visible) {
  const shown = new Set(visible), queue = [...visible];
  const order = [...new Set((Array.isArray(saved) ? saved : []).filter((key) => typeof key === 'string'))].map((key) => shown.has(key) ? queue.shift() : key);
  return [...order, ...queue];
}
function saveOrder(list) {
  const keys = movableOf(list).map(tabKey);
  // Settings has conditional tabs even when none of its tabs are pinned.
  const keepHidden = list.hasAttribute('data-xrb-keep-hidden-order') || tabsOf(list).some(pinned);
  const order = keepHidden ? mergedTabOrder(readOrder(list), keys) : keys;
  try { localStorage.setItem(STORAGE_PREFIX + stripKey(list), JSON.stringify(order)); } catch { /* storage unavailable: this view only */ }
}

/** Puts the strip's tabs in the saved order (unknown tabs keep their place after the known ones). Returns true if moved. */
export function applyTabOrder(list, order = readOrder(list)) {
  const tabs = movableOf(list);
  if (!order || tabs.length < 2) return false;
  const rank = (tab) => {
    const key = order.indexOf(tabKey(tab));
    const i = key < 0 && tab.dataset.legacyTab ? order.indexOf(tab.dataset.legacyTab) : key;
    return i < 0 ? order.length + tabs.indexOf(tab) : i;
  };
  const sorted = [...tabs].sort((a, b) => rank(a) - rank(b));
  if (sorted.every((tab, i) => tab === tabs[i])) return false;
  // Re-insert the tabs as one run where the first tab stood; other children (spacers, actions) keep their places.
  const focused = list.ownerDocument.activeElement;
  let at = tabs[0].previousSibling;
  for (const tab of sorted) {
    const next = at ? at.nextSibling : list.firstChild;
    if (tab !== next) list.insertBefore(tab, next);
    at = tab;
  }
  // Late contributions can restore a saved order while a person is using the strip.
  if (list.contains(focused) && list.ownerDocument.activeElement !== focused) focused.focus({ preventScroll: true });
  return true;
}

/**
 * Moves a movable tab to place `index` among its strip's movable tabs (the keyboard's Alt+Left/Right), as a drop does: the
 * order is saved and announced, focus and selection stay. Returns whether it moved.
 */
export function moveTab(tab, index) {
  const list = tab.parentElement, tabs = movableOf(list), from = tabs.indexOf(tab);
  if (from < 0 || index < 0 || index >= tabs.length || index === from) return false;
  const focused = document.activeElement;
  list.insertBefore(tab, index > from ? tabs[index].nextSibling : tabs[index]);
  if (list.contains(focused) && document.activeElement !== focused) focused.focus({ preventScroll: true });
  saveOrder(list);
  list.dispatchEvent(new CustomEvent('xrb-tabs-reordered', { bubbles: true, detail: { order: tabsOf(list).map(tabKey) } }));
  resyncSelection(list);
  return true;
}

/** Hosts own activation; navigation follows the current strip order, Alt+arrows only move the focused tab. */
export function navigateTab(event, tab) {
  const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
  if (!step && event.key !== 'Home' && event.key !== 'End') return null;
  event.preventDefault();
  const tabs = tabsOf(tab.parentElement), index = tabs.indexOf(tab);
  if (event.altKey) {
    if (step) moveTab(tab, index + step);
    return null;
  }
  if (!step) return event.key === 'Home' ? tabs[0] : tabs.at(-1);
  return tabs[(index + step + tabs.length) % tabs.length];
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
    for (const tab of tabsOf(list)) { const movable = !pinned(tab); if (tab.draggable !== movable) tab.draggable = movable; }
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
  const slotAt = (event) => horizontalDropSlot(movableOf(dragged.parentElement), event.clientX);
  /** Dropping right beside itself (or on itself) leaves the tab where it is. */
  const unchanged = (slot) => unchangedHorizontalDrop(movableOf(slot.tab.parentElement), dragged, slot);
  const start = (event) => {
    const tab = event.target.closest?.('[role="tab"]');
    if (tab && pinned(tab)) { event.preventDefault(); return; }
    if (!tab || !tab.parentElement?.matches('[role="tablist"]') || movableOf(tab.parentElement).length < 2) return;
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
    requestAnimationFrame(() => { if (dragged === tab) tab.classList.add('xrb-tab-dragging'); });
  };
  const end = () => { dragged?.classList.remove('xrb-tab-dragging'); dragged = null; clear(); };
  // A retired tab cannot bubble dragend to the root. A drop can also precede the mutation observer.
  const activeDrag = () => {
    if (dragged && (!dragged.isConnected || !dragged.parentElement?.matches('[role="tablist"]') || pinned(dragged))) end();
    return !!dragged;
  };
  // Entering any element must accept the drag too, or the cursor flashes "not allowed" between dragover events.
  const enter = (event) => {
    if (!activeDrag()) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  };
  const over = (event) => {
    if (!activeDrag()) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    const slot = slotAt(event);
    // No line where dropping would leave the tab in place: on itself, or in the gap right beside it.
    if (unchanged(slot)) clear(); else showLine(slot.tab, slot.where);
  };
  const drop = (event) => {
    if (!activeDrag()) return;
    event.preventDefault();
    event.stopPropagation();  // a tab drop belongs to its strip, never to another drop area under the pointer
    const slot = slotAt(event), { tab } = slot, list = tab.parentElement;
    if (!unchanged(slot)) {
      const focused = document.activeElement;
      list.insertBefore(dragged, slot.where === 'before' ? tab : tab.nextSibling);
      if (list.contains(focused) && document.activeElement !== focused) focused.focus({ preventScroll: true });
      saveOrder(list);
      list.dispatchEvent(new CustomEvent('xrb-tabs-reordered', { bubbles: true, detail: { order: tabsOf(list).map(tabKey) } }));
      resyncSelection(list);
    }
    end();
  };
  scan(root === document ? document.documentElement : root);
  const observer = new MutationObserver((records) => {
    activeDrag();
    for (const record of records) for (const node of record.addedNodes) scan(node);
  });
  observer.observe(root === document ? document.documentElement : root, { childList: true, subtree: true });
  // Capture phase: other drag areas on the page (sidebar sections, platform tabs) cannot swallow a tab drag.
  root.addEventListener('dragstart', start);
  root.addEventListener('dragenter', enter, true);
  root.addEventListener('dragover', over, true);
  root.addEventListener('drop', drop, true);
  root.addEventListener('dragend', end);
  return () => { observer.disconnect(); end(); root.removeEventListener('dragstart', start); root.removeEventListener('dragenter', enter, true); root.removeEventListener('dragover', over, true); root.removeEventListener('drop', drop, true); root.removeEventListener('dragend', end); };
}
