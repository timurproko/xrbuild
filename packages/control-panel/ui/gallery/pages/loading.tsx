// Both are the components the page draws: the loading card's content and the status bar's Reloading item.
import { Loading, ReloadingBar } from '/design-system/composites/index.ts';
import { definePage } from '../library.ts';

const card = <Loading style={{ position: 'static', transform: 'none', width: '100%' }} />;
const reloading = <ReloadingBar label="Reloading" style={{ position: 'static', width: '100%' }} />;

export default definePage({
  description: 'The card a page shows while it loads.',
  usedIn: 'Every page switch',
  variants: [
    { label: 'Page', plain: true, node: card },
    { label: 'Reloading', node: reloading },
  ],
  usage: {
    import: "import { Loading, LoadingStatus, ReloadingBar, ReloadingItems } from '/design-system/composites/index.ts';\nimport { pageLoading } from '/features/shell/page-loading.js';",
    code: "await pageLoading.track(async () => { /* draw the page */ }); // shows <Loading />, whose content is <LoadingStatus />\n// The status bar's label while the panel reloads: <ReloadingBar label=\"Reloading\" /> holding <ReloadingItems label=\"Reloading\" />",
    live: card,
  },
});
