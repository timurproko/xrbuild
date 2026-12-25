import { Field, NumberSlider, SelectField, Switch, tip } from '../../../design-system/components/index.ts';
import { registerSection, type SectionProps } from '../registry.ts';

function Mouse({ model }: SectionProps) {
  const { cursor, preview, scale, dot } = model.mouse!;
  const bounds = { min: scale.min, max: scale.max, step: scale.step };
  // Row 1: Cursor and its preview fill the first column, Scale the second. Row 2 (Ring's Dot) starts under Cursor.
  return (
    <div className="settings-grid">
      <div className="cursor-first">
        <SelectField label="Cursor" {...cursor} />
        <div className="xrb-field-label cursor-preview-field" aria-hidden="true">
          <span className="cursor-preview-spacer">&nbsp;</span>
          <span className="cursor-preview" data-cursor-preview={preview.shown} {...tip(preview.title)}>
            <span className="cursor-preview-mark">{preview.image ? <img src={preview.image.src} data-ratio={preview.image.ratio} alt="" /> : null}</span>
          </span>
        </div>
      </div>
      <Field as="div" label={<span id="settings-cursor-scale-label">Scale</span>}>
        <NumberSlider className="cursor-scale-row" label="cursorScale" name="cursorScale" {...bounds} defaultValue={scale.value} required fill={false}
          numberProps={{ id: 'settings-cursor-scale', 'aria-labelledby': 'settings-cursor-scale-label', 'aria-label': undefined }}
          sliderProps={{ 'data-cursor-scale-range': '', 'aria-label': 'Scale slider' }} />
      </Field>
      {dot ? (
        <div className="cursor-options">
          <Field as="div" label={<span id="settings-cursor-dot-label">Dot</span>}>
            <span className="settings-debug-switch">
              <Switch name="cursorDot" id="settings-cursor-dot" aria-labelledby="settings-cursor-dot-label" data-no-tooltip="" defaultChecked={dot.on} />
            </span>
          </Field>
        </div>
      ) : null}
    </div>
  );
}

registerSection({
  key: 'mouse', title: 'Mouse', className: 'cursor-settings-group',
  when: (features, model) => features.includes('mouse') && !!model.mouse, Component: Mouse,
});
