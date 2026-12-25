// page-loading.js draws the card a page shows while it loads; the tile asks it for that card and shows it in place.
import { useEffect, useRef } from 'react';
import { loadingCard } from '/features/shell/page-loading.js';
import { definePage } from '../library.ts';

function Card() {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const card = loadingCard(document);
    card.removeAttribute('id'); card.hidden = false;
    Object.assign(card.style, { position: 'static', transform: 'none', width: '100%' });
    host.current!.append(card);
    return () => card.remove();
  }, []);
  return <div ref={host} style={{ width: '100%' }} />;
}

export default definePage({
  description: 'The card a page shows while it loads.',
  usedIn: 'Every page switch',
  variants: [
    { label: 'Page', plain: true, node: <Card /> },
  ],
  usage: {
    import: "import { pageLoading } from '/features/shell/page-loading.js';",
    code: 'await pageLoading.track(async () => { /* draw the page */ });',
    live: <Card />,
  },
});
