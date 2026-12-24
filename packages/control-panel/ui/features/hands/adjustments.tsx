// The Hands adjustment editor's markup: the Transform and Display tabs' fields, the recovery block, the tab strip the
// Apps dialog needs when no page strip exists, and the colour context menu. The editor (hands-adjustments.js) publishes
// what each control shows into its store (state/hands-adjustments-store.ts) and takes a person's edits back through the
// store's callbacks; the data attributes on the controls are the markup tests and styles know them by.
import { useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import { Checkbox, Field, NumberSlider, Section, Stack, Swatch, Tabs, type TabModel } from '../../design-system/components/index.ts';
import { positionFloating } from '../../design-system/design-system.js';
import { Menu, MenuItem, Recovery } from '../../design-system/composites/index.ts';
import { mountInto } from '../../shared/mount.tsx';
import { DisplayToggles } from './display.tsx';
import { useHandsPage } from '../../state/hands-page-store.ts';
import { ADJUST_FIELDS, adjustField, createAdjustmentsStore, type AdjustFieldSpec, type AdjustReading, type AdjustmentsCallbacks, type AdjustmentsModel, type AdjustmentsStore } from '../../state/hands-adjustments-store.ts';
import { useStore } from '../../state/store.ts';

const rows = (section: AdjustFieldSpec['section']) => ADJUST_FIELDS.filter(spec => spec.kind === 'number' && spec.listed && spec.section === section);
const TRANSFORM = rows('geometry'), SKELETON = rows('appearance'), SHOW = ADJUST_FIELDS.filter(spec => spec.kind === 'checkbox');

/**
 * The store a form or strip draws from: the editor's own, or (drawn alone, as the markup tests do) an empty model. The
 * controls' events are native `input` and `change` events, not React's `onChange`: a value set from outside and then
 * announced (a test, a paste) must reach the editor as a person's edit does, and React's change filter drops it.
 */
function useAdjustments(store: AdjustmentsStore['store'] | undefined, prefix: string): AdjustmentsModel {
  const fallback = useMemo(() => createAdjustmentsStore(prefix).store, [prefix]);
  return useStore(store ?? fallback).model!;
}

const reading = (control: HTMLInputElement): AdjustReading => ({ text: control.value, number: control.valueAsNumber, checked: control.checked, valid: control.validity.valid, message: control.validationMessage });

function useControl(on: AdjustmentsCallbacks, key: string, source: 'field' | 'slider') {
  const control = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const element = control.current;
    if (!element) return;
    const input = () => on.input(key, reading(element), source), change = () => on.change(key, reading(element), source);
    const keydown = (event: KeyboardEvent) => { if (event.key === 'Enter' && source === 'field') { event.preventDefault(); on.enter(key, reading(element)); } };
    element.addEventListener('input', input); element.addEventListener('change', change); element.addEventListener('keydown', keydown);
    return () => { element.removeEventListener('input', input); element.removeEventListener('change', change); element.removeEventListener('keydown', keydown); };
  }, [on, key, source]);
  return control;
}


/** A number with its slider (and swatch). */
function NumberRow({ spec, model }: { spec: AdjustFieldSpec; model: AdjustmentsModel }) {
  const { key, label, min, max, step } = spec, swatch = spec.swatch ? adjustField(spec.swatch) : null;
  const { on, ready, fields } = model;
  const field = fields[key]!, colorKey = swatch?.key ?? '';
  const number = useControl(on, key, 'field'), slider = useControl(on, key, 'slider');
  const hex = colorKey ? fields[colorKey]!.text : '';
  return (
    <Field as="div" label={label}>
      <NumberSlider className={`hands-number-row${swatch ? ' hands-number-row--color' : ''}`} label={label} min={min} max={max} step={step} text={field.text} value={field.slider} error={field.error} disabled={!ready} required
        numberProps={{ 'data-field': key, 'aria-label': label, ref: number }} sliderProps={{ 'data-range': key, 'aria-label': `${label} slider`, ref: slider }}
        after={swatch ? (
          <span className="xrb-inline-icons">
            <Swatch label={`Choose ${swatch.label.toLowerCase()}`} data-color={colorKey} data-color-value={hex || undefined} color={ready ? hex : undefined} aria-pressed="true" disabled={!ready}
              onClick={event => on.swatch(colorKey, event.currentTarget)}
              onContextMenu={event => { if (!ready) return; event.preventDefault(); on.colorMenu(colorKey, event.currentTarget, { x: event.clientX, y: event.clientY }); }} />
          </span>
        ) : null} />
    </Field>
  );
}

function ShowToggle({ model, spec }: { model: AdjustmentsModel; spec: AdjustFieldSpec }) {
  const { key, label } = spec, control = useControl(model.on, key, 'field');
  return <Checkbox label={label} data-field={key} ref={control} checked={model.fields[key]!.checked} disabled={!model.ready} onChange={event => model.on.input(key, reading(event.currentTarget), 'field')} />;
}

/** The dialog's Display switches: the skeleton, and the mesh layer when there is one. */
function DisplayRow({ model }: { model: AdjustmentsModel }) {
  if (!model.display) return null;
  return (
    <div className="xrb-field-label">
      <div className="hands-display-toggles" role="group" aria-label="Display" data-hands-adjust-display="">
        {model.display.map(choice => (
          <Checkbox key={choice.key} label={choice.label} hint={choice.hint} checked={choice.checked} disabled={!choice.ready} onChange={event => model.on.display(choice.key, event.currentTarget.checked)} />
        ))}
      </div>
    </div>
  );
}

