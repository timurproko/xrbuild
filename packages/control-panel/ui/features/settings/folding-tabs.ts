// What the Runtime and Application cards share when they fold: expanded, every section shows under its own heading;
// folded, one section shows and its tabs sit on the card's header row. The fold, the selected tab and the tabs' dragged
// order are remembered in this browser, each card under its own keys.
import { useLayoutEffect, useReducer, useRef } from 'react';
import { flushSync } from 'react-dom';
import { settingsTabSelection } from '../../shared/models/run-model.ts';
import { readStored, useStoredFlag, useStoredValue, writeStored } from '../../shared/storage.ts';

export interface FoldingTabsOptions {
  /** Where the selected tab and the fold ('1' folded; anything else, or nothing, expanded) are kept. */
  tabKey: string;
  collapsedKey: string;
  /** The tab strip's accessible name: tab-reorder.js keeps the dragged order under it. */
  stripLabel: string;
  /** The tab strip's class: its reorder events redraw this card alone. */
  stripClass: string;
  /** The sections shown now, in their default order. */
  shown: string[];
  /** The saved order read in today's terms; it is saved again when it reads differently. */
  order(saved: unknown): string[];
  /** The tab to select when the stored one is gone, where an older version stored another name for it. */
  renamed?(stored: string | null): string | undefined;
  /** The element the card is drawn in; reorder events bubble to it. */
  host: HTMLElement;
  /** Runs `render` between measuring `card`'s height and easing it to its new one. */
  animateHeights(render: () => void, card?: HTMLElement): void;
}

function revealTabs(strip: HTMLElement): Animation | undefined {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const tabs = [...strip.querySelectorAll<HTMLElement>(':scope > [role="tab"]')];
  const [, next] = tabs, last = tabs.at(-1);
  if (!next || !last) return;
  const row = strip.getBoundingClientRect();
  if (!row.width) return;

  // The leading tab already supplied the expanded title, so keep its label visible during the reveal.
  const start = Math.max(row.left, next.getBoundingClientRect().left);
  // Stop the wipe just past the last tab's status dot, not at the end of the empty header space.
  const end = Math.min(row.right, last.getBoundingClientRect().right + 8);
  if (start >= end) return;
  const clip = (edge: number) => `inset(0 ${100 * (row.right - edge) / row.width}% 0 0)`;
  return strip.animate([{ clipPath: clip(start) }, { clipPath: clip(end) }],
    { duration: 180, easing: 'ease-out', fill: 'backwards' });
}

/**
 * The fold, the shown sections in their saved order and the selected one, with what selects a tab and what folds the card.
 * A section not in the saved order joins after the saved ones, in its default place.
 */
export function useFoldingTabs(o: FoldingTabsOptions) {
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const reveal = useRef<Animation | undefined>(undefined);
  const [collapsed, setCollapsed] = useStoredFlag(o.collapsedKey);
  const [stored, selectStored] = useStoredValue(o.tabKey);
  const orderKey = `xrb.tabOrder.${location.pathname}|${o.stripLabel}`;
  let saved: unknown = null;
  try { saved = JSON.parse(readStored(orderKey) ?? 'null'); } catch { /* unreadable: the default order */ }
  const order = o.order(saved);
  if (JSON.stringify(order) !== JSON.stringify(saved)) writeStored(orderKey, JSON.stringify(order));
  const rank = (key: string) => { const at = order.indexOf(key); return at < 0 ? order.length : at; };
  const ordered = [...o.shown].sort((a, b) => rank(a) - rank(b));
  const fallback = o.renamed?.(stored);
  const selection = settingsTabSelection(ordered, fallback ?? stored);
  const remember = selection.remember ?? (fallback && selection.active);

  useLayoutEffect(() => {
    if (remember) writeStored(o.tabKey, remember);
  });
  // Dragging a tab (or Alt+Arrow) has moved it already and saved the order; the sections follow it.
  useLayoutEffect(() => {
    const moved = (event: Event) => { if ((event.target as Element).matches(`.${o.stripClass}`)) redraw(); };
    o.host.addEventListener('ds-tabs-reordered', moved);
    return () => o.host.removeEventListener('ds-tabs-reordered', moved);
  }, [o.host, o.stripClass]);

  useLayoutEffect(() => () => reveal.current?.cancel(), []);

  return {
    collapsed, ordered, active: selection.active,
    select: selectStored,
    toggle() {
      reveal.current?.cancel();
      // The card itself eases and the cards below follow its edge, as on a tab switch; easing only the column around it
      // would leave the card snapping inside.
      const card = o.host.querySelector(`.${o.stripClass}`)?.closest<HTMLElement>('.card') ?? undefined;
      o.animateHeights(() => flushSync(() => setCollapsed(!collapsed)), card);
      const strip = !collapsed && o.host.querySelector<HTMLElement>(`.${o.stripClass}`);
      reveal.current = strip ? revealTabs(strip) : undefined;
    },
  };
}
