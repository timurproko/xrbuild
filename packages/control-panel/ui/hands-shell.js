import { enhanceSelects, installDropdowns, installTabs, installIcons, installTooltips, installWorkspaceLayout, installOverlayScrollbars, installRanges, iconSvg } from './design-system.js';
import { installFullscreenScreenMenu } from './fullscreen-screens.js';
import { openViewWindow } from './hands-view-window.js';

const TEXT_FIELD = 'input:not([type="checkbox"], [type="radio"], [type="range"], [type="color"], [type="button"], [type="submit"], [type="reset"], [type="file"], [type="image"], [type="hidden"]), textarea, select, [contenteditable]:not([contenteditable="false"])';

/** Shell mounts once: changing tabs never remounts or discards either settings form. */
export function mountHandsShell(view) {
  const events = new AbortController(), signal = events.signal;
  const disposers = [installWorkspaceLayout(document), installOverlayScrollbars(document), installRanges(document), enhanceSelects(), installDropdowns(), installTabs(), installIcons(), installTooltips()];
  for (const list of document.querySelectorAll('[role="tablist"]')) {
    if (list.classList.contains('hands-adjustment-tabs')) continue; // The adjustment editor owns these tabs.
    const tabs = [...list.querySelectorAll('[role="tab"]')];
    const select = tab => {
      for (const item of tabs) {
        const active = item === tab;
        item.setAttribute('aria-selected', String(active)); item.tabIndex = active ? 0 : -1;
        document.getElementById(item.getAttribute('aria-controls')).hidden = !active;
      }
    };
    list.addEventListener('click', event => { const tab = event.target.closest('[role="tab"]'); if (tabs.includes(tab)) select(tab); }, { signal });
    list.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      const index = tabs.indexOf(document.activeElement); if (index < 0) return;
      event.preventDefault();
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
      select(tabs[next]); tabs[next].focus();
    }, { signal });
  }
  document.getElementById('hands-view-reset').addEventListener('click', () => view?.resetView(), { signal });
  document.getElementById('hands-view-options').addEventListener('change', event => view?.setViewOptions(JSON.parse(event.target.value)), { signal });
  // Fullscreen holds the whole workspace (view, splitter and side panel), so the side panel can open beside the view
  // with its menus, which attach inside the fullscreen element; it starts hidden on every entry.
  const workspace = document.getElementById('hands-workspace'), viewport = document.getElementById('hands-viewport'), button = document.getElementById('hands-fullscreen');
  const sidebarToggle = document.getElementById('hands-sidebar-toggle');
  // The open side panel floats over the view's right edge, above the Display card's corner. A panel tall enough to
  // reach the card would cover it, so the card then sits left of the panel, on the same bottom line. Whether it reaches
  // is judged from where the card's corner would be (the view and the card's height), never from where the card is
  // now, so moving the card cannot change the answer.
  const panel = document.getElementById('hands-panel'), displayCard = document.getElementById('hands-display');
  const placeDisplay = () => {
    let right = '';
    if (document.fullscreenElement === workspace && workspace.hasAttribute('data-sidebar-open') && panel.getClientRects().length > 0) {
      const view = viewport.getBoundingClientRect(), side = panel.getBoundingClientRect(), gap = parseFloat(getComputedStyle(displayCard).bottom) || 0;
      if (side.bottom + gap > view.bottom - gap - displayCard.offsetHeight) right = `${Math.round(view.right - side.left + gap)}px`;
    }
    if (displayCard.style.right !== right) displayCard.style.right = right;
  };
  // The panel's height follows its tab and cards, the card's its fold, the view's the screen.
  const placement = new ResizeObserver(placeDisplay);
  for (const element of [viewport, panel, displayCard]) placement.observe(element);
  signal.addEventListener('abort', () => placement.disconnect());
  const showSidebar = open => {
    workspace.toggleAttribute('data-sidebar-open', open);
    sidebarToggle.innerHTML = iconSvg(open ? 'sidebar-open' : 'sidebar');
    sidebarToggle.setAttribute('aria-label', open ? 'Hide sidebar' : 'Show sidebar');
    sidebarToggle.setAttribute('aria-expanded', String(open));
    placeDisplay();
  };
  sidebarToggle.addEventListener('click', () => showSidebar(!workspace.hasAttribute('data-sidebar-open')), { signal });
  let controlHome = null, wasActive = false;
  const sync = () => {
    const active = document.fullscreenElement === workspace, detached = !!away;
    if (active !== wasActive) { wasActive = active; showSidebar(false); }
    sidebarToggle.hidden = !active;
    // The whole run control (Start/Stop, Pause and status in one pill) moves into the fullscreen viewport and back.
    const control = document.querySelector('.hands-header-run'), slot = viewport.querySelector('.hands-view-run');
    if (control && slot) {
      controlHome ??= { parent: control.parentElement, next: control.nextSibling };
      if (active) slot.append(control); else if (control.parentElement !== controlHome.parent) controlHome.parent.insertBefore(control, controlHome.next);
    }
    const stats = document.getElementById('hands-stats'), statsSlot = viewport.querySelector('.hands-view-stats'), bar = document.querySelector('.xrb-app-bar');
    if (stats && statsSlot && bar) { if (active) statsSlot.append(stats); else if (stats.parentElement !== bar) bar.append(stats); }
    button.innerHTML = iconSvg(active || detached ? 'exit-fullscreen' : 'fullscreen');
    button.setAttribute('aria-label', detached ? 'Bring the view back' : active ? 'Exit fullscreen' : 'Enter fullscreen');
  };
  const report = work => void work.catch(error => { const output = document.getElementById('hands-view-error'); output.textContent = error.message; output.hidden = false; });
  // Left click opens on the chosen display (the primary one by default); right click picks another connected display.
  // "Keep panel here" shows only the view, in its own window on that display, and leaves this page where it is.
  let away = null;
  const enter = (screen, { keepPanel = false } = {}) => {
    away?.close();
    if (!keepPanel) { report(screen ? workspace.requestFullscreen({ screen }) : workspace.requestFullscreen()); return; }
    try { away = openViewWindow({ screen, canvas: document.getElementById('hands-canvas'), viewport, view, onClose: () => { away = null; sync(); } }); sync(); }
    catch (error) { report(Promise.reject(error)); }
  };
  const screens = installFullscreenScreenMenu(button, { enter, signal, keepPanel: 'Only the 3D view', autoFullscreen: view?.autoFullscreen ?? null });
  button.addEventListener('click', () => {
    if (away) away.close();
    else if (document.fullscreenElement === workspace) report(document.exitFullscreen());
    else enter(screens.target(), { keepPanel: screens.keepPanel });
  }, { signal });
  signal.addEventListener('abort', () => away?.close());
  document.addEventListener('fullscreenchange', sync, { signal }); sync();
  // Idle fades the view's controls and the open side panel together (hands.css keys both on the view's data-idle).
  // Input anywhere in the fullscreen workspace wakes them, as the panel and the menus it opens live there too.
  // Only shown elements count: a menu left open inside a hidden panel must not hold the controls forever. A checkbox,
  // switch or slider keeps focus after a click, so only a text-entry field holds them while focused.
  let idleTimer = 0;
  const shown = selector => [...workspace.querySelectorAll(selector)].some(element => element.getClientRects().length > 0);
  const typing = () => { const field = document.activeElement; return !!field && workspace.contains(field) && field.matches(TEXT_FIELD) && field.getClientRects().length > 0; };
  const busy = () => shown('[aria-haspopup][aria-expanded="true"], .menu:not([hidden])') || typing()
    || !!workspace.querySelector('.hands-view-tools:hover, .hands-display-widget:hover, .hands-view-run:hover, .hands-panel:hover');
  const wake = () => {
    viewport.removeAttribute('data-idle'); clearTimeout(idleTimer);
    if (document.fullscreenElement !== workspace) return;
    const sleep = () => { if (busy()) { idleTimer = setTimeout(sleep, 2500); return; } viewport.setAttribute('data-idle', ''); };
    idleTimer = setTimeout(sleep, 2500);
  };
  for (const type of ['pointermove', 'pointerdown', 'wheel', 'keydown']) workspace.addEventListener(type, wake, { signal, passive: true });
  document.addEventListener('fullscreenchange', wake, { signal });
  signal.addEventListener('abort', () => clearTimeout(idleTimer));
  return () => { events.abort(); disposers.reverse().forEach(dispose => dispose?.()); };
}
