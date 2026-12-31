import { useState } from 'react';
import { Timeline } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

const bar = { width: 'min(100%, 420px)' };

function Sample({ start, range, disabled }: { start: number; range?: [number, number]; disabled?: boolean }) {
  const [at, setAt] = useState(start), [span, setSpan] = useState(range);
  const edge = (which: 'in' | 'out', ms: number) => setSpan(([a, b] = [0, 0]) => which === 'in' ? [Math.min(ms, b - 100), b] : [a, Math.max(ms, a + 100)]);
  return <div style={bar}><Timeline at={at} length={8000} step={10} onSeek={setAt} disabled={disabled} range={span ? { in: span[0], out: span[1], onChange: edge } : undefined} /></div>;
}

export default definePage({
  description: 'The position of a video or a take on one track, with In and Out as two handles on it when the recording can be trimmed.',
  usedIn: 'Recordings viewer',
  variants: [
    { label: 'Position', node: <Sample start={3000} /> },
    { label: 'With In and Out', node: <Sample start={3000} range={[1200, 6800]} /> },
    { label: 'Disabled', node: <Sample start={3000} range={[1200, 6800]} disabled /> },
  ],
  usage: {
    import: "import { Timeline } from '/design-system/components/index.ts';",
    code: '<Timeline at={at} length={length} step={50} onSeek={seek} range={{ in: start, out: end, onChange: trim }} />',
    live: <Sample start={3000} range={[1200, 6800]} />,
  },
});
