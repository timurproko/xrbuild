import { floatingHost } from '../../design-system/design-system.js';
// Node unit tests load this script without a DOM and cannot read .tsx; the browser always has a document.
const { drawScreenMenu } = typeof document === 'undefined' ? {} : await import('./fullscreen-screens-view.tsx');

const STORAGE_KEY = 'xrb.fullscreenScreen', KEEP_KEY = 'xrb.fullscreenKeepPanel';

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

  const drawMenu = drawScreenMenu();
  let view = { at: null, host: doc.body };
  const draw = () => drawMenu({ ...view, onChoose: choose, onKeepPanel: toggleKeep, onAutoFullscreen: toggleAuto, onClose: close });
  const close = ({ escape = false } = {}) => { if (!view.at) return; view = { ...view, at: null }; draw(); if (escape) button.focus(); };
  const rows = message => {
    if (message) return { message, choices: undefined, keepPanel: undefined, autoFullscreen: undefined };
    const current = target();
    return { message: undefined, choices: screenChoices(details.screens).map(choice => ({ key: choice.key, name: choice.name, size: choice.size, checked: !!current && choice.key === screenKey(current) })),
      keepPanel: keepPanel ? { label: keepPanel, checked: keeping() } : undefined,
      autoFullscreen: keepPanel && auto?.supported ? { label: autoFullscreen.label, checked: !!auto.allowed } : undefined };
  };
  const show = (x, y, message) => { view = { ...rows(message), at: { x, y }, host: floatingHost(button) }; draw(); };
  // The keep-panel choice only switches the mode; the menu stays open to pick the display next.
  const toggleKeep = () => { store(KEEP_KEY, keeping() ? '0' : '1'); view = { ...view, keepPanel: { ...view.keepPanel, checked: keeping() } }; draw(); };
  const toggleAuto = () => { close(); void (auto?.allowed ? autoFullscreen.disallow() : autoFullscreen.allow()).then(state => { auto = state; }, () => {}); };
  const choose = key => {
    const screen = details?.screens.find(s => screenKey(s) === key); if (!screen) return;
    store(STORAGE_KEY, key); close(); enter(screen, { keepPanel: keeping() });
  };

  button.addEventListener('contextmenu', async event => {
    event.preventDefault();
    const { clientX: x, clientY: y } = event;
    if (!supported) { show(x, y, 'This browser cannot choose a display'); return; }
    auto = autoFullscreen ? await autoFullscreen.status().catch(() => null) : null;
    let message;
    try { await load(); } catch { message = 'Allow window management to choose a display'; }
    show(x, y, message);
  }, { signal });
  doc.addEventListener('fullscreenchange', () => close(), { signal });
  signal.addEventListener('abort', () => drawMenu.dispose());
  return { target, get keepPanel() { return keeping(); } };
}
