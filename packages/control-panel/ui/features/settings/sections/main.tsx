import { IconButton } from '../../../design-system/components/index.ts';
import { PropertyField } from '../../../design-system/composites/index.ts';
import { registerSection, type SectionProps } from '../registry.ts';

/**
 * Domain, the one Desktop value that names where a built package keeps its data; a preset saves it with the rest. The tab
 * reads Other, but its key stays `main`, the name saved tab orders, Run values and presets already hold.
 */
function Other({ model }: SectionProps) {
  const { folder, ...domain } = model.main!;
  const open = folder
    ? <IconButton size="sm" icon="folder" label="Open folder" tooltip="Open folder" onClick={() => model.actions.openDomainFolder(folder)} />
    : undefined;
  return <div className="settings-grid"><PropertyField property={{ ...domain, trailingAction: open }} /></div>;
}

registerSection({ key: 'main', title: 'Other', when: (features, model) => features.includes('main') && !!model.main, Component: Other });
