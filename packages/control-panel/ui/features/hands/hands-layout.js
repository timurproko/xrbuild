// Hands page layout: a draggable split between the viewer and the side panel, and a "more" menu for tabs that do not fit.
import { updateHandsPage } from '../../state/hands-page-store.ts';

import { mountRightPanelSplitter } from './right-panel-splitter.js';

/** Restores the saved side-panel width before the first paint and makes the split draggable. */
export function mountPanelSplitter(workspace, splitter) {
  return mountRightPanelSplitter(workspace, splitter, { key: 'xrb.hands.panelWidth', property: '--hands-panel-w', panel: '.hands-panel', resizingClass: 'hands-resizing' });
}

/**
 * Prefer labels, then compact icons, and only then overflow; the selected tab stays visible. The bar is the one
 * `HandsTabs` draws (features/hands/tabs.tsx), with its icons, labels and "more tabs" control; this decides what fits and
 * hands the tabs that do not to that control's menu.
 */
export function mountTabOverflow(bar) {
  const more = bar.querySelector(':scope > .hands-tab-more');
  const button = more.querySelector('button'), menu = more.querySelector('[role="menu"]');
  const tabs = () => [...bar.querySelectorAll(':scope > [role="tab"]')];
  const close = () => { menu.hidden = true; button.setAttribute('aria-expanded', 'false'); };
  let shownItems = '[]';
  const publish = items => { const next = JSON.stringify(items); if (next !== shownItems) { shownItems = next; updateHandsPage({ overflow: items }); } };
  const layout = () => {
    const all = tabs();
    for (const tab of all) { tab.hidden = false; delete tab.dataset.tooltip; }
    more.hidden = true; delete bar.dataset.iconTabs;
    const actions = [...bar.querySelectorAll(':scope > .hands-tab-action:not([hidden])')];
    const gap = () => parseFloat(getComputedStyle(bar).columnGap) || 0;
    const outerWidth = element => { const style = getComputedStyle(element); return element.getBoundingClientRect().width + (parseFloat(style.marginLeft)||0) + (parseFloat(style.marginRight)||0); };
    const room = () => { const style = getComputedStyle(bar); return bar.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - actions.reduce((sum, el) => sum + outerWidth(el), 0) - gap() * actions.length; };
    const width = list => list.reduce((sum, tab) => sum + outerWidth(tab), 0) + gap() * Math.max(0, list.length - 1);
    if (width(all) <= room()) { close(); publish([]); return; }
    bar.dataset.iconTabs = '';
    for (const tab of all) tab.dataset.tooltip = tab.dataset.tabLabel;
    if (width(all) <= room()) { close(); publish([]); return; }
    more.hidden = false;
    const moreWidth = more.getBoundingClientRect().width + gap();
    const shown = [...all];
    // Drop tabs from the end, never the selected one, until the rest and the menu button fit.
    for (let i = all.length - 1; i >= 0 && width(shown) + moreWidth > room(); i--) {
      if (all[i].getAttribute('aria-selected') === 'true') continue;
      all[i].hidden = true; shown.splice(shown.indexOf(all[i]), 1);
    }
    publish(all.filter(tab => tab.hidden).map(tab => ({ key: tab.dataset.tab, label: tab.dataset.tabLabel })));
  };
  // Selecting a tab or showing another tab's action changes what fits.
  // Layout itself toggles tab visibility, so only selection and tab-action changes trigger it.
  // An action (the preset menu) is added and filled after this mount; its arrival and its size change what fits too.
  const sizes = new ResizeObserver(() => layout());
  const watchActions = () => { for (const action of bar.querySelectorAll(':scope > .hands-tab-action')) sizes.observe(action); };
  new MutationObserver(records => {
    if (records.some(r => r.type === 'childList' && r.target === bar)) watchActions();
    if (records.some(r => (r.type === 'childList' && r.target === bar) || r.attributeName === 'aria-selected' || r.target.classList?.contains('hands-tab-action'))) requestAnimationFrame(layout);
  }).observe(bar, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-selected', 'hidden'] });
  sizes.observe(bar); watchActions();
  document.fonts?.ready.then(layout);
  layout();
}
