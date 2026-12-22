// The panel's React building blocks. Each draws the markup, classes and data attributes the design system already
// styles and the panel's scripts already read, so a page keeps one look and one DOM contract whichever side draws it.
// design-system.js enhancers skip a [data-react-root] subtree (react-root.js), so a block draws the finished markup
// itself: the dropdown's button, the number field's steppers, the switch's wrapper.
import { useLayoutEffect, useRef, type HTMLAttributes, type KeyboardEvent, type ReactNode } from 'react';
import { drawDropdown, iconSvg, sentenceText, type XrbIconName } from '../design-system.js';
import { navigateTab } from '../tab-reorder.js';

/** A hover hint. The tooltip script moves `title` to this attribute on plain markup; a block writes it directly. */
export const tip = (text?: string | null): Record<string, string> => (text ? { 'data-xrb-tooltip-title': text } : {});

type Attrs = Record<string, string | number | boolean | undefined>;

/** Help or error text under a control, worded as a sentence as enhanceHelpText words it elsewhere. */
export function Help({ children, error, as: Tag = 'span', className = '', ...rest }: { children?: string | null; error?: boolean; as?: 'span' | 'p'; className?: string } & HTMLAttributes<HTMLElement>) {
  return <Tag {...rest} className={`xrb-help${error ? ' field-error' : ''}${className ? ` ${className}` : ''}`}>{sentenceText(children ?? '')}</Tag>;
}

/** A labelled control. `as="div"` groups controls that each carry their own label, so hovering one never lights another. */
export function Field({ label, hint, error, as = 'label', children, className = '' }:
  { label: ReactNode; hint?: string; error?: string | null; as?: 'label' | 'div'; children: ReactNode; className?: string }) {
  const Tag = as;
  return <Tag className={`xrb-field-label${className ? ` ${className}` : ''}`}>{label}{children}{hint ? <Help>{hint}</Help> : null}{error ? <Help error>{error}</Help> : null}</Tag>;
}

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
  details?: Record<string, string>;
  disabled?: boolean;
  title?: string;
  /** A list still loading keeps its value but shows this one label and cannot open. */
  busyLabel?: string | null;
  attributes?: Attrs;
  /** Attributes of the dropdown's button, beside those of the hidden input in `attributes`. */
  buttonAttributes?: Attrs;
  error?: string | null;
  /** A save is under way (aria-busy). */
  busy?: boolean;
  labelledBy?: string;
  /** The design system's select variants: 28px control, stable width for the longest option, popup aligned to the right edge. */
  compact?: boolean;
  fitOptions?: boolean;
  alignEnd?: boolean;
}

/**
 * The panel's dropdown: a hidden input carrying the value (so the form and its autosave read it like any field) and a
 * button whose label the design system's own `drawDropdown` draws from the input and the data attributes. The
 * button has no React children for that reason: the script owns what is inside it.
 */
export function Select(model: SelectModel) {
  const owner = useRef<HTMLDivElement>(null);
  const { name, options, labels = {}, multiple, busyLabel } = model;
  const invalid = model.error ? true : undefined, variant = model.compact || model.fitOptions || model.alignEnd;
  useLayoutEffect(() => { if (owner.current && !busyLabel) drawDropdown(owner.current); });
  const value = multiple ? JSON.stringify(model.value) : String(model.value ?? '');
  return (
    <div ref={owner} className={['dropdown', variant && 'xrb-select', model.fitOptions && 'xrb-select-fit-options', model.compact && 'xrb-select-compact', model.alignEnd && 'xrb-select-align-end'].filter(Boolean).join(' ')} aria-busy={model.busy ? true : undefined}
      data-options={options.join('|')} data-disabled={model.disabledOptions?.length ? model.disabledOptions.join('|') : undefined}
      data-default={model.defaultLabel ?? ''} data-placeholder={model.placeholder || undefined} data-labels={JSON.stringify(labels)}
      data-marks={model.marks ? JSON.stringify(model.marks) : undefined} data-details={model.details ? JSON.stringify(model.details) : undefined}
      data-raw={model.raw ? '1' : undefined} data-multi={multiple ? '1' : undefined} data-live={multiple ? '1' : undefined} {...tip(model.title)}>
      <input type="hidden" name={name} defaultValue={value} aria-invalid={invalid} {...(model.attributes as object)} />
      {busyLabel
        ? <button key="busy" type="button" className="dropdown-btn" aria-haspopup="listbox" aria-expanded="false" aria-busy="true" aria-labelledby={model.labelledBy} disabled><span className="xrb-option-label">{busyLabel}</span></button>
        : <button key="ready" type="button" className="dropdown-btn" aria-haspopup="listbox" aria-expanded="false" aria-invalid={invalid} aria-labelledby={model.labelledBy} disabled={model.disabled} {...model.buttonAttributes} />}
    </div>
  );
}

