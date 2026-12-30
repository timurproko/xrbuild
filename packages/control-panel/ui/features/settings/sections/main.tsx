import { PropertyField } from '../../../design-system/composites/index.ts';
import { registerSection, type SectionProps } from '../registry.ts';

/** Domain, the one Desktop value that names where a built package keeps its data; a preset saves it with the rest. */
function Main({ model }: SectionProps) {
  return <div className="settings-grid"><PropertyField property={model.main!} /></div>;
}

registerSection({ key: 'main', title: 'Main', when: (features, model) => features.includes('main') && !!model.main, Component: Main });
