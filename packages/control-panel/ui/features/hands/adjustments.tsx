// The Hands adjustment editor's markup: the Transform and Display tabs' fields, the recovery block, the tab strip the
// Apps dialog needs when no page strip exists, and the colour context menu. The editor (hands-adjustments.js) reads and
// writes these controls by their data attributes, so each one carries the attribute it looks for.
import type { ReactNode } from 'react';
import { Checkbox, Field, NumberSlider, Section, Stack, Swatch, Tabs, type TabModel } from '../../design-system/components/index.ts';
import { MenuItem, Recovery } from '../../design-system/composites/index.ts';
import { mountInto } from '../../shared/mount.tsx';
import { DisplayToggles } from './display.tsx';
import { useHandsPage } from '../../state/hands-page-store.ts';

interface NumberSpec { key: string; label: string; min: number; max: number; step: number; swatch?: { key: string; label: string } }

const TRANSFORM: NumberSpec[] = [
  { key: 'offsetMm.x', label: 'X (mm)', min: -150, max: 150, step: 1 },
  { key: 'offsetMm.y', label: 'Y (mm)', min: -150, max: 150, step: 1 },
  { key: 'offsetMm.z', label: 'Z (mm)', min: -150, max: 150, step: 1 },
  { key: 'sizeFactor', label: 'Size', min: 0.5, max: 1.5, step: 0.01 },
];
const SKELETON: NumberSpec[] = [
  { key: 'appearance.jointDiameterMm', label: 'Joint diameter (mm)', min: 1, max: 40, step: 1, swatch: { key: 'jointColorLinear', label: 'Joint color' } },
  { key: 'appearance.boneDiameterMm', label: 'Bone diameter (mm)', min: 1, max: 30, step: 1, swatch: { key: 'boneColorLinear', label: 'Bone color' } },
  { key: 'appearance.opacity', label: 'Skeleton opacity', min: 0, max: 1, step: 0.001 },
  { key: 'appearance.shininess', label: 'Skeleton shininess', min: 0, max: 1, step: 0.01 },
  { key: 'appearance.indicatorDiameterMm', label: 'Indicator diameter (mm)', min: 1, max: 60, step: 1, swatch: { key: 'indicatorColorLinear', label: 'Indicator color' } },
  { key: 'appearance.indicatorOpacity', label: 'Indicator opacity', min: 0, max: 1, step: 0.01 },
];
const SHOW = [['showJoints', 'Joints'], ['showBones', 'Bones'], ['showPinchGrabIndicator', 'Pinch/grab']];

/** A number with its slider (and swatch). The editor links the two by `data-field` and `data-range`. */
function NumberRow({ spec }: { spec: NumberSpec }) {
  const { key, label, min, max, step, swatch } = spec;
  const colorKey = swatch ? `appearance.${swatch.key}` : '';
  return (
    <Field as="div" label={label}>
      <NumberSlider className={`hands-number-row${swatch ? ' hands-number-row--color' : ''}`} label={label} min={min} max={max} step={step} defaultValue="" required
        numberProps={{ 'data-field': key, 'aria-label': label }} sliderProps={{ 'data-range': key, 'aria-label': `${label} slider` }}
        after={swatch ? (
          <span className="xrb-inline-icons">
            <input type="color" data-field={colorKey} aria-label={swatch.label} hidden />
            <Swatch label={`Choose ${swatch.label.toLowerCase()}`} data-color={colorKey} aria-pressed="true" />
          </span>
        ) : null} />
    </Field>
  );
}

/**
 * The editor's form. On the Hands page (`setup`) Transform and Display are tabs beside Setup and follow the page's selected
 * tab; in the Apps dialog the editor shows and hides them itself, starting on Transform.
 */
export function AdjustmentsForm({ prefix, setup }: { prefix: string; setup: boolean }): ReactNode {
  const { tab } = useHandsPage();
  return (
    <Stack as="form" className="hands-adjustment-sections" aria-label="Hand adjustments">
      <Section className="xrb-sidebar-section" role="tabpanel" id={`${prefix}-panel-geometry`} aria-labelledby={`${prefix}-tab-geometry`} hidden={setup ? tab !== 'geometry' : false}>
        {TRANSFORM.map(spec => <NumberRow key={spec.key} spec={spec} />)}
      </Section>
      <Section className="xrb-sidebar-section" role="tabpanel" id={`${prefix}-panel-appearance`} aria-labelledby={`${prefix}-tab-appearance`} hidden={setup ? tab !== 'appearance' : true}>
        {setup ? <DisplayToggles /> : null}
        {/* The skeleton's own options; dimmed and inert while the skeleton is not displayed. */}
        <div className="hands-skeleton-group" data-skeleton-group>
          <h2 className="hands-skeleton-heading">Skeleton</h2>
          <Field as="div" label="Show">
            <div className="hands-display-toggles" data-display-toggles role="group" aria-label="Show">
              {SHOW.map(([key, label]) => <Checkbox key={key} label={label} data-field={`appearance.${key}`} />)}
            </div>
          </Field>
          {SKELETON.map(spec => <NumberRow key={spec.key} spec={spec} />)}
        </div>
        {/* The preset's mesh colour and brightness: edited from the Mesh tab's layer card, saved and delivered like the rest. */}
        <span className="hands-mesh-appearance" hidden>
          <input type="color" data-field="appearance.meshColorLinear" aria-label="Mesh color" hidden /><span data-color="appearance.meshColorLinear" />
          <input type="number" data-field="appearance.meshBrightness" aria-label="Mesh brightness" min={0} max={2} step="any" required hidden />
        </span>
      </Section>
      <Recovery className="xrb-stack hands-adjustments-recovery" data-recovery="" hidden withMessage messageAttributes={{ 'data-status': '' }}
        retryAttributes={{ 'data-action': 'retry' }} discardAttributes={{ 'data-action': 'discard' }} />
    </Stack>
  );
}

/** The tab strip of an editor that has no page strip to adopt (the Apps dialog); the first tab is Setup only beside a setup panel. */
export function AdjustmentTabs({ prefix, setup }: { prefix: string; setup: boolean }): ReactNode {
  const specs = [...(setup ? [['setup', 'Setup']] : []), ['geometry', 'Transform'], ['appearance', 'Display']];
  const tabs: TabModel[] = specs.map(([key, label]) => ({ key: key!, label: label!, id: `${prefix}-tab-${key}`, panelId: `${prefix}-panel-${key}` }));
  // The editor selects the tabs and reads their keys itself, so the strip only draws them.
  return <Tabs label="Hand adjustments" stripId="hands-adjustments" className="hands-adjustment-tabs" tabs={tabs} selected={tabs[0]!.key} keys={false} />;
}

/** The menu a right-click on a colour swatch opens. */
export function ColorMenuItems(): ReactNode {
  return (
    <>
      <MenuItem data-color-action="copy">Copy color</MenuItem>
      <MenuItem data-color-action="paste">Paste color</MenuItem>
    </>
  );
}

/** Draws the editor's form into `root`; returns what takes it away. */
export const drawAdjustmentsForm = (root: HTMLElement, prefix: string, setup: boolean) => mountInto(root, <AdjustmentsForm prefix={prefix} setup={setup} />);
/** Draws the tabs of an editor with no page strip into `host`, whose one child is the strip. */
export const drawAdjustmentTabs = (host: HTMLElement, prefix: string, setup: boolean) => mountInto(host, <AdjustmentTabs prefix={prefix} setup={setup} />);
/** Fills the colour menu's element. */
export const drawColorMenu = (menu: HTMLElement) => mountInto(menu, <ColorMenuItems />);
