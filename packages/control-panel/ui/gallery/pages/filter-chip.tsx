import { useState } from 'react';
import { FilterChip } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

function Chip({ label, tone, count, on, text }: { label: string; tone?: 'warn' | 'error'; count: number; on: boolean; text?: string }) {
  const [pressed, setPressed] = useState(on);
  return <FilterChip label={text} aria-label={label} tone={tone} count={count} pressed={pressed} onClick={() => setPressed(!pressed)} />;
}

export default definePage({
  description: 'A pressed or released count that shows or hides one kind of entry in a list.',
  usedIn: 'Logs drawer',
  variants: [
    { label: 'All', node: <Chip label="All" count={4} on /> },
    { label: 'Warnings', node: <Chip label="Warnings" tone="warn" count={2} on /> },
    { label: 'Errors', node: <Chip label="Errors" tone="error" count={1} on /> },
    { label: 'Off', node: <Chip label="Errors, hidden" tone="error" count={1} on={false} /> },
    { label: 'Named', node: <Chip label="Builds" text="Builds" count={12} on /> },
  ],
  usage: {
    import: "import { FilterChip } from '/design-system/components/index.ts';",
    code: '<FilterChip aria-label="Warnings" tone="warn" count={2} pressed onClick={toggle} />',
    live: <Chip label="Warnings" tone="warn" count={2} on />,
  },
});
