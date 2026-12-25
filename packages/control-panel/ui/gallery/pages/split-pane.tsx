import { useState } from 'react';
import { Panel, SplitPane } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

function Keyboard() {
  const [size, setSize] = useState(50);
  const step = (delta: number) => setSize(current => Math.min(80, Math.max(20, current + delta)));
  return (
    <SplitPane as="div" data-case-row="split-keyboard" style={{ height: 120, width: '100%', gridTemplateColumns: `${size}% auto minmax(0, 1fr)` }}
      first={<Panel>Left pane {size}%</Panel>} second={<Panel>Right pane</Panel>}
      splitter={{ id: 'design-splitter-keys', label: 'Resize the right pane', min: 20, max: 80, now: size,
        onKeyDown: event => { if (event.key === 'ArrowLeft') { event.preventDefault(); step(-5); } if (event.key === 'ArrowRight') { event.preventDefault(); step(5); } } }} />
  );
}

export default definePage({
  description: 'Two panes side by side with a splitter between them.',
  usedIn: 'Hands',
  variants: [
    { label: 'Two panes', wide: true, node: <SplitPane as="div" data-case-row="split" style={{ height: 120, width: '100%' }} first={<Panel>Left pane</Panel>} second={<Panel>Right pane</Panel>} splitter={{ id: 'design-splitter', label: 'Resize the right pane' }} /> },
    { label: 'Keyboard', wide: true, node: <Keyboard /> },
  ],
  usage: {
    import: "import { SplitPane } from '/design-system/components/index.ts';",
    code: '<SplitPane first={left} second={right} splitter={{ label: "Resize the right pane" }} />',
    live: <SplitPane as="div" style={{ height: 80, width: '100%' }} first={<span>Left</span>} second={<span>Right</span>} splitter={{ label: 'Resize the right pane' }} />,
  },
});
