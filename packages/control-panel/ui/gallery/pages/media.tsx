import { Media } from '/design-system/components/index.ts';
import { definePage } from '../library.ts';

const frame = { width: '100%', maxWidth: 400 };

export default definePage({
  description: 'The stage a live camera feed or image is drawn on.',
  usedIn: 'Hand-tracking sample (calibration)',
  variants: [
    { label: 'Feed', node: <Media style={frame}><div style={{ height: '100%', minHeight: 160, background: 'linear-gradient(135deg, var(--xrb-interactive-subtle), var(--xrb-surface-subtle))' }} role="img" aria-label="Sample feed" /></Media> },
    { label: 'No feed', node: <Media style={frame} empty="No media connected." /> },
  ],
  usage: {
    import: "import { Media } from '/design-system/components/index.ts';",
    code: '<Media empty="No media connected." />',
    live: <Media style={frame} empty="No media connected." />,
  },
});
