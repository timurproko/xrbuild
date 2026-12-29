import { useLayoutEffect, useRef } from 'react';
import { ColorField, Field, Flex, Grid, NumberSlider, SelectField, Stack } from '../../../design-system/components/index.ts';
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
  const { ray, dot, preview } = model.pointer as PointerModel;
  return (
    <Grid className="settings-grid pointer-columns">
      <Stack>
        {ray.handRay || ray.colour ? (
          <section className="settings-subgroup" aria-labelledby="settings-pointer-ray-label">
            <Flex align="center" justify="between" gap={8}>
              <h3 className="ds-section-label" id="settings-pointer-ray-label">{ray.handRay ? 'Hand ray' : 'Ray'}</h3>
              {ray.handRay ? <RunSwitch f={ray.handRay} heading="settings-pointer-ray-label" /> : null}
            </Flex>
            {ray.colour ? <Grid className="settings-grid"><ColorField {...ray.colour} /></Grid> : null}
          </section>
        ) : null}
        <section className="settings-subgroup ds-section-divider" aria-labelledby="settings-pointer-dot-group-label">
          <Flex align="center" justify="between" gap={8}>
            <h3 className="ds-section-label" id="settings-pointer-dot-group-label">Dot</h3>
            <RunSwitch f={dot.toggle} heading="settings-pointer-dot-group-label" />
          </Flex>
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
        </section>
      </Stack>
      {preview ? <PointerPreview preview={preview} /> : null}
    </Grid>
  );
}

registerSection({
  key: 'pointer', title: 'Pointer', className: 'pointer-settings-group',
  when: (features, model) => features.includes('pointer') && !!model.pointer, Component: Pointer,
});
