import { useLayoutEffect, useRef } from 'react';
import { ColorSwatch, Field, Flex, Grid, NumberSlider, Section, Select, SelectField, Stack, Switch } from '../../../design-system/components/index.ts';
import { registerSection, type SectionProps } from '../registry.ts';
import type { PointerModel, PointerPreviewState } from '../../../state/types.ts';
import { createPointerPreview, POINTER_PREVIEW_SIZE } from '../../apps/pointer-preview.ts';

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
  return <canvas ref={canvas} className="pointer-illustration" role="img" aria-label="Pointer preview" {...POINTER_PREVIEW_SIZE} />;
}

/** The Controller switch at the right of its heading, as AI's is. */
function ControllerSwitch({ f }: { f: NonNullable<PointerModel['controller']> }) {
  const input = useRef<HTMLInputElement>(null);
  // Each redraw shows the saved value, so a save that fails puts the switch back.
  useLayoutEffect(() => { if (input.current) input.current.checked = f.checked; });
  const hint = 'Draws a model of each controller, its buttons moving. Its ray is chosen in Ray pointer, Mode.';
  return <Switch bare ref={input} {...f.attributes} aria-label={f.label} aria-description={hint} hint={hint} defaultChecked={f.checked} disabled={f.disabled} />;
}

function Pointer({ model }: SectionProps) {
  const { controller, ray, dot, preview } = model.pointer as PointerModel;
  const { label: styleLabel, ...style } = dot.style;
  const divider = (shown: boolean) => `settings-subgroup${shown ? ' ds-section-divider' : ''}`;
  return (
    <Grid className="settings-grid pointer-layout">
      <Stack>
        {controller ? <Section title="Controller" className={divider(false)} headingClass="label" headingAction={<ControllerSwitch f={controller} />} /> : null}
        <Section title="Ray pointer" className={divider(!!controller)} headingClass="label">
          <Grid className="settings-grid pointer-mode-row">
            <SelectField label="Mode" labelId="settings-pointer-mode-label" {...ray.mode}
              after={<Flex as="span" gap={12} wrap={false}>
                <ColorSwatch name={ray.colour.name} value={ray.colour.value} label={ray.colour.swatchLabel} disabled={ray.colour.disabled} />
                {/* Dot's style item's place, empty, so both Modes end together and both colour circles share a column. */}
                <span className="ds-select-swatch" aria-hidden="true" />
              </Flex>} />
          </Grid>
        </Section>
        <Section title="Dot" className={divider(true)} headingClass="label">
          <Grid className="settings-grid pointer-mode-row">
            <SelectField label="Mode" labelId="settings-pointer-dot-mode-label" {...dot.mode}
              after={<Flex as="span" gap={12} wrap={false}>
                <ColorSwatch name={dot.colour.name} value={dot.colour.value} label={dot.colour.swatchLabel} disabled={dot.colour.disabled} />
                <Select swatch {...style} buttonAttributes={{ 'aria-label': styleLabel }} />
              </Flex>} />
          </Grid>
          <Field as="div" label={<span id="settings-pointer-dot-scale-label">Scale</span>}>
            <NumberSlider className="cursor-scale-row" label="Scale" name={dot.scale.name} min={dot.scale.min} max={dot.scale.max}
              step={dot.scale.step} defaultValue={dot.scale.value} disabled={dot.scale.disabled} required
              numberProps={{ id: 'settings-pointer-dot-scale', 'aria-labelledby': 'settings-pointer-dot-scale-label', 'aria-label': undefined }}
              sliderProps={{ 'aria-label': 'Dot scale slider', 'data-pointer-dot-scale-preview': '' }} />
          </Field>
        </Section>
      </Stack>
      <PointerPreview preview={preview} />
    </Grid>
  );
}

registerSection({
  key: 'pointer', title: 'Pointer', className: 'pointer-settings-group',
  when: (features, model) => features.includes('pointer') && !!model.pointer, Component: Pointer,
});
