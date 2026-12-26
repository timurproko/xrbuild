// The card a page shows while it loads, as page-loading.js makes it (loadingCard) and the Loading component draws it, and
// the status bar's Reloading item as the placeholder bar draws it.
import { useEffect, useRef } from 'react';
import { ReloadingItems } from '/design-system/composites/index.ts';
import { loadingCard } from '/features/shell/page-loading.js';
import { drawLoadingCard } from '/features/shell/page-loading-view.tsx';
import { definePage } from '../library.ts';

function Card() {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const card = loadingCard(document);
    card.removeAttribute('id'); card.hidden = false;
    Object.assign(card.style, { position: 'static', transform: 'none', width: '100%' });
    host.current!.append(card);
    // drawLoadingCard flushes synchronously, which React refuses inside its own commit.
    queueMicrotask(() => { if (card.isConnected) drawLoadingCard(card); });
    return () => card.remove();
  }, []);
  return <div ref={host} style={{ width: '100%' }} />;
}

const reloading = <footer className="ds-status-bar" style={{ position: 'static', width: '100%' }}><ReloadingItems label="Reloading" /></footer>;

export default definePage({
  description: 'The card a page shows while it loads.',
  usedIn: 'Every page switch',
  variants: [
    { label: 'Page', plain: true, node: <Card /> },
    { label: 'Reloading', node: reloading },
  ],
  usage: {
    import: "import { LoadingStatus, ReloadingItems } from '/design-system/composites/index.ts';\nimport { pageLoading } from '/features/shell/page-loading.js';",
    code: "await pageLoading.track(async () => { /* draw the page */ }); // the card holds <LoadingStatus />\n// While the panel restarts the status bar shows <ReloadingItems label=\"Reloading\" />",
    live: <Card />,
  },
});
