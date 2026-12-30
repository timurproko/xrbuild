import { useState } from 'react';
import { Segmented, SegmentedButton } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

function Choice({ disabled = false, locked = false, selected }: { disabled?: boolean; locked?: boolean; selected: string | null }) {
  const [current, setCurrent] = useState(selected);
  return (
    <Segmented label="Platform" locked={locked}>
      {['Desktop', 'Station', 'Headset'].map(name => (
        <SegmentedButton key={name} selected={current === name} disabled={disabled || locked} onClick={() => setCurrent(name)}>{name}</SegmentedButton>
      ))}
    </Segmented>
  );
}

export default definePage({
  description: 'A row of joined buttons where one is chosen, for a few options that all stay visible.',
  usedIn: 'Workflow card (Platform), Debug Tests (Platform, locked by a one-platform test)',
  variants: [
    { label: 'Selected', node: <Choice selected="Desktop" /> },
    { label: 'Unselected', node: <Choice selected={null} /> },
    { label: 'Disabled', node: <Choice selected="Desktop" disabled /> },
    { label: 'Locked', node: <Choice selected="Headset" locked /> },
    { label: 'Fill', wide: true, node: <Segmented label="Connection" fill><SegmentedButton selected>Cable</SegmentedButton><SegmentedButton>Wi-Fi</SegmentedButton></Segmented> },
  ],
  usage: {
    import: "import { Segmented, SegmentedButton } from '/design-system/components/index.ts';",
    code: '<Segmented label="Platform">\n  <SegmentedButton selected>Desktop</SegmentedButton>\n  <SegmentedButton>Headset</SegmentedButton>\n</Segmented>',
    live: <Segmented label="Choice"><SegmentedButton selected>First</SegmentedButton><SegmentedButton>Second</SegmentedButton></Segmented>,
  },
});
