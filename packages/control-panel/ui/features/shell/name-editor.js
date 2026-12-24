import { requireConsoleViews } from '../console/console-views.js';

/**
 * Shared inline name field for script-drawn hosts (preset menus, plugins through host.ui): the one NameEditor the Apps
 * sidebar draws, mounted into `host`. The original label supplies its type size, never its bold weight.
 */
export function mountNameEditor(host, { value = '', label = 'Name', maxLength = 100, reference = host, font, height, alignText = false, onCommit = () => {}, onCancel = () => {} } = {}) {
  const { createElement, drawInto, NameEditor } = requireConsoleViews();
  const doc = host.ownerDocument, computed = font ?? doc.defaultView.getComputedStyle(reference);
  const type = { fontSize: computed.fontSize, fontFamily: computed.fontFamily, lineHeight: computed.lineHeight, letterSpacing: computed.letterSpacing, fontWeight: '400' };
  let disposed = false;
  // A caller that disposes from inside its commit callback, or whose host is emptied by a redraw, must not finish again.
  const onFinish = (save, name) => { if (!disposed) save ? onCommit(name) : onCancel(); };
  const dispose = drawInto(host, createElement(NameEditor, { value, label, maxLength, type, alignText, anchorLeft: reference.getBoundingClientRect().left, rowStyle: height ? { height: `${height}px` } : undefined, onFinish }));
  const query = selector => host.querySelector(selector);
  return { input: query('[data-name-input]'), apply: query('[data-name-apply]'), cancel: query('[data-name-cancel]'), dispose() { disposed = true; dispose(); } };
}