/**
 * The editor's form. On the Hands page (`setup`) Transform and Display are tabs beside Setup and follow the page's selected
 * tab; in the Apps dialog the editor's own tab, starting on Transform, decides.
 */
export function AdjustmentsForm({ prefix, setup, store }: { prefix: string; setup: boolean; store?: AdjustmentsStore['store'] }): ReactNode {
  const model = useAdjustments(store, prefix), page = useHandsPage();
  const tab = setup ? page.tab : model.tab, { on, recovery } = model;
  return (
    <>
      <Stack as="form" className="hands-adjustment-sections" aria-label="Hand adjustments" onSubmit={event => event.preventDefault()}>
        <Section className="xrb-sidebar-section" role="tabpanel" id={`${prefix}-panel-geometry`} aria-labelledby={`${prefix}-tab-geometry`} hidden={tab !== 'geometry'}>
          {TRANSFORM.map(spec => <NumberRow key={spec.key} spec={spec} model={model} />)}
        </Section>
        <Section className="xrb-sidebar-section" role="tabpanel" id={`${prefix}-panel-appearance`} aria-labelledby={`${prefix}-tab-appearance`} hidden={tab !== 'appearance'}>
          {setup ? <DisplayToggles /> : <DisplayRow model={model} />}
          {/* The skeleton's own options; dimmed and inert while the skeleton is not displayed. */}
          <div className={`hands-skeleton-group${model.skeletonOn ? '' : ' is-disabled'}`} data-skeleton-group inert={!model.skeletonOn}>
            <h2 className="hands-skeleton-heading">Skeleton</h2>
            <Field as="div" label="Show">
              <div className="hands-display-toggles" data-display-toggles role="group" aria-label="Show">
                {SHOW.map(spec => <ShowToggle key={spec.key} model={model} spec={spec} />)}
              </div>
            </Field>
            {SKELETON.map(spec => <NumberRow key={spec.key} spec={spec} model={model} />)}
          </div>
        </Section>
        <Recovery className="xrb-stack hands-adjustments-recovery" data-recovery="" hidden={!recovery.visible} withMessage message={recovery.text} messageAttributes={{ 'data-status': '' }}
          retryAttributes={{ 'data-action': 'retry' }} discardAttributes={{ 'data-action': 'discard' }} discard={recovery.discard} busy={recovery.busy} onRetry={on.retry} onDiscard={on.discard} />
      </Stack>
      <ColorMenu model={model} />
    </>
  );
}

/** The menu a right-click on a colour swatch opens: placed where the click was, closed by a press outside it. */
function ColorMenu({ model }: { model: AdjustmentsModel }) {
  const menu = useRef<HTMLDivElement>(null), { open, x, y, serial } = model.colorMenu, { on } = model;
  // The shared floating helpers own `hidden`, so a redraw cannot reopen a menu the person closed.
  useLayoutEffect(() => {
    const element = menu.current;
    if (!element) return;
    if (!open) { element.hidden = true; return; }
    element.hidden = false; positionFloating(element, { x, y });
    (element.firstElementChild as HTMLElement | null)?.focus();
  }, [open, x, y, serial]);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!menu.current?.contains(event.target as Node)) on.hideColorMenu(); };
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  }, [open, on]);
  return (
    <Menu ref={menu} label="Color" hidden onClose={() => on.hideColorMenu(true)}>
      <MenuItem data-color-action="copy" onClick={() => on.colorAction('copy')}>Copy color</MenuItem>
      <MenuItem data-color-action="paste" onClick={() => on.colorAction('paste')}>Paste color</MenuItem>
    </Menu>
  );
}

/** The tab strip of an editor that has no page strip to share (the Apps dialog); the first tab is Setup only beside a setup panel. */
export function AdjustmentTabs({ prefix, setup, store }: { prefix: string; setup: boolean; store?: AdjustmentsStore['store'] }): ReactNode {
  const model = useAdjustments(store, prefix);
  const specs: Array<{ key: string; label: string; panelId?: string }> = [...(setup ? [{ key: 'setup', label: 'Setup' }] : []), { key: 'geometry', label: 'Transform' }, { key: 'appearance', label: 'Display' }];
  for (const extra of model.extraTabs) {
    const at = specs.findIndex(spec => spec.key === extra.after);
    specs.splice(at < 0 ? specs.length : at + 1, 0, { key: extra.key, label: extra.label, panelId: extra.panelId });
  }
  const tabs: TabModel[] = specs.map(spec => ({ key: spec.key, label: spec.label, id: `${prefix}-tab-${spec.key}`, panelId: spec.panelId ?? `${prefix}-panel-${spec.key}`, dot: model.dots[spec.key]?.dot, dotLabel: model.dots[spec.key]?.label }));
  return <Tabs label="Hand adjustments" stripId="hands-adjustments" className="hands-adjustment-tabs" tabs={tabs} selected={model.tab} onSelect={model.on.selectTab} onOrdered={model.on.ordered} />;
}

/** Draws the editor's form into `root`; returns what takes it away. */
export const drawAdjustmentsForm = (root: HTMLElement, prefix: string, setup: boolean, store: AdjustmentsStore['store']) => mountInto(root, <AdjustmentsForm prefix={prefix} setup={setup} store={store} />);
/** Draws the tabs of an editor with no page strip into `host`, whose one child is the strip. */
export const drawAdjustmentTabs = (host: HTMLElement, prefix: string, setup: boolean, store: AdjustmentsStore['store']) => mountInto(host, <AdjustmentTabs prefix={prefix} setup={setup} store={store} />);
