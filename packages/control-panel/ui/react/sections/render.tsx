import { SelectField } from '../blocks.tsx';
import { registerSection, type SectionProps } from '../registry.ts';

/** Saved Render choices; while the app runs the same controls apply to that run only. */
function Render({ model }: SectionProps) {
  const { selects } = model.render!;
  return <div className="settings-grid">{selects.map(select => <SelectField key={select.name} {...select} />)}</div>;
}

registerSection({ key: 'render', title: 'Render', className: 'rendering-settings-group', when: (_features, model) => !!model.render, Component: Render });
