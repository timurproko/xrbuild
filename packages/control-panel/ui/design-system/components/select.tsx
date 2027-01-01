import { useEffect, useLayoutEffect, useRef, type HTMLAttributes, type ReactNode } from 'react';
import { drawDropdown, redrawOpenDropdown } from '../design-system.js';
import { drawInto } from './draw.tsx';
import { SearchField } from './search-field.tsx';
import { Field } from './field.tsx';
import { tip } from './tooltip.tsx';
import { join, type Attrs } from './types.ts';

export interface SelectModel {
  name: string;
  value: string | string[];
  options: string[];
  labels?: Record<string, string>;
  /** Option values are shown as written rather than capitalised. */
  raw?: boolean;
  multiple?: boolean;
  defaultLabel?: string;
  placeholder?: string;
  disabledOptions?: string[];
  marks?: Record<string, string>;
  /** Optional spoken names for the status marks, keyed by option value. */
  markLabels?: Record<string, string>;
  details?: Record<string, string>;
  /** A small picture before each option's label and the chosen one's, such as an app's icon, keyed by option value. */
  icons?: Record<string, string>;
  /** The picture shown in place of an icon that fails to load. */
  iconFallback?: string;
  disabled?: boolean;
  /** Keep the input synchronized to value when the parent reports a confirmed change. */
  controlled?: boolean;
  restoreFocusAfterRefresh?: boolean;
  title?: string;
  /** A list still loading keeps its value but shows this one label and cannot open. */
  busyLabel?: string | null;
  /** A list read again over one known before keeps its button but shows this one label in place of its value, as `busyLabel` does, and cannot open. */
  busyDetail?: string | null;
  attributes?: Attrs;
  /** Attributes of the dropdown's button, beside those of the hidden input in `attributes`. */
  buttonAttributes?: Attrs;
  error?: string | null;
  /** A save is under way (aria-busy). */
  busy?: boolean;
  labelledBy?: string;
  /** The design system's select variants: 28px control, stable width for the longest option, popup aligned to the right edge. */
  compact?: boolean;
  /** Pill matching the compact Toggle, accented while a valid choice is active. */
  pill?: boolean;
  fitOptions?: boolean;
  alignEnd?: boolean;
  /**
   * A round item the size of a colour swatch that shows only the chosen option's icon (Dot's style). Its menu, aligned to
   * its end, lists each option with its icon; `buttonAttributes` must name it, as it shows no label.
   */
  swatch?: boolean;
  /** A multiple choice shows this word whatever is chosen (the View menu); without it the button names the choice. */
  summary?: string;
  /** Group titles by option value: the list shows a heading where the group changes. */
  groups?: Record<string, string>;
  /** A search field above long lists (more than seven choices); short lists are unchanged. */
  searchable?: boolean | { label?: string; empty?: string };
  /** Option values drawn as already chosen (a layer added elsewhere) without being the field's value. */
  checked?: string[];
  /** Keep standard disabled styling on already chosen options without dropping their check. */
  disabledCheckTone?: 'muted';
  /** The dropdown's own element: its id, `hidden`, and the handlers that run before it opens. */
  owner?: Omit<HTMLAttributes<HTMLDivElement>, 'children' | 'className'> & Record<`data-${string}`, string | undefined>;
  /** Hears the value (a JSON list for a multiple choice) each time the person picks; a value a script sets is not reported. */
  onChange?(value: string): void;
  /** Report a deliberate pick even when it matches the current value. */
  reselect?: boolean;
  /** A list of commands (Add layer): a pick is reported, then the field goes back to its own value and the button to its own label. */
  momentary?: boolean;
}

/**
 * The panel's dropdown: a hidden input carrying the value (so the form and its autosave read it like any field) and a
 * button whose label the design system's own `drawDropdown` draws from the input and the data attributes. The
 * button has no React children for that reason: the script owns what is inside it.
 */
