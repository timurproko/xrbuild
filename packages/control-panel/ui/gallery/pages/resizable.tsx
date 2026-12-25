import { useState } from 'react';
import { ResizablePanel } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

function Sample({ id, keys }: { id: string; keys?: boolean }) {
  const [size, setSize] = useState(100);
  const resize = (step: number) => setSize(current => Math.min(180, Math.max(60, current + step)));
  return (
    <ResizablePanel edge="top" className="xrb-card" handle={{ id, label: 'Resize the panel', min: 60, max: 180, now: size,
      onKeyDown: keys ? event => { if (event.key === 'ArrowUp') { event.preventDefault(); resize(16); } if (event.key === 'ArrowDown') { event.preventDefault(); resize(-16); } } : undefined }}>
      <div data-case-row={id} style={{ height: size }}>{keys ? `Panel ${size}px high. Tab to the handle and press Up or Down.` : 'The handle sits on the top edge.'}</div>
    </ResizablePanel>
  );
}

export default definePage({
  description: 'A panel with a resize handle on one edge.',
  usedIn: 'Console drawer',
  variants: [
    { label: 'Top edge', wide: true, node: <Sample id="design-resizable" /> },
    { label: 'Keyboard', wide: true, node: <Sample id="design-resizable-keys" keys /> },
  ],
  usage: {
    import: "import { ResizablePanel, ResizeHandle } from '/design-system/components/index.ts';",
    code: '<ResizablePanel edge="top" handle={{ label: "Resize the panel" }}>…</ResizablePanel>',
    live: <Sample id="design-resizable-usage" />,
  },
});
