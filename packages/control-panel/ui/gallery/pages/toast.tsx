// Toasts are drawn by design-system/enhancers/toast.js, which puts them in a fixed corner layer. Each tile asks the script for
// its toast and keeps the layer in the tile, so the tile shows what the script draws.
import { useEffect, useRef } from 'react';
import { toast } from '/design-system/enhancers/toast.js';
import { definePage } from '../library.ts';

type Options = Parameters<typeof toast>[0];

function Toast(options: Options) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const host = box.current!;
    const shown = toast({ timeoutMs: 0, ...options }, document, host as unknown as Document);
    const layer = host.querySelector<HTMLElement>('.xrb-toasts');
    if (layer) { layer.removeAttribute('popover'); Object.assign(layer.style, { position: 'static', inset: 'auto', width: '100%', alignItems: 'flex-start' }); }
    for (const card of host.querySelectorAll<HTMLElement>('.xrb-toast')) Object.assign(card.style, { width: '100%', maxWidth: '360px', boxSizing: 'border-box' });
    return () => { shown.close(); layer?.remove(); };
  }, []);
  return <div ref={box} style={{ width: '100%' }} />;
}

export default definePage({
  description: 'A short notice in the corner that fades away or waits for a choice.',
  usedIn: '25 scripts on every page',
  variants: [
    { label: 'Info', plain: true, node: <Toast title="Saved" message="Your changes are kept." tone="info" /> },
    { label: 'Success', plain: true, node: <Toast title="Built" message="The package is ready." tone="ok" /> },
    { label: 'Warning', plain: true, node: <Toast title="Almost full" message="Less than 1 GB is left." tone="warn" /> },
    { label: 'Error', plain: true, node: <Toast title="Build failed" message="Exit code 1." tone="err" /> },
    { label: 'With action', plain: true, node: <Toast title="Update ready" message="Restart to finish." tone="rebuild" actions={[{ label: 'Restart', onClick: () => {} }]} /> },
  ],
  usage: {
    import: "import { toast } from '/design-system/enhancers/toast.js';",
    code: "toast({ title: 'Saved', message: 'Your changes are kept.', tone: 'ok' });",
    live: <Toast title="Saved" message="Your changes are kept." tone="ok" />,
  },
});
