import { definePage } from '../library.ts';

export default definePage({
  description: 'The stage a live camera feed or image is drawn on.',
  usedIn: 'Hands view, calibration sample',
  variants: [
    { label: 'Feed', plain: true, node: <div className="xrb-media-stage" style={{ width: '100%', maxWidth: 400 }}><div style={{ height: '100%', minHeight: 160, background: 'linear-gradient(135deg, var(--xrb-interactive-subtle), var(--xrb-surface-subtle))' }} role="img" aria-label="Sample feed" /></div> },
    { label: 'No feed', plain: true, node: <div className="xrb-media-stage" style={{ width: '100%', maxWidth: 400 }}><div className="xrb-media-empty">No media connected.</div></div> },
  ],
  usage: {
    import: "import '/design-system/design-system.js';",
    code: '<div class="xrb-media-stage"><div class="xrb-media-empty">No media connected.</div></div>',
    live: <div className="xrb-media-stage" style={{ width: '100%', maxWidth: 400 }}><div className="xrb-media-empty">No media connected.</div></div>,
  },
});
