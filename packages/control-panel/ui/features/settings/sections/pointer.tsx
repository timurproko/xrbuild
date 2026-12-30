import { useLayoutEffect, useRef } from 'react';
import { ColorField, Field, Grid, NumberSlider, Section, SelectField, Stack, Switch } from '../../../design-system/components/index.ts';
import { registerSection, type SectionProps } from '../registry.ts';
import type { PointerModel, PointerPreviewState, RunSwitchModel } from '../../../state/types.ts';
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

/** A group's on and off, at the right of its heading as AI's is; `hint` says what it turns on. */
function GroupSwitch({ f, label, hint }: { f: RunSwitchModel; label: string; hint: string }) {
  const input = useRef<HTMLInputElement>(null);
  // Each redraw shows the saved value, so a save that fails puts the switch back.
  useLayoutEffect(() => { if (input.current) input.current.checked = f.checked; });
  return <Switch bare ref={input} {...f.attributes} aria-label={label} aria-description={hint} hint={hint} defaultChecked={f.checked} disabled={f.disabled} />;
}

function Pointer({ model }: SectionProps) {
  const { controller, ray, dot, preview } = model.pointer as PointerModel;
  const divider = (shown: boolean) => `settings-subgroup${shown ? ' ds-section-divider' : ''}`;
  return (
    <Grid className="settings-grid pointer-layout">
      <Stack>
        {controller ? <Section title="Controller" className={divider(false)}>
          <Grid className="settings-grid"><SelectField {...controller} /></Grid>
        </Section> : null}
        {ray ? <Section title="Ray pointer" className={divider(!!controller)} headingClass="label"
          headingAction={ray.toggle ? <GroupSwitch f={ray.toggle} label="Ray pointer" hint="Hand ray: tracked hands point at controls out of reach. Controllers always point." /> : null}>
          {ray.colour ? <Grid className="settings-grid"><ColorField {...ray.colour} /></Grid> : null}
        </Section> : null}
        <Section title="Dot" className={divider(!!controller || !!ray)} headingClass="label"
          headingAction={<GroupSwitch f={dot.toggle} label="Dot" hint="A dot where a ray meets a control." />}>
          {dot.fields ? (
            <>
              <Grid className="settings-grid">
                <ColorField {...dot.fields.colour} />
                <SelectField label="Style" {...dot.fields.style} />
              </Grid>
              <Field as="div" label={<span id="settings-pointer-dot-scale-label">Scale</span>}>
                <NumberSlider className="cursor-scale-row" label="Scale" name={dot.fields.scale.name} min={dot.fields.scale.min} max={dot.fields.scale.max}
                  step={dot.fields.scale.step} defaultValue={dot.fields.scale.value} disabled={dot.fields.scale.disabled} required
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
