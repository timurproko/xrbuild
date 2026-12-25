// Both are drawn by scripts today: page-loading.js draws the card and the status bar's Reloading label. Each tile draws the
// markup the script draws.
import { definePage } from '../library.ts';

const card = <div className="xrb-loading-card" role="status" aria-label="Loading" style={{ position: 'static', transform: 'none', width: '100%' }}>
  <div className="xrb-progress-status"><span className="xrb-progress-spinner" aria-hidden="true" /><div><h3>Loading</h3><p className="muted">The page will show when it is ready.</p></div></div>
</div>;

const reloading = <footer className="xrb-status-bar" style={{ position: 'static', width: '100%' }}>
  <span className="xrb-status-spacer" aria-hidden="true" />
  <span className="xrb-status-item xrb-status-reloading" role="status"><span className="xrb-status-reloading-spinner" aria-hidden="true" /><span>Reloading</span></span>
</footer>;

export default definePage({
  description: 'What a page shows while it loads, or while the panel restarts.',
  usedIn: 'Every page switch',
  variants: [
    { label: 'Page', plain: true, node: card },
    { label: 'Reloading', plain: true, node: reloading },
  ],
  usage: {
    import: "import { pageLoading } from '/features/shell/page-loading.js';",
    code: 'await pageLoading.track(async () => { /* draw the page */ });',
    live: card,
  },
});
