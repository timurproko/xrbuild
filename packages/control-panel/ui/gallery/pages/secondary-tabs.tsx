import { useState } from 'react';
import { SecondaryTabs, Text } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

function Sides({ idPrefix, off }: { idPrefix: string; off?: boolean }) {
  const [selected, setSelected] = useState('left');
  return <>
    <SecondaryTabs label="Sides" idPrefix={idPrefix} selected={selected} onSelect={setSelected}
      tabs={[{ key: 'left', label: 'Left', panelId: `${idPrefix}panel` }, { key: 'right', label: 'Right', panelId: `${idPrefix}panel` }, ...(off ? [{ key: 'off', label: 'Off', disabled: true }] : [])]} />
    <Text variant="help" as="p" id={`${idPrefix}panel`} role="tabpanel" aria-labelledby={`${idPrefix}${selected}`}>Shown: {selected}</Text>
  </>;
}

export default definePage({
  description: 'A small switch between the views of one section, such as Left and Right, under a card\'s own tabs.',
  usedIn: 'Settings card (Controllers)',
  variants: [
    { label: 'Sides', node: <Sides idPrefix="design-sides-" /> },
    { label: 'Disabled', node: <Sides idPrefix="design-sides-off-" off /> },
  ],
  usage: {
    import: "import { SecondaryTabs } from '/design-system/components/index.ts';",
    code: '<SecondaryTabs label="Sides" tabs={tabs} selected={side} onSelect={setSide} />',
    live: <Sides idPrefix="design-sides-usage-" />,
  },
});