export function Select(model: SelectModel) {
  const owner = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null), heard = useRef(model.onChange), momentary = useRef(model.momentary);
  const restoreFocus = useRef(model.restoreFocusAfterRefresh), cancelRestore = useRef<() => void>(() => {});
  heard.current = model.onChange; momentary.current = model.momentary; restoreFocus.current = model.restoreFocusAfterRefresh;
  const { name, options, labels = {}, multiple, busyLabel } = model;
  const invalid = model.error ? true : undefined, variant = model.compact || model.pill || model.fitOptions || model.alignEnd || model.swatch;
  useLayoutEffect(() => {
    if (!owner.current || busyLabel) return;
    if (model.controlled && input.current) input.current.value = multiple ? JSON.stringify(model.value) : String(model.value ?? '');
    const search = typeof model.searchable === 'object' ? model.searchable : {};
    drawDropdown(owner.current, model.searchable ? { empty: search.empty ?? 'No options found',
      mount(row: HTMLElement, listId: string, filter: (query: string) => void, clear: () => void) {
        return drawInto(row, <SearchField label={search.label ?? 'Search options'} value="" listId={listId} onSearch={filter} onClose={clear} />);
      } } : null);
    // A list open while its options change shows the new ones at once.
    redrawOpenDropdown(owner.current);
  });
  // The dropdown script writes the hidden input and fires a native change; React's onChange does not hear a hidden input.
  useEffect(() => {
    const field = input.current;
    if (!field) return;
    const report = () => {
      const chosen = field.value;
      if (restoreFocus.current && owner.current) {
        cancelRestore.current();
        const button = owner.current.querySelector<HTMLButtonElement>('.dropdown-btn');
        if (button) {
          button.focus({ preventScroll: true });
          let wasDisabled = false;
          const doc = button.ownerDocument;
          const cancel = () => { observer.disconnect(); doc.removeEventListener('focusin', onFocus); doc.removeEventListener('pointerdown', onPointer, true); };
          const onFocus = (event: FocusEvent) => { if (event.target !== button) cancel(); };
          const onPointer = (event: PointerEvent) => { if (!owner.current?.contains(event.target as Node)) cancel(); };
          const observer = new MutationObserver(() => {
            if (button.disabled) wasDisabled = true;
            else if (wasDisabled) { cancel(); if (doc.activeElement === doc.body) button.focus({ preventScroll: true }); }
          });
          observer.observe(button, { attributes: true, attributeFilter: ['disabled'] });
          doc.addEventListener('focusin', onFocus);
          doc.addEventListener('pointerdown', onPointer, true);
          cancelRestore.current = cancel;
        }
      }
      if (momentary.current) { field.value = field.defaultValue; if (owner.current) drawDropdown(owner.current); }
      heard.current?.(chosen);
    };
    field.addEventListener('change', report);
    return () => { field.removeEventListener('change', report); cancelRestore.current(); };
  }, []);
  const value = multiple ? JSON.stringify(model.value) : String(model.value ?? '');
  return (
    <div ref={owner} className={join('dropdown', variant && 'ds-select', model.fitOptions && 'ds-select-fit-options', model.pill ? 'ds-select-pill' : model.compact && 'ds-select-compact', (model.alignEnd || model.swatch) && 'ds-select-align-end', model.swatch && 'ds-select-swatch')} aria-busy={model.busy ? true : undefined} {...model.owner}
      data-options={options.join('|')} data-disabled={model.disabledOptions?.length ? model.disabledOptions.join('|') : undefined}
      data-default={model.defaultLabel ?? ''} data-reselect={model.reselect || undefined} data-placeholder={model.placeholder || undefined} data-labels={JSON.stringify(labels)}
      data-marks={model.marks ? JSON.stringify(model.marks) : undefined} data-mark-labels={model.markLabels ? JSON.stringify(model.markLabels) : undefined} data-details={model.details ? JSON.stringify(model.details) : undefined}
      data-icons={model.icons ? JSON.stringify(model.icons) : undefined} data-icon-fallback={model.iconFallback}
      data-summary={model.summary} data-groups={model.groups ? JSON.stringify(model.groups) : undefined} data-checked={model.checked ? model.checked.join('|') : undefined} data-busy-detail={model.busyDetail || undefined} data-disabled-check-tone={model.disabledCheckTone} data-raw={model.raw ? '1' : undefined} data-multi={multiple ? '1' : undefined} data-live={multiple ? '1' : undefined} {...tip(model.title)}>
      <input ref={input} type="hidden" name={name} defaultValue={value} aria-invalid={invalid} {...(model.attributes as object)} />
      {busyLabel
        ? <button key="busy" type="button" className="dropdown-btn" aria-haspopup="listbox" aria-expanded="false" aria-busy="true" aria-labelledby={model.labelledBy} {...model.buttonAttributes} disabled><span className="ds-option-label">{busyLabel}</span></button>
        : <button key="ready" type="button" className="dropdown-btn" aria-haspopup="listbox" aria-expanded="false" aria-invalid={invalid} aria-busy={model.busyDetail ? true : undefined} aria-labelledby={model.labelledBy} disabled={model.disabled || !!model.busyDetail} {...model.buttonAttributes} />}
    </div>
  );
}

/** A select and its sibling actions on one line until the available width requires a wrap. */
export function SelectActionRow({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div {...props} className={join('ds-button-row ds-select-action-row', className)} />;
}

/** A dropdown with its label; `after` places a status beside it and `actions` uses the wrapping button row. */
export function SelectField({ label, hint, labelId, after, actions, ...select }: { label: ReactNode; hint?: string; labelId?: string; after?: ReactNode; actions?: ReactNode } & SelectModel) {
  if (actions) {
    const id = labelId ?? `field-label-${select.name.replace(/[^a-zA-Z0-9_-]/g, '-')}`;
    return <Field as="div" label={<span id={id}>{label}</span>} hint={hint} error={select.error}>
      <SelectActionRow><Select {...select} labelledBy={id} />{actions}</SelectActionRow>
    </Field>;
  }
  if (after) {
    // A status beside the control makes the field a group: a <label> would pass hover and clicks on a chip to the dropdown.
    const id = labelId ?? `field-label-${select.name.replace(/[^a-zA-Z0-9_-]/g, '-')}`;
    return <Field as="div" label={<span id={id}>{label}</span>} hint={hint} error={select.error}><span className="field-with-status"><Select {...select} labelledBy={id} />{after}</span></Field>;
  }
  return <Field label={label} hint={hint} error={select.error}><Select {...select} /></Field>;
}
