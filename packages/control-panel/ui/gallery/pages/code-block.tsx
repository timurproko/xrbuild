import { useCallback } from 'react';
import { copyWithStatus } from '/design-system/enhancers/job-log.js';
import { CodeBlock } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

const output = '[Example output]\nNo process is running.\nReady for review.';

function Copyable({ area = false }: { area?: boolean }) {
  const copy = useCallback((event: { currentTarget: HTMLButtonElement }) => { void copyWithStatus(event.currentTarget, async () => output); }, []);
  return <CodeBlock area={area} copy={{ label: 'Copy output', onClick: copy }}>{output}</CodeBlock>;
}

export default definePage({
  description: 'Monospace output, with a button that copies it.',
  usedIn: 'Jobs, progress dialogs, Error dialog',
  variants: [
    { label: 'Output', wide: true, node: <CodeBlock>{output}</CodeBlock> },
    { label: 'Copy', wide: true, node: <Copyable /> },
    { label: 'Job log', wide: true, node: <CodeBlock variant="log">{output}</CodeBlock> },
  ],
  usage: {
    import: "import { CodeBlock } from '/design-system/components/index.ts';",
    code: '<CodeBlock copy={{ label: "Copy output", onClick: copy }}>{output}</CodeBlock>',
    live: <Copyable area />,
  },
});
