import { useState } from 'react';
import { definePage } from '../library.ts';

function Chip({ label, tone, count, on }: { label: string; tone?: 'warn' | 'error'; count: number; on: boolean }) {
  const [pressed, setPressed] = useState(on);
  return (
    <button type="button" className="xrb-filter-chip" data-tone={tone} aria-label={label} aria-pressed={pressed} onClick={() => setPressed(!pressed)}>
      <span className="xrb-filter-indicator" /><span className="xrb-filter-count">{count}</span>
    </button>
  );
}

export default definePage({
  description: 'A pressed or released count that shows or hides one kind of entry in a list.',
  usedIn: 'Logs drawer',
  variants: [
    { label: 'All', plain: true, node: <Chip label="All" count={4} on /> },
    { label: 'Warnings', plain: true, node: <Chip label="Warnings" tone="warn" count={2} on /> },
    { label: 'Errors', plain: true, node: <Chip label="Errors" tone="error" count={1} on /> },
    { label: 'Off', plain: true, node: <Chip label="Errors, hidden" tone="error" count={1} on={false} /> },
  ],
  usage: {
    import: "import '/design-system/design-system.js';",
    code: '<button type="button" class="xrb-filter-chip" data-tone="warn" aria-pressed="true">\n  <span class="xrb-filter-indicator"></span><span class="xrb-filter-count">2</span>\n</button>',
    live: <Chip label="Warnings" tone="warn" count={2} on />,
  },
});
