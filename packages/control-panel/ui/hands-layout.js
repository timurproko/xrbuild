// Hands page layout: a draggable split between the viewer and the side panel, and a "more" menu for tabs that do not fit.
import { iconSvg, openFloating, positionFloating } from './design-system.js';
import { menuKeyboard } from './navigation.js';

import { mountRightPanelSplitter } from './right-panel-splitter.js';

/** Restores the saved side-panel width before the first paint and makes the split draggable. */
export function mountPanelSplitter(workspace, splitter) {
  return mountRightPanelSplitter(workspace, splitter, { key: 'xrb.hands.panelWidth', property: '--hands-panel-w', panel: '.hands-panel', resizingClass: 'hands-resizing' });
}

/** Prefer labels, then compact icons, and only then overflow; the selected tab stays visible. */
export function mountTabOverflow(bar) {
  const more = document.createElement('span');
  more.className = 'hands-tab-more'; more.hidden = true;
  more.innerHTML = `<button type="button" class="xrb-icon-button" aria-label="More tabs" aria-haspopup="menu" aria-expanded="false" data-no-tooltip>${iconSvg('more')}</button>
    <div class="menu xrb-menu" role="menu" aria-label="More tabs" hidden></div>`;
  const button = more.querySelector('button'), menu = more.querySelector('[role="menu"]');
  const firstAction = bar.querySelector('.hands-tab-action');
  bar.insertBefore(more, firstAction);
  const tabs = () => [...bar.querySelectorAll(':scope > [role="tab"]')];
  const tabIcons = { setup: 'settings', geometry: 'transform', appearance: 'eye', post: 'layers', log: 'terminal' };
  for (const tab of tabs()) {
    const label = tab.textContent.trim(), text = document.createElement('span'), icon = document.createElement('span');
    tab.setAttribute('aria-label', label); tab.dataset.tabLabel = label;
    text.className = 'xrb-tab-label'; text.textContent = label;
    icon.className = 'xrb-tab-icon'; icon.innerHTML = iconSvg(tabIcons[tab.dataset.tab] ?? 'settings');
    tab.replaceChildren(icon, text);
  }
  const close = (focus = false) => { menu.hidden = true; button.setAttribute('aria-expanded', 'false'); if (focus) button.focus(); };
  const layout = () => {
    const all = tabs();
    for (const tab of all) { tab.hidden = false; delete tab.dataset.tooltip; }
    more.hidden = true; delete bar.dataset.iconTabs;
    const actions = [...bar.querySelectorAll(':scope > .hands-tab-action:not([hidden])')];
    const gap = () => parseFloat(getComputedStyle(bar).columnGap) || 0;
    const outerWidth = element => { const style = getComputedStyle(element); return element.getBoundingClientRect().width + (parseFloat(style.marginLeft)||0) + (parseFloat(style.marginRight)||0); };
    const room = () => { const style = getComputedStyle(bar); return bar.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - actions.reduce((sum, el) => sum + outerWidth(el), 0) - gap() * actions.length; };
    const width = list => list.reduce((sum, tab) => sum + outerWidth(tab), 0) + gap() * Math.max(0, list.length - 1);
    if (width(all) <= room()) { close(); return; }
    bar.dataset.iconTabs = '';
    for (const tab of all) tab.dataset.tooltip = tab.dataset.tabLabel;
    if (width(all) <= room()) { close(); return; }
    more.hidden = false;
    const moreWidth = more.getBoundingClientRect().width + gap();
    const shown = [...all];
    // Drop tabs from the end, never the selected one, until the rest and the menu button fit.
    for (let i = all.length - 1; i >= 0 && width(shown) + moreWidth > room(); i--) {
      if (all[i].getAttribute('aria-selected') === 'true') continue;
      all[i].hidden = true; shown.splice(shown.indexOf(all[i]), 1);
    }
    menu.replaceChildren(...all.filter(tab => tab.hidden).map(tab => {
      const item = document.createElement('button');
      item.type = 'button'; item.role = 'menuitem'; item.textContent = tab.dataset.tabLabel;
      item.addEventListener('click', () => { close(); tab.hidden = false; tab.click(); tab.focus(); });
      return item;
    }));
  };
  button.addEventListener('click', () => {
    if (!menu.hidden) { close(); return; }
    button.setAttribute('aria-expanded', 'true'); openFloating(menu, { anchor: button, align: 'end' });
  });
  menu.addEventListener('keydown', event => menuKeyboard(event, menu, () => close(true)));
  document.addEventListener('pointerdown', event => { if (!menu.hidden && !more.contains(event.target)) close(); }, true);
  document.addEventListener('scroll', () => { if (!menu.hidden) positionFloating(menu, { anchor: button, align: 'end' }); }, { capture: true });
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
