import { enhanceSelects, installDropdowns, installTabs, installIcons, installTooltips, installWorkspaceLayout, installOverlayScrollbars, installRanges, iconSvg } from './design-system.js';
import { installFullscreenScreenMenu } from './fullscreen-screens.js';
import { openViewWindow } from './hands-view-window.js';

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
  const showSidebar = open => {
    workspace.toggleAttribute('data-sidebar-open', open);
    sidebarToggle.innerHTML = iconSvg(open ? 'sidebar-open' : 'sidebar');
    sidebarToggle.setAttribute('aria-label', open ? 'Hide sidebar' : 'Show sidebar');
    sidebarToggle.setAttribute('aria-expanded', String(open));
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
  let idleTimer = 0;
  const busy = () => viewport.querySelector('.dropdown-btn[aria-expanded="true"]') || viewport.querySelector('.hands-view-tools:hover, .hands-display-widget:hover, .hands-view-run:hover');
  const wake = () => {
    viewport.removeAttribute('data-idle'); clearTimeout(idleTimer);
    if (document.fullscreenElement !== workspace) return;
    const sleep = () => { if (busy()) { idleTimer = setTimeout(sleep, 2500); return; } viewport.setAttribute('data-idle', ''); };
    idleTimer = setTimeout(sleep, 2500);
  };
  for (const type of ['pointermove', 'pointerdown', 'wheel', 'keydown']) viewport.addEventListener(type, wake, { signal, passive: true });
  document.addEventListener('fullscreenchange', wake, { signal });
  signal.addEventListener('abort', () => clearTimeout(idleTimer));
  return () => { events.abort(); disposers.reverse().forEach(dispose => dispose?.()); };
}
