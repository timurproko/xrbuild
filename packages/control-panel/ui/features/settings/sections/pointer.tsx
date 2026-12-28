import { useEffect, useRef } from 'react';
import { ColorField, Field, NumberSlider, SelectField, Switch } from '../../../design-system/components/index.ts';
import { registerSection, type SectionProps } from '../registry.ts';
import type { PointerModel } from '../../../state/types.ts';
import type { PointerPreviewState } from '../../apps/pointer-preview.d.ts';
import { RunSwitch } from './general.tsx';

type PreviewView = { show(state: PointerPreviewState): void; dispose(): void };
/**
 * One preview survives the card's redraws: every saved choice redraws the settings, and a new WebGL view each time would reload
 * the controller model and flash. It is released once no redraw has put it back for a moment.
 */
let kept: { canvas: HTMLCanvasElement; view: PreviewView | null; state: PointerPreviewState; release?: ReturnType<typeof setTimeout> } | null = null;
const RELEASE_AFTER_MS = 2000;

function keptPreview(state: PointerPreviewState) {
  if (!kept) {
    const canvas = document.createElement('canvas'), mine = { canvas, view: null as PreviewView | null, state, release: undefined as ReturnType<typeof setTimeout> | undefined };
    canvas.className = 'pointer-preview-canvas'; canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', 'Pointer preview');
    kept = mine;
    // The preview loads on first use: a page without three.js (or a failed load) still draws the settings.
    void import('../../apps/pointer-preview.js').then(module => {
      if (kept !== mine) return;
      mine.view = module.createPointerPreview(canvas); mine.view.show(mine.state);
    }).catch(() => { /* the settings still work without the preview */ });
  }
  clearTimeout(kept.release); kept.release = undefined; kept.state = state; kept.view?.show(state);
  return kept;
}

/** The runtime's own ray, dot and controller model in a small three.js view. While Scale moves it follows the slider, before the value is saved. */
function PointerPreview({ preview }: { preview: PointerPreviewState }) {
  const holder = useRef<HTMLDivElement>(null), latest = useRef(preview);
  latest.current = preview;
  useEffect(() => {
    const element = holder.current, form = element?.closest('form'), mine = keptPreview(latest.current);
    element?.append(mine.canvas);
    const drag = (event: Event) => {
      const input = event.target as HTMLInputElement;
      if (input.type !== 'range' || !input.closest('.pointer-scale-row')) return;
      mine.view?.show({ ...latest.current, look: { ...latest.current.look, dotScale: Number(input.value) } });
    };
    form?.addEventListener('input', drag);
    return () => {
      form?.removeEventListener('input', drag);
      mine.canvas.remove();
      mine.release = setTimeout(() => { if (kept === mine) { kept = null; mine.view?.dispose(); } }, RELEASE_AFTER_MS);
    };
  }, []);
  useEffect(() => { if (kept) keptPreview(preview); }, [preview]);
  return <div ref={holder} className="pointer-preview-host" />;
}

function Pointer({ model }: SectionProps) {
  const { ray, dot, preview } = model.pointer as PointerModel;
  const rowOne = ray.models || ray.colour, rowTwo = ray.handRay || ray.dot;
  return (
    <div className="pointer-columns">
      <div className="pointer-settings">
        <section className="ds-stack settings-subgroup pointer-group" aria-labelledby="settings-pointer-ray-label">
          <h3 className="ds-section-label" id="settings-pointer-ray-label">Ray</h3>
          {rowOne ? (
            <div className="cursor-first">
              {ray.models ? <SelectField {...ray.models} /> : null}
              {ray.colour ? <ColorField label={ray.colour.label} name={ray.colour.name} value={ray.colour.value} /> : null}
            </div>
          ) : null}
          {rowTwo ? (
            <div className="cursor-options">
              {ray.handRay ? <RunSwitch f={ray.handRay} /> : null}
              {ray.dot ? (
                <Field as="div" label={<span id="settings-pointer-ray-dot-label">Dot</span>}>
                  <span className="settings-debug-switch">
                    <Switch name={ray.dot.name} id="settings-pointer-ray-dot" aria-labelledby="settings-pointer-ray-dot-label" data-no-tooltip="" defaultChecked={ray.dot.on} />
                  </span>
                </Field>
              ) : null}
            </div>
          ) : null}
        </section>
        {dot ? (
          <section className="ds-stack settings-subgroup ds-section-divider pointer-group" aria-labelledby="settings-pointer-dot-group-label">
            <h3 className="ds-section-label" id="settings-pointer-dot-group-label">Dot</h3>
            <div className="cursor-first">
              <SelectField label="Style" {...dot.style} />
              <ColorField label={dot.colour.label} name={dot.colour.name} value={dot.colour.value} />
            </div>
            <Field as="div" label={<span id="settings-pointer-dot-scale-label">Scale</span>}>
              <NumberSlider className="cursor-scale-row pointer-scale-row" label={dot.scale.name} name={dot.scale.name} min={dot.scale.min} max={dot.scale.max} step={dot.scale.step}
                defaultValue={dot.scale.value} required fill={false}
                numberProps={{ id: 'settings-pointer-dot-scale', 'aria-labelledby': 'settings-pointer-dot-scale-label', 'aria-label': undefined }} sliderProps={{ 'aria-label': 'Dot scale slider' }} />
            </Field>
          </section>
        ) : null}
      </div>
      {preview ? <div className="pointer-preview"><PointerPreview preview={preview} /></div> : null}
    </div>
  );
}

registerSection({
  key: 'pointer', title: 'Pointer', className: 'pointer-settings-group',
  when: (features, model) => features.includes('pointer') && !!model.pointer, Component: Pointer,
});
