// Structure only. Callers own selection, focus restoration, data and events.
const escape = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
// Attribute names are code-owned; values can come from the workspace. Null omits an attribute.
const attributes = (attrs = {}) => Object.entries(attrs).map(([name, value]) => value == null ? '' : ` ${name}="${escape(value)}"`).join('');

// Bodies and detailed item contents are trusted markup. Headings and text-only items are escaped.
export function sidebarList(body) {
  return `<div class="xrb-workspace-sidebar-content xrb-sidebar-list nav-list">${body}</div>`;
}

export function sidebarSection(body, { heading, sectionAttrs, headingAttrs, labelAttrs } = {}) {
  return `<section${attributes({ ...sectionAttrs, class: `xrb-sidebar-list-section ${sectionAttrs?.class ?? ''}` })}>${heading == null ? '' :
    `<h2${attributes({ ...headingAttrs, class: `xrb-sidebar-list-label ${headingAttrs?.class ?? ''}` })}><span${attributes({ ...labelAttrs, class: `xrb-sidebar-list-label-text ${labelAttrs?.class ?? ''}` })}>${escape(heading)}</span></h2>`}<div class="xrb-sidebar-list-items">${body}</div></section>`;
}

export function sidebarItem(content, { details = false, ...attrs } = {}) {
  return `<button${attributes({ ...attrs, type: 'button', class: `xrb-sidebar-list-item xrb-focus-inset${details ? ' xrb-sidebar-list-item--details' : ''} ${attrs.class ?? ''}` })}>${details ? content : escape(content)}</button>`;
}

export function sidebarEmpty(text, attrs = {}) {
  return `<div${attributes({ ...attrs, class: `empty-note xrb-sidebar-list-empty ${attrs.class ?? ''}` })}>${escape(text)}</div>`;
}

export function sidebarAdd(text, attrs = {}) {
  return `<button${attributes({ type: 'button', ...attrs, class: `xrb-add-action xrb-focus-inset ${attrs.class ?? ''}` })}>${escape(text)}</button>`;
}