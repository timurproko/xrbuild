import { SelectField } from '../blocks.tsx';
import { registerSection, type SectionProps } from '../registry.ts';
import { RunSwitch } from './general.tsx';

/** Saved Render choices; while the app runs the same controls apply to that run only. Adaptive FPS is a Run switch. */
function Render({ model }: SectionProps) {
  const { selects, switches = [], note } = model.render!;
  return (
    <div className="settings-grid">
      {selects.map(select => <SelectField key={select.name} {...select} />)}
      {note && <p className="inf-muted render-note" role="status" style={{ gridColumn: '1 / -1', margin: 0 }}>{note}</p>}
      {switches.map(f => <RunSwitch key={f.labelId} f={f} />)}
    </div>
  );
}

registerSection({ key: 'render', title: 'Render', className: 'rendering-settings-group', when: (_features, model) => !!model.render, Component: Render });
