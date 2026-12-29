import { useLayoutEffect, useRef } from 'react';
import { ColorField, Field, Grid, NumberSlider, Section, SelectField, Stack } from '../../../design-system/components/index.ts';
import { registerSection, type SectionProps } from '../registry.ts';
import type { PointerModel, PointerPreviewState } from '../../../state/types.ts';
import { createPointerPreview, POINTER_PREVIEW_SIZE } from '../../apps/pointer-preview.ts';
import { RunSwitch } from './general.tsx';

function PointerPreview({ preview }: { preview: PointerPreviewState }) {
  const canvas = useRef<HTMLCanvasElement>(null), latest = useRef(preview);
  const drawing = useRef<ReturnType<typeof createPointerPreview> | null>(null);
  latest.current = preview;
  useLayoutEffect(() => {
    const element = canvas.current!;
    const view = createPointerPreview(element, latest.current);
    drawing.current = view;
    const form = element.closest('form');
    const drag = (event: Event) => {
      const input = event.target as HTMLInputElement;
      if (!input.hasAttribute('data-pointer-dot-scale-preview')) return;
      const settings = latest.current;
      view.show({ ...settings, look: { ...settings.look, dotScale: input.valueAsNumber } });
    };
    form?.addEventListener('input', drag);
    return () => { form?.removeEventListener('input', drag); view.dispose(); drawing.current = null; };
  }, []);
  useLayoutEffect(() => { drawing.current?.show(preview); }, [preview]);
  return <canvas ref={canvas} className="pointer-preview-canvas" role="img" aria-label="Pointer preview" {...POINTER_PREVIEW_SIZE} />;
}

function Pointer({ model }: SectionProps) {
  const { sources, rayColour, dot, preview } = model.pointer as PointerModel;
  return (
    <Grid className="settings-grid pointer-columns">
      <Stack>
        <Section title="Sources" className="settings-subgroup">
          <Grid className="settings-grid">
            {sources.controllerModels ? <SelectField {...sources.controllerModels} /> : null}
            {sources.handRay ? <RunSwitch f={sources.handRay} sync /> : null}
          </Grid>
        </Section>
        <Section title="Ray pointer" className="settings-subgroup ds-section-divider">
          <Grid className="settings-grid">
            <ColorField {...rayColour} />
            <RunSwitch f={dot.toggle} sync />
          </Grid>
          {dot.fields ? (
            <>
              <Grid className="settings-grid">
                <SelectField label="Style" {...dot.fields.style} />
                <ColorField {...dot.fields.colour} />
              </Grid>
              <Field as="div" label={<span id="settings-pointer-dot-scale-label">Scale</span>}>
                <NumberSlider className="cursor-scale-row" label="Scale" name={dot.fields.scale.name} min={dot.fields.scale.min} max={dot.fields.scale.max}
                  step={dot.fields.scale.step} defaultValue={dot.fields.scale.value} disabled={dot.fields.scale.disabled} required fill={false}
                  numberProps={{ id: 'settings-pointer-dot-scale', 'aria-labelledby': 'settings-pointer-dot-scale-label', 'aria-label': undefined }}
                  sliderProps={{ 'aria-label': 'Dot scale slider', 'data-pointer-dot-scale-preview': '' }} />
              </Field>
            </>
          ) : null}
        </Section>
      </Stack>
      {preview ? <PointerPreview preview={preview} /> : null}
    </Grid>
  );
}

registerSection({
  key: 'pointer', title: 'Pointer', className: 'pointer-settings-group',
  when: (features, model) => features.includes('pointer') && !!model.pointer, Component: Pointer,
});
