import { iconSvg } from './design-system.js';

/** Shared inline name field. The original label supplies its type size, never its bold weight. */
export function mountNameEditor(host, { value = '', label = 'Name', maxLength = 100, reference = host, font, height, alignText = false, onCommit = () => {}, onCancel = () => {} } = {}) {
  const doc = host.ownerDocument, computed = font ?? doc.defaultView.getComputedStyle(reference);
  const anchorLeft = reference.getBoundingClientRect().left;
  const typography = { fontSize: computed.fontSize, fontFamily: computed.fontFamily, lineHeight: computed.lineHeight, letterSpacing: computed.letterSpacing, fontWeight: '400' };
  const row = doc.createElement('span'); row.className = 'xrb-name-editor';
  if (height) row.style.height = `${height}px`;
  const input = doc.createElement('input'); input.type = 'text'; input.value = value; input.maxLength = maxLength; input.dataset.nameInput = ''; input.setAttribute('aria-label', label); Object.assign(input.style, typography);
  const actions = doc.createElement('span'); actions.className = 'xrb-name-editor-actions';
  const make = (name, icon) => { const button = doc.createElement('button'); button.type = 'button'; button.className = 'xrb-icon-button'; button.dataset.noTooltip = ''; button.setAttribute('aria-label', `${name} ${label.toLowerCase()}`); button.innerHTML = iconSvg(icon); actions.append(button); return button; };
  const apply = make('Apply', 'check'), cancel = make('Cancel', 'close'); apply.dataset.nameApply = ''; cancel.dataset.nameCancel = '';
  row.append(input, actions); host.replaceChildren(row);
  let done = false;
  const finish = save => { if (done) return; done = true; save ? onCommit(input.value.trim()) : onCancel(); };
  row.addEventListener('click', event => event.stopPropagation());
  row.addEventListener('mousedown', event => event.stopPropagation());
  row.addEventListener('keyup', event => event.stopPropagation());
  row.addEventListener('keydown', event => { event.stopPropagation(); if (event.key === 'Enter' || event.key === 'Escape') { event.preventDefault(); finish(event.key === 'Enter'); } });
  // Keep the input focused until the action click; focusout otherwise commits before Cancel runs.
  actions.addEventListener('mousedown', event => event.preventDefault());
  apply.addEventListener('click', () => finish(true)); cancel.addEventListener('click', () => finish(false));
  row.addEventListener('focusout', event => { if (!row.contains(event.relatedTarget)) finish(true); });
  // Keep the full field width; align its text inside it rather than indenting the whole field.
  const inputStyle = doc.defaultView.getComputedStyle(input);
  const padding = anchorLeft - input.getBoundingClientRect().left - parseFloat(inputStyle.borderLeftWidth || '0');
  if (alignText && padding >= 0) input.style.paddingLeft = `${padding}px`;
  else if (alignText) {
    // Bare labels (Apps) have no surrounding inset: grow the field around their text anchor.
    const offset = padding - parseFloat(inputStyle.paddingLeft || '0');
    row.style.left = `${offset}px`; row.style.width = `calc(100% + ${-offset}px)`;
  }
  input.focus(); input.select();
  return { input, apply, cancel, dispose() { done = true; row.remove(); } };
}
