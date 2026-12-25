// A block's anatomy as the browser draws it, so a Design library page can be compared with the app view it shows.
//
// The signature is the set of element kinds a block draws (tag, classes and role, under its parent's kind) with the
// computed styles that decide its look. Repeated rows collapse into one kind, so the sample data may hold more or fewer
// rows than the app; text, widths and colours are left out, since fonts and sample values differ between the two.

export type Signature = Record<string, string[]>;

/**
 * Browser-side source: `(${SIGNATURE_SOURCE})(root, stateClasses)`. Elements under `display: none` (closed menus, other
 * tabs' panels) are skipped; an <svg> counts as one element, since its drawing is data. Classes in `stateClasses` mark a
 * value's state (ok, warn, selected…) and are dropped from kinds so the same element with other sample data matches.
 */
export const SIGNATURE_SOURCE = `(root, stateClasses) => {
  const states = new Set(stateClasses);
  const out = {};
  const tracks = value => value === 'none' ? 'none' : String(value.split(' ').filter(Boolean).length);
  const kindOf = el => {
    const classes = [...el.classList].filter(name => !states.has(name)).sort();
    const role = el.getAttribute('role');
    return el.localName + classes.map(name => '.' + name).join('') + (role ? '[role=' + role + ']' : '');
  };
  const walk = (el, parent) => {
    const style = getComputedStyle(el);
    if (style.display === 'none') return;
    const kind = kindOf(el), key = parent ? parent + ' > ' + kind : kind;
    const look = ['display ' + style.display, 'position ' + style.position, 'flex ' + style.flexDirection, 'columns ' + tracks(style.gridTemplateColumns),
      'font ' + style.fontSize + ' ' + style.fontWeight, 'case ' + style.textTransform, 'border ' + style.borderTopWidth + ' ' + style.borderTopStyle,
      'radius ' + style.borderTopLeftRadius, 'padding ' + style.paddingTop + ' ' + style.paddingRight + ' ' + style.paddingBottom + ' ' + style.paddingLeft].join('; ');
    (out[key] ??= new Set()).add(look);
    if (el.localName === 'svg') return;
    for (const child of el.children) walk(child, kind);
  };
  walk(root, '');
  return Object.fromEntries(Object.entries(out).map(([key, looks]) => [key, [...looks].sort()]));
}`;

/** Classes that carry a value's state rather than an element's kind. */
export const STATE_CLASSES = ['ok', 'warn', 'err', 'error', 'selected', 'active', 'open', 'checked', 'placeholder', 'dirty', 'busy', 'current'];

/**
 * The differences between the app's block and the library's, one line each: kinds only one side draws, and kinds both
 * draw with another look. An empty list means the library shows what the app draws.
 */
export function signatureDifferences(app: Signature, library: Signature): string[] {
  const lines: string[] = [];
  for (const key of Object.keys(app).sort()) {
    if (!library[key]) lines.push(`only in the app: ${key}`);
    else if (app[key]!.join(' | ') !== library[key]!.join(' | ')) lines.push(`looks differ: ${key}\n    app:     ${app[key]!.join(' | ')}\n    library: ${library[key]!.join(' | ')}`);
  }
  for (const key of Object.keys(library).sort()) if (!app[key]) lines.push(`only in the library: ${key}`);
  return lines;
}
