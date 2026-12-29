// Shared canonical grammar with native/host/src/debug_shortcut.h.
const KEYS = new Set(['Space', 'Enter', 'Tab', 'Backspace', 'Delete', 'Insert', 'Home', 'End', 'PageUp', 'PageDown', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Minus', 'Equal', 'BracketLeft', 'BracketRight', 'Backslash', 'Semicolon', 'Quote', 'Backquote', 'Comma', 'Period', 'Slash', 'CapsLock', 'NumLock', 'ScrollLock', 'Pause', 'PrintScreen', 'NumpadAdd', 'NumpadSubtract', 'NumpadMultiply', 'NumpadDivide', 'NumpadDecimal', 'NumpadEnter', 'IntlBackslash']);
export function validShortcut(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = /^(?:Ctrl\+)?(?:Alt\+)?(?:Shift\+)?([^+]+)$/.exec(value);
  if (!match) return false;
  const key = match[1], fn = /^F(?:[1-9]|1[0-9]|2[0-4])$/.test(key);
  return (fn || /^(?:Key[A-Z]|Digit[0-9]|Numpad[0-9])$/.test(key) || KEYS.has(key)) && (fn || value.startsWith('Ctrl+') || value.startsWith('Alt+'));
}
export function shortcutFromEvent(event: Pick<KeyboardEvent, 'code' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey'>): string | null {
  if (event.metaKey || !event.code) return null;
  const value = `${event.ctrlKey ? 'Ctrl+' : ''}${event.altKey ? 'Alt+' : ''}${event.shiftKey ? 'Shift+' : ''}${event.code}`;
  return validShortcut(value) ? value : null;
}
export function formatShortcut(value: string): string { return String(value).split('+').map(key => key.replace(/^Key(?=[A-Z]$)|^Digit(?=[0-9]$)/, '')).join('+'); }
