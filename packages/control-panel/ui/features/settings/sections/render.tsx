import { useEffect, useRef } from 'react';
import { CompactFields, Field, Grid, NumberInput, SelectField, packFields, tip } from '../../../design-system/components/index.ts';
import { PropertyField } from '../../../design-system/composites/index.ts';
import { registerSection, type SectionProps } from '../registry.ts';
import type { GovernorStepperModel, RenderModel } from '../../../state/types.ts';
import { RunSwitch } from './general.tsx';
import { draw as drawRenderPreview } from '../../apps/render-preview.ts';

/** A Sync render with tracking stepper: the number is the form field, with its unit in the label. */
function GovernorStepper({ s }: { s: GovernorStepperModel }) {
  const labelId = `settings-${s.name}-label`;
  return (
    <Field as="div" label={<span id={labelId} data-tooltip={s.tooltip}>{`${s.label}, ${s.unit}`}</span>}>
      <span className="governor-stepper" {...tip(s.tooltip)}>
        <NumberInput label={s.label} name={s.name} id={`settings-${s.name}`} aria-labelledby={labelId} min={s.min} max={s.max} step={s.step}
          defaultValue={s.value} required disabled={s.disabled} {...s.attributes} />
      </span>
    </Field>
  );
}

/** FPS: the Sync render with tracking switch, then its three steppers sharing the column beside it. */
function AdaptiveFps({ toggle, steppers }: NonNullable<RenderModel['syncRender']>) {
  return (
    <section className="ds-stack settings-subgroup ds-section-divider adaptive-fps-settings" aria-labelledby="settings-adaptive-fps-label">
      <h3 className="ds-section-label" id="settings-adaptive-fps-label">FPS</h3>
      <Grid className="settings-grid">
        <RunSwitch f={toggle} />
        {steppers.length ? <CompactFields className="governor-steppers">{steppers.map(s => <GovernorStepper key={s.name} s={s} />)}</CompactFields> : null}
      </Grid>
    </section>
  );
}

/** Upscaler: Resolution, the share of each eye the 3D scene is drawn at, and Type, how it is enlarged. */
function Upscaler({ selects }: { selects: NonNullable<RenderModel['upscaler']> }) {
  return (
    <section className="ds-stack settings-subgroup ds-section-divider upscaler-settings" aria-labelledby="settings-upscaler-label">
      <h3 className="ds-section-label" id="settings-upscaler-label">Upscaler</h3>
      <Grid className="settings-grid">
        {selects.map(select => <SelectField key={select.name} {...select} />)}
      </Grid>
    </section>
  );
}

const PREVIEW_TIP = "One eye's view at this Foveation. The inset shows one edge's pixels at this Render scale and Anti-aliasing; Foveation's blocks get smaller as Render scale rises. Blocks are enlarged so they show at this size. Press to compare with Foveation 0.";
const UNSUPPORTED_PREVIEW_TIP = "One eye's view. The inset shows one edge's pixels at this Render scale and Anti-aliasing. This headset browser cannot change foveation, so the edges are not drawn coarser.";

/** One canvas survives the card's redraws, as the Pointer tab's preview does, so a saved choice never blanks it. */
let keptCanvas: HTMLCanvasElement | null = null;

/**
 * One eye's view with Foveation's coarser edges and a Render scale pixel inset. It follows the fields before they are
 * saved (the slider while it drags, typed values, the arrows, a Render scale pick); pressing it shows Foveation 0.
 */
function RenderPreview({ unsupported }: { unsupported: boolean }) {
  const holder = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = holder.current!, form = element.closest('form');
    if (!keptCanvas) {
      keptCanvas = document.createElement('canvas');
      keptCanvas.className = 'render-preview-canvas'; keptCanvas.setAttribute('role', 'img'); keptCanvas.setAttribute('aria-label', 'Render preview');
    }
    const canvas = keptCanvas;
    element.append(canvas);
    let pressed = false;
    const field = (name: string) => form?.querySelector<HTMLInputElement>(`input[name="${name}"]`);
    const draw = () => {
      const scale = Number(field('rendering.renderScale')?.value) || 1, value = Number(field('rendering.foveation')?.value) || 0;
      const antialias = field('rendering.antialias')?.value || 'auto';
      drawRenderPreview(canvas, { scale, antialias, foveation: pressed || unsupported ? 0 : value });
    };
    const press = (event: PointerEvent) => { if (unsupported) return; canvas.setPointerCapture?.(event.pointerId); pressed = true; draw(); };
    const release = () => { if (pressed) { pressed = false; draw(); } };
    form?.addEventListener('input', draw); form?.addEventListener('change', draw);
    canvas.addEventListener('pointerdown', press); canvas.addEventListener('pointerup', release); canvas.addEventListener('pointercancel', release); canvas.addEventListener('lostpointercapture', release);
    const watch = new ResizeObserver(draw); watch.observe(canvas);
    draw();
    return () => {
      form?.removeEventListener('input', draw); form?.removeEventListener('change', draw);
      canvas.removeEventListener('pointerdown', press); canvas.removeEventListener('pointerup', release); canvas.removeEventListener('pointercancel', release); canvas.removeEventListener('lostpointercapture', release);
      watch.disconnect(); canvas.remove();
    };
  }, [unsupported]);
  return <div ref={holder} className="render-preview" {...tip(unsupported ? UNSUPPORTED_PREVIEW_TIP : PREVIEW_TIP)} />;
}

/**
 * Saved Render choices, dropdowns a column each and switches two or three to a column, then the Upscaler and FPS
 * sections; while the app runs the same controls apply to that run only. Sync render with tracking is a Run switch.
 */
function Render({ model }: SectionProps) {
  const { selects, foveation, upscaler = [], switches = [], syncRender } = model.render!;
  const fields = packFields([
    ...selects.map(select => ({ key: select.name, compact: false, node: <SelectField {...select} /> })),
    ...(foveation ? [{ key: foveation.name, compact: false, node: <PropertyField property={foveation} /> }] : []),
    ...switches.map(f => ({ key: f.labelId, compact: true, node: <RunSwitch f={f} /> })),
  ]);
  return (
    <>
      {foveation ? (
        <div className="render-columns">
          <div className="render-settings">{fields}</div>
          <RenderPreview unsupported={!!foveation.disabled} />
        </div>
      ) : <Grid className="settings-grid">{fields}</Grid>}
      {upscaler.length ? <Upscaler selects={upscaler} /> : null}
      {syncRender ? <AdaptiveFps {...syncRender} /> : null}
    </>
  );
}

registerSection({ key: 'render', title: 'Render', className: 'rendering-settings-group', when: (_features, model) => !!model.render, Component: Render });
