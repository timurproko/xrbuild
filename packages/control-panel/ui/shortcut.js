// Shared canonical grammar with native/host/src/debug_shortcut.h.
export function validShortcut(value) {
  return typeof value === 'string' && /^(?:Ctrl\+(?:Alt\+)?(?:Shift\+)?|Alt\+(?:Shift\+)?)(?:Key[A-Z]|Digit[0-9]|F(?:[1-9]|1[0-9]|2[0-4]))$|^(?:Shift\+)?F(?:[1-9]|1[0-9]|2[0-4])$/.test(value);
}
export function shortcutFromEvent(event) {
  if (event.metaKey || !event.code) return null;
  const value = `${event.ctrlKey ? 'Ctrl+' : ''}${event.altKey ? 'Alt+' : ''}${event.shiftKey ? 'Shift+' : ''}${event.code}`;
  return validShortcut(value) ? value : null;
}
export function installShortcutCapture(root) {
  const keydown = event => {
    const input = event.target;
    if (!input.matches?.('input[data-shortcut]') || input.disabled || event.key === 'Tab') return;
    event.preventDefault(); event.stopPropagation();
    if (/^(Control|Alt|Shift|Meta)$/.test(event.key) || event.repeat) return;
    const value = shortcutFromEvent(event);
    if (!value) {
      input.setCustomValidity('Use Ctrl or Alt with a letter, digit or function key, or a function key alone. Escape is reserved.');
      input.reportValidity(); return;
    }
    input.setCustomValidity(''); input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const blur = event => { if (event.target.matches?.('input[data-shortcut]')) event.target.setCustomValidity(''); };
  root.addEventListener('keydown', keydown, true); root.addEventListener('blur', blur, true);
  return () => { root.removeEventListener('keydown', keydown, true); root.removeEventListener('blur', blur, true); };
}