/** A dropdown with its label; `after` places a status beside it. */
export function SelectField({ label, hint, labelId, after, ...select }: { label: ReactNode; hint?: string; labelId?: string; after?: ReactNode } & SelectModel) {
  if (after) {
    // A status beside the control makes the field a group: a <label> would pass hover and clicks on a chip to the dropdown.
    const id = labelId ?? `field-label-${select.name.replace(/[^a-zA-Z0-9_-]/g, '-')}`;
    return <Field as="div" label={<span id={id}>{label}</span>} hint={hint} error={select.error}><span className="field-with-status"><Select {...select} labelledBy={id} />{after}</span></Field>;
  }
  return <Field label={label} hint={hint} error={select.error}><Select {...select} /></Field>;
}

export interface SwitchSides { off?: string; on?: string; reversed?: boolean }

/**
 * A switch. It names its state on its right, On or Off; `sides` gives it labels of its own instead. The stylesheet shows
 * whichever of the two words matches `:checked`, so the word follows a click and a value set by script alike, with no
 * redraw (the controls are uncontrolled).
 */
export function Switch({ sides, className, hint, ...input }: { sides?: SwitchSides | null; className?: string; hint?: string } & Record<string, unknown>) {
  const control = <input type="checkbox" role="switch" {...input} />;
  if (!sides) {
    return (
      <span className={`xrb-switch xrb-switch-on-off${className ? ` ${className}` : ''}`} {...tip(hint)}>
        {control}
        <span className="xrb-switch-state" data-state="on" aria-hidden="true">On</span>
        <span className="xrb-switch-state" data-state="off" aria-hidden="true">Off</span>
      </span>
    );
  }
  const side = (which: 'on' | 'off', text?: string) => text ? <span className="xrb-switch-side" data-side={which} aria-hidden="true">{text}</span> : null;
  const [left, right] = sides.reversed ? [side('on', sides.on), side('off', sides.off)] : [side('off', sides.off), side('on', sides.on)];
  return <span className={`xrb-switch xrb-switch-sides${sides.reversed ? ' xrb-switch-reversed' : ''}`}>{left}{control}{right}</span>;
}

/** A number field with its steppers; the design system's delegated click handler steps it. */
export function NumberInput({ label, ...input }: { label: string } & Record<string, unknown>) {
  const button = (direction: 'up' | 'down') => (
    <button type="button" data-number-step={direction} aria-label={`${direction === 'up' ? 'Increase' : 'Decrease'} ${label}`}><span className={`xrb-step-arrow xrb-step-${direction}`} /></button>
  );
  return <span className="xrb-number-control" data-xrb-number-generated=""><input type="number" {...input} /><span className="xrb-number-steps">{button('up')}{button('down')}</span></span>;
}

/** A range input; the design system's range script keeps its fill. */
export function RangeInput({ className = '', fill = true, ...input }: { className?: string; fill?: boolean } & Record<string, unknown>) {
  return <input type="range" className={`xrb-range${className ? ` ${className}` : ''}`} {...(fill ? { 'data-xrb-range-fill': '' } : {})} {...input} />;
}

/** A colour swatch opening the shared colour popover, with a hidden input carrying `#rrggbb`. */
export function ColorField({ label, name, value, error }: { label: string; name: string; value: string; error?: string | null }) {
  return (
    <Field label={label} error={error}>
      <span className="component-color-row">
        <input type="hidden" name={name} defaultValue={value ?? ''} aria-invalid={error ? true : undefined} />
        <button type="button" className="xrb-swatch component-color" data-component-color={name} data-color-value={value ?? ''}
          aria-label={`Choose ${label.toLowerCase()}`} aria-haspopup="dialog" {...tip(value)} />
      </span>
    </Field>
  );
}

