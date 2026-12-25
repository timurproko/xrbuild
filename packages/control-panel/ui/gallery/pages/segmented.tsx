import { useState } from 'react';
import { definePage } from '../library.ts';

function Segmented({ disabled = false, selected }: { disabled?: boolean; selected: string | null }) {
  const [current, setCurrent] = useState(selected);
  return (
    <div className="xrb-segmented" role="group" aria-label="Platform">
      {['Desktop', 'Station', 'Headset'].map(name => (
        <button key={name} type="button" aria-pressed={current === name} disabled={disabled} onClick={() => setCurrent(name)}>{name}</button>
      ))}
    </div>
  );
}

export default definePage({
  description: 'A row of joined buttons where one is chosen, for a few options that all stay visible.',
  usedIn: 'Workflow card (Platform)',
  variants: [
    { label: 'Selected', node: <Segmented selected="Desktop" /> },
    { label: 'Unselected', node: <Segmented selected={null} /> },
    { label: 'Disabled', node: <Segmented selected="Desktop" disabled /> },
  ],
  usage: {
    import: "import '/design-system/design-system.js';",
    code: '<div class="xrb-segmented" role="group" aria-label="Platform">\n  <button type="button" aria-pressed="true">Desktop</button>\n</div>',
    live: <div className="xrb-segmented" role="group" aria-label="Choice"><button type="button" aria-pressed="true">First</button><button type="button" aria-pressed="false">Second</button></div>,
  },
});
