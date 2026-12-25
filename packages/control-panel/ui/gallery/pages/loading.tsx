// Both are the components the page draws: the loading card's content and the status bar's Reloading item.
import { Loading, ReloadingBar } from '/design-system/composites/index.ts';
import { definePage } from '../library.ts';

const card = <Loading style={{ position: 'static', transform: 'none', width: '100%' }} />;
const reloading = <ReloadingBar label="Reloading" style={{ position: 'static', width: '100%' }} />;

export default definePage({
  description: 'What a page shows while it loads, or while the panel restarts.',
  usedIn: 'Every page switch',
  variants: [
    { label: 'Page', node: card },
    { label: 'Reloading', node: reloading },
  ],
  usage: {
    import: "import { pageLoading } from '/features/shell/page-loading.js';",
    code: 'await pageLoading.track(async () => { /* draw the page */ });',
    live: card,
  },
});
