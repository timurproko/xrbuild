import { allProjects } from '../loading.js';
import { state, esc } from '../core.js';
import { fieldBusy } from '../api.js';
import { renderField } from '../../../design-system/design-system.js';

// ---- project detail -----------------------------------------------------------------------

/** The package identity: the platform's section of `plugins` (null standalone). */
export const identity = (m) => (m?.platform ? (m.plugins?.[m.platform] ?? null) : null);

/** Generate package IDs only when the packager declares a title-to-ID rule. */
export function syncPackageId(m, previous, packaging) {
  const platform = packaging?.platform ?? m.platform;
  const rule = packaging?.fields?.find((f) => f.key === 'id' && f.deriveStyle);
  const id = m.plugins?.[platform];
  // An ID that follows the title (Station's, which the station manager knows the app by) changes with it also after a build.
  if (!rule || !id || (id.lastPackaged && !rule.followsTitle) || !id.title?.trim()) return;
  if (id.id && id.title === previous?.plugins?.[platform]?.title) return;
  if (rule.deriveStyle === 'filename')
    id.id = `${rule.prefix ?? ''}${id.title.trim().replace(/[\\/:*?"<>|\x00-\x1f]/g, '-').replace(/[. ]+$/g, '')}`;
  if (rule.deriveStyle === 'package') {
    const name = id.title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'app';
    id.id = `${rule.prefix ?? ''}${/^[a-z]/.test(name) ? name : `app_${name}`}`;
  }
}

export const selected = () => allProjects().find((p) => p.id === state.selected) ?? null;

/** Use JSON labels: monitor and plugin names can contain colons or separators. */
export const optionLabel = (o, owner) => {
  const labels = owner?.dataset.labels ? JSON.parse(owner.dataset.labels) : null;
  return labels?.[o] ?? (!o ? (owner?.dataset.default || 'Default') : owner?.dataset.raw ? o : o[0].toUpperCase() + o.slice(1));
};

export function field(label, name, value, opts = {}) {
  const err = opts.disabled || opts.readonly ? null : state.fieldErrors[name];
  // Options: the panel's own dropdown (the browser's option list cannot be styled). A hidden
  // input carries the value, so the form and its autosave treat it like any field.
  const labels = { ...opts.labels, ...opts.optionLabels };
  const owner = { dataset: { default: opts.defaultLabel ?? '', raw: opts.raw ? '1' : '', labels: JSON.stringify(labels) } };
  const input = opts.options
    ? `<div class="dropdown"${fieldBusy(name)} data-options="${esc(opts.options.join('|'))}" ${opts.disabledOptions?.length ? `data-disabled="${esc(opts.disabledOptions.join('|'))}"` : ''} data-default="${esc(opts.defaultLabel ?? '')}" ${opts.placeholder ? `data-placeholder="${esc(opts.placeholder)}"` : ''} data-labels="${esc(JSON.stringify(labels))}" ${opts.marks ? `data-marks="${esc(JSON.stringify(opts.marks))}"` : ''} ${opts.optionDetails ? `data-details="${esc(JSON.stringify(opts.optionDetails))}"` : ''} ${opts.raw ? 'data-raw="1"' : ''} ${opts.multiple ? 'data-multi="1" data-live="1"' : ''} ${opts.title ? `title="${esc(opts.title)}"` : ''}>
        <input type="hidden" name="${name}" value="${esc(opts.multiple ? JSON.stringify(value) : value ?? '')}"${opts.inputAttributes ? ` ${opts.inputAttributes}` : ''} ${err ? 'aria-invalid="true"' : ''}>
        <button type="button" class="dropdown-btn" aria-haspopup="listbox" aria-expanded="false" ${err ? 'aria-invalid="true"' : ''} ${opts.disabled ? 'disabled' : ''}>${!opts.multiple && opts.marks?.[value] ? `<span class="xrb-status-dot ${esc(opts.marks[value])}" aria-hidden="true"></span>` : ''}<span class="xrb-option-label">${esc(opts.multiple ? ((chosen) => { const off = chosen.filter((l) => /\(unavailable\)$/.test(l)); return chosen.length > 1 ? `${chosen.length} selected${off.length ? ` · ${off.join(', ')}` : ''}` : chosen[0] ?? 'None'; })(value.filter((v) => opts.options.includes(v)).map((v) => optionLabel(v, owner))) : optionLabel(value ?? '', owner))}</span>${!opts.multiple && opts.optionDetails?.[value] ? `<span class="xrb-option-detail">${esc(opts.optionDetails[value])}</span>` : ''}</button>
      </div>`
    : `<input name="${name}" ${opts.className ? `class="${esc(opts.className)}"` : ''} value="${esc(value ?? '')}" ${err ? 'aria-invalid="true"' : ''} ${opts.disabled ? 'disabled' : ''} ${opts.readonly ? 'readonly aria-disabled="true"' : ''} ${opts.autocomplete ? `autocomplete="${esc(opts.autocomplete)}"` : ''} title="${esc(opts.title ?? '')}" placeholder="${esc(opts.placeholder ?? '')}">`;
  // A list still loading keeps its real value in the hidden input but shows one neutral label and cannot open.
  const shown = opts.busyLabel && opts.options
    ? input.replace(/<button type="button" class="dropdown-btn"[\s\S]*?<\/button>/, `<button type="button" class="dropdown-btn" aria-haspopup="listbox" aria-expanded="false" aria-busy="true" disabled><span class="xrb-option-label">${esc(opts.busyLabel)}</span></button>`)
    : input;
  // `after` places a status beside the control (Hands' preset readiness, RUN's chips) without changing the field's width.
  // Such a field is a group, not a <label>: a label passes its hover and clicks on to its control, so hovering or clicking a
  // chip would light up or open the dropdown. The label text still names the dropdown (aria-labelledby).
  if (opts.after) {
    const id = `field-label-${String(name).replace(/[^a-zA-Z0-9_-]/g, '-')}`;
    const named = shown.replace('<button type="button" class="dropdown-btn"', `<button type="button" class="dropdown-btn" aria-labelledby="${id}"`);
    return renderField(`<span id="${id}">${label}</span>`, `<span class="field-with-status">${named}${opts.after}</span>`, { hint: opts.hint, error: err, tag: 'div' });
  }
  return renderField(label, shown, { hint: opts.hint, error: err });
}
