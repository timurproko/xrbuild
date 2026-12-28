// The card a page shows while it loads and the status bar's Reloading item. The panel's own pages carry the card in their
// HTML so it paints before React loads; here the same LoadingStatus and ReloadingItems draw inside the library's root.
import { LoadingStatus, ReloadingItems } from '/design-system/composites/index.ts';
import { definePage } from '../library.ts';

const card = <div className="ds-loading-card" role="status" aria-label="Loading" style={{ position: 'static', transform: 'none', width: '100%' }}><LoadingStatus /></div>;
const reloading = <footer className="ds-status-bar" style={{ position: 'static', width: '100%' }}><ReloadingItems label="Reloading" /></footer>;

export default definePage({
  description: 'The card a page shows while it loads.',
  usedIn: 'Every page switch',
  variants: [
    { label: 'Page', plain: true, node: card },
    { label: 'Reloading', node: reloading },
  ],
  usage: {
    import: "import { LoadingStatus, ReloadingItems } from '/design-system/composites/index.ts';\nimport { pageLoading } from '/features/shell/page-loading.js';",
    code: "await pageLoading.track(async () => { /* draw the page */ }); // the card holds <LoadingStatus />\n// A page reload uses <ReloadingItems label=\"Reloading\" />; a panel restart uses Restarting.",
    live: card,
  },
});
