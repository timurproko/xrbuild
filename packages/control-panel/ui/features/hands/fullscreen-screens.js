import { floatingHost, openFloating } from '../../design-system/design-system.js';

const STORAGE_KEY = 'xrb.fullscreenScreen', KEEP_KEY = 'xrb.fullscreenKeepPanel';
const escapeHtml = text => String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Stable key for a screen across page loads: its label when the browser gives one, else its position and size. */
export const screenKey = screen => screen.label || `${screen.left},${screen.top},${screen.width}x${screen.height}`;

/** Display names: the browser's label, else "Display N"; the primary display is marked. */
export function screenChoices(screens) {
  return screens.map((screen, index) => ({ screen, key: screenKey(screen), name: `${screen.label || `Display ${index + 1}`}${screen.isPrimary ? ' (primary)' : ''}`, size: `${screen.width}×${screen.height}` }));
}

/** The chosen screen when it is still connected, otherwise the primary display. */
export function pickScreen(screens, key) {
  return screens.find(screen => screenKey(screen) === key) ?? screens.find(screen => screen.isPrimary) ?? screens[0] ?? null;
}

/**
 * Right-click menu on a fullscreen button that picks the display fullscreen opens on (Window Management API).
 * The primary display is the default; the choice is remembered while that display stays connected.
 * `enter(screen, { keepPanel })` must start fullscreen synchronously so it runs inside the click's user activation.
 * With `keepPanel` set, the menu also offers, under a line, to keep the page where it is and show only the view on
 * the chosen display (the caller opens a separate window for it).
 * `autoFullscreen` ({ label, status(), allow(), disallow() }) adds one more item there: a setting that lets the browser
 * open those windows fullscreen without a click, shown ticked while it holds; clicking it again turns it off.
 */
export function installFullscreenScreenMenu(button, { enter, signal, keepPanel = '', autoFullscreen = null }) {
  const doc = button.ownerDocument, win = doc.defaultView;
  const supported = typeof win.getScreenDetails === 'function';
  let details = null, auto = null;
  const load = async () => { details ??= await win.getScreenDetails(); return details; };
  // Already allowed: read the displays now so the left click can target one without waiting.
  if (supported) void win.navigator.permissions?.query({ name: 'window-management' }).then(state => { if (state.state === 'granted') return load(); }).catch(() => {});
  const stored = () => { try { return win.localStorage.getItem(STORAGE_KEY); } catch { return null; } };
  const store = (key, value) => { try { win.localStorage.setItem(key, value); } catch {} };
  const keeping = () => { try { return !!keepPanel && win.localStorage.getItem(KEEP_KEY) === '1'; } catch { return false; } };
  /** The screen the next left click opens on, or null when the browser cannot target displays. */
  const target = () => details ? pickScreen(details.screens, stored()) : null;

  const menu = doc.createElement('div');
  menu.className = 'menu xrb-fullscreen-screens'; menu.setAttribute('role', 'menu'); menu.setAttribute('aria-label', 'Fullscreen display'); menu.hidden = true;
  const close = () => { if (menu.hidden) return; menu.hidden = true; menu.remove(); };
  const render = message => {
    if (message) { menu.innerHTML = `<button type="button" role="menuitem" disabled>${escapeHtml(message)}</button>`; return; }
    const current = target();
    menu.innerHTML = screenChoices(details.screens).map(choice => {
      const checked = current && choice.key === screenKey(current);
      return `<button type="button" role="menuitemradio" aria-checked="${!!checked}" data-screen-key="${escapeHtml(choice.key)}"><span class="xrb-screen-text"><span class="xrb-screen-name">${escapeHtml(choice.name)}</span><span class="xrb-screen-size">${escapeHtml(choice.size)}</span></span></button>`;
    }).join('') + (keepPanel ? `<hr><button type="button" role="menuitemcheckbox" aria-checked="${keeping()}" data-keep-panel><span class="xrb-screen-text"><span class="xrb-screen-name">${escapeHtml(keepPanel)}</span></span></button>` : '')
      + (keepPanel && auto?.supported ? `<button type="button" role="menuitemcheckbox" aria-checked="${!!auto.allowed}" data-auto-fullscreen><span class="xrb-screen-text"><span class="xrb-screen-name">${escapeHtml(autoFullscreen.label)}</span></span></button>` : '');
  };
  const show = (x, y) => { floatingHost(button).append(menu); openFloating(menu, { x, y }); };

  button.addEventListener('contextmenu', async event => {
    event.preventDefault();
    const { clientX: x, clientY: y } = event;
    if (!supported) { render('This browser cannot choose a display'); show(x, y); return; }
    auto = autoFullscreen ? await autoFullscreen.status().catch(() => null) : null;
    try { await load(); render(); } catch { render('Allow window management to choose a display'); }
    show(x, y);
  }, { signal });
  menu.addEventListener('click', event => {
    // The keep-panel choice only switches the mode; the menu stays open to pick the display next.
    const keep = event.target.closest('[data-keep-panel]');
    if (keep) { store(KEEP_KEY, keeping() ? '0' : '1'); keep.setAttribute('aria-checked', String(keeping())); return; }
    const allow = event.target.closest('[data-auto-fullscreen]');
    if (allow) { close(); void (auto?.allowed ? autoFullscreen.disallow() : autoFullscreen.allow()).then(state => { auto = state; }, () => {}); return; }
    const item = event.target.closest('[data-screen-key]'); if (!item) return;
    const screen = details?.screens.find(s => screenKey(s) === item.dataset.screenKey); if (!screen) return;
    store(STORAGE_KEY, item.dataset.screenKey); close(); enter(screen, { keepPanel: keeping() });
  }, { signal });
  menu.addEventListener('keydown', event => {
    const items = [...menu.querySelectorAll('[role^="menuitem"]:not(:disabled)')], index = items.indexOf(doc.activeElement);
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); items[(index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus(); }
  }, { signal });
  doc.addEventListener('pointerdown', event => { if (!menu.contains(event.target)) close(); }, { capture: true, signal });
  doc.addEventListener('keydown', event => { if (event.key === 'Escape' && !menu.hidden) { event.preventDefault(); close(); button.focus(); } }, { signal });
  doc.addEventListener('fullscreenchange', close, { signal });
  signal.addEventListener('abort', () => menu.remove());
  return { target, get keepPanel() { return keeping(); } };
}