/** An icon from the design system's set. */
export function Icon({ name, className = '' }: { name: XrbIconName; className?: string }) {
  return <span className={`xrb-icon${className ? ` ${className}` : ''}`} aria-hidden="true" dangerouslySetInnerHTML={{ __html: iconSvg(name) }} />;
}

/** A square icon button; the icon is the button's only child, as the stylesheet expects. */
export function IconButton({ icon, label, tooltip, ...rest }: { icon: XrbIconName; label: string; tooltip?: string } & Record<string, unknown>) {
  return <button type="button" className="xrb-icon-button" aria-label={label} data-tooltip={tooltip} {...rest} dangerouslySetInnerHTML={{ __html: iconSvg(icon) }} />;
}

export interface TabModel { key: string; label: string; panelId: string; dot?: 'warning' | 'neutral' | null; dotLabel?: string }

/**
 * An ARIA tab strip. Arrow keys, Home and End select; Alt+Left and Alt+Right move a tab (tab-reorder.js keeps the saved
 * order and announces it). The strip asks the shared
 * tab enhancement (data-react-enhance) for its sliding underline and card-height animation.
 */
export function Tabs({ label, stripId, className = '', hidden, tabs, selected, onSelect, idPrefix }:
  { label: string; stripId: string; className?: string; hidden?: boolean; tabs: TabModel[]; selected: string | null; onSelect(key: string): void; idPrefix: string }) {
  const keydown = (event: KeyboardEvent<HTMLDivElement>) => {
    const tab = (event.target as HTMLElement).closest<HTMLElement>('[role="tab"]');
    const next = tab && navigateTab(event.nativeEvent, tab);
    if (next) { onSelect(next.dataset.tab!); next.focus(); }
  };
  return (
    <div className={`xrb-tabs ${className}`.trim()} role="tablist" aria-label={label} data-xrb-tabs-id={stripId} data-react-enhance="" data-xrb-keep-hidden-order="" hidden={hidden} onKeyDown={keydown}>
      {tabs.map(tab => {
        const text = tab.dot ? <span className="xrb-tab-label">{tab.label}</span> : tab.label;
        return (
          <button key={tab.key} type="button" className="xrb-tab" id={`${idPrefix}${tab.key}`} data-tab={tab.key} role="tab" aria-controls={tab.panelId}
            aria-selected={selected === tab.key} tabIndex={selected === tab.key ? 0 : -1}
            data-dot={tab.dot ?? undefined} aria-description={tab.dot ? tab.dotLabel : undefined} onClick={() => onSelect(tab.key)}>{text}</button>
        );
      })}
    </div>
  );
}

/** The chevron that folds a card; only it toggles, and the owner keeps the choice. */
export function CollapseButton({ name, controls, collapsed, onToggle, label }: { name: string; controls: string; collapsed: boolean; onToggle(): void; label: string }) {
  return (
    <button type="button" className="xrb-icon-button card-collapse" data-collapse={name} aria-controls={controls} aria-expanded={!collapsed}
      aria-label={`${collapsed ? 'Expand' : 'Collapse'} ${label}`} data-tooltip={collapsed ? 'Expand' : 'Collapse'}
      onClick={onToggle}><span className="card-chevron" aria-hidden="true" /></button>
  );
}

type FoldingTabControlsProps = Omit<Parameters<typeof Tabs>[0], 'hidden'> & {
  collapseName: string;
  collapseLabel: string;
  collapsed: boolean;
  onToggle(): void;
  children?: ReactNode;
};

export function FoldingTabControls({ collapseName, collapseLabel, collapsed, onToggle, children, ...tabProps }: FoldingTabControlsProps) {
  return (
    <>
      {tabProps.tabs.length ? <Tabs {...tabProps} hidden={!collapsed} /> : null}
      {children}
      {tabProps.tabs.length ? (
        <CollapseButton name={collapseName} controls={tabProps.stripId} collapsed={collapsed} onToggle={onToggle} label={collapseLabel} />
      ) : null}
    </>
  );
}

