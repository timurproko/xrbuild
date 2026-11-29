// Shared canonical grammar with native/host/src/debug_shortcut.h.
const KEYS = new Set(['Space', 'Enter', 'Tab', 'Backspace', 'Delete', 'Insert', 'Home', 'End', 'PageUp', 'PageDown', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Minus', 'Equal', 'BracketLeft', 'BracketRight', 'Backslash', 'Semicolon', 'Quote', 'Backquote', 'Comma', 'Period', 'Slash', 'CapsLock', 'NumLock', 'ScrollLock', 'Pause', 'PrintScreen', 'NumpadAdd', 'NumpadSubtract', 'NumpadMultiply', 'NumpadDivide', 'NumpadDecimal', 'NumpadEnter', 'IntlBackslash']);
export function validShortcut(value) {
  if (typeof value !== 'string') return false;
  const match = /^(?:Ctrl\+)?(?:Alt\+)?(?:Shift\+)?([^+]+)$/.exec(value);
  if (!match) return false;
  const key = match[1], fn = /^F(?:[1-9]|1[0-9]|2[0-4])$/.test(key);
  return (fn || /^(?:Key[A-Z]|Digit[0-9]|Numpad[0-9])$/.test(key) || KEYS.has(key)) && (fn || value.startsWith('Ctrl+') || value.startsWith('Alt+'));
}
export function shortcutFromEvent(event) {
  if (event.metaKey || !event.code) return null;
  const value = `${event.ctrlKey ? 'Ctrl+' : ''}${event.altKey ? 'Alt+' : ''}${event.shiftKey ? 'Shift+' : ''}${event.code}`;
  return validShortcut(value) ? value : null;
}
export function formatShortcut(value) { return String(value).split('+').map(key => key.replace(/^Key(?=[A-Z]$)|^Digit(?=[0-9]$)/, '')).join('+'); }
/** A button records a chord only after explicit activation; invalid keys never open a native validity bubble. */
export function mountShortcutRecorder(button, { value, onCommit, onError = () => {} }) {
  let current = value, recording = false, busy = false, disposed = false;
  const render = () => { if (disposed) return; button.textContent = recording ? 'Press shortcut…' : formatShortcut(current); button.setAttribute('aria-pressed', String(recording)); button.disabled = busy; };
  const cancel = () => { recording = false; render(); };
  const click = () => { if (!busy) { recording = !recording; button.removeAttribute('aria-invalid'); render(); } };
  const key = async event => {
    if (!recording || event.key === 'Tab') return;
    event.preventDefault(); event.stopPropagation();
    if (event.key === 'Escape') { cancel(); return; }
    if (event.repeat || /^(Control|Alt|Shift|Meta)$/.test(event.key)) return;
    const next = shortcutFromEvent(event);
    if (!next) { button.setAttribute('aria-invalid', 'true'); onError('Use Ctrl or Alt with a key, or a function key. Escape cancels.'); return; }
    recording = false; busy = true; render();
    try { await onCommit(next); if (!disposed) { current = next; button.removeAttribute('aria-invalid'); } }
    catch (error) { if (!disposed) onError(error.message); }
    finally { busy = false; render(); }
  };
  button.addEventListener('click', click); button.addEventListener('keydown', key); button.addEventListener('blur', cancel); render();
  return () => { disposed = true; button.removeEventListener('click', click); button.removeEventListener('keydown', key); button.removeEventListener('blur', cancel); };
}
export function installShortcutCapture(root) {
  const keydown = event => {
    const input = event.target;
    if (!input.matches?.('input[data-shortcut]') || input.disabled || event.key === 'Tab' && !event.ctrlKey && !event.altKey) return;
    event.preventDefault(); event.stopPropagation();
    if (/^(Control|Alt|Shift|Meta)$/.test(event.key) || event.repeat) return;
    const value = shortcutFromEvent(event);
    if (!value) {
      input.setCustomValidity('Use Ctrl or Alt with a key, or a function key alone. Escape and OS-key combinations are reserved.');
      input.reportValidity(); return;
    }
    input.setCustomValidity(''); input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const blur = event => { if (event.target.matches?.('input[data-shortcut]')) event.target.setCustomValidity(''); };
  const beforeinput = event => { if (event.target.matches?.('input[data-shortcut]')) event.preventDefault(); };
  root.addEventListener('keydown', keydown, true); root.addEventListener('blur', blur, true); root.addEventListener('beforeinput', beforeinput, true);
  return () => { root.removeEventListener('keydown', keydown, true); root.removeEventListener('blur', blur, true); root.removeEventListener('beforeinput', beforeinput, true); };
}
