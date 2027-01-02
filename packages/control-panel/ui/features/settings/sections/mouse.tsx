import { Field, NumberSlider, Select, SelectField, tip } from '../../../design-system/components/index.ts';
import type { MouseModel } from '../../../state/types.ts';
import { registerSection, type SectionProps } from '../registry.ts';

function RingStyle({ ring }: { ring: NonNullable<MouseModel['ring']> }) {
  const { label, ...style } = ring;
  return <Select swatch {...style} buttonAttributes={{ 'aria-label': label }} />;
}

function Mouse({ model }: SectionProps) {
  const { cursor, preview, scale, ring } = model.mouse!;
  const bounds = { min: scale.min, max: scale.max, step: scale.step };
  // Cursor and its preview fill the first column, Scale the second. Ring's preview is also the button of its style menu,
  // Ring or Ring with dot, as the Pointer tab's dot style item is; another cursor's preview is a picture alone.
  return (
    <div className="settings-grid">
      <div className="cursor-first">
        <SelectField label="Cursor" {...cursor} />
        <div className="ds-field-label cursor-preview-field" aria-hidden={ring ? undefined : true}>
          <span className="cursor-preview-spacer" aria-hidden="true">&nbsp;</span>
          <span className="cursor-preview" data-cursor-preview={preview.shown} {...(ring ? {} : tip(preview.title))}>
            <span className="cursor-preview-mark" aria-hidden="true">{preview.image ? <img src={preview.image.src} data-ratio={preview.image.ratio} alt="" /> : null}</span>
            {ring ? <RingStyle ring={ring} /> : null}
          </span>
        </div>
      </div>
      <Field as="div" label={<span id="settings-cursor-scale-label">Scale</span>}>
        <NumberSlider className="cursor-scale-row" label="cursorScale" /* label-case: value */ name="cursorScale" {...bounds} defaultValue={scale.value} required fill={false}
          numberProps={{ id: 'settings-cursor-scale', 'aria-labelledby': 'settings-cursor-scale-label', 'aria-label': undefined }}
          sliderProps={{ 'data-cursor-scale-range': '', 'aria-label': 'Scale slider' }} />
      </Field>
    </div>
  );
}

registerSection({
  key: 'mouse', title: 'Mouse', className: 'cursor-settings-group',
  when: (features, model) => features.includes('mouse') && !!model.mouse, Component: Mouse,
});
