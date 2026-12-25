// One library page: where it sits, what it is for, a tile per variant and how to use it.
import { Fragment, useEffect, useState } from 'react';
import { CodeBlock } from '/design-system/components/index.ts';
import { Frame } from './frame.tsx';
import type { PageContent, Variant } from './library.ts';
import type { PageEntry } from './pages.ts';

function Tile({ variant, page }: { variant: Variant; page: PageEntry }) {
  return (
    <figure className="design-tile" data-wide={variant.wide ? '' : undefined} data-variant={variant.label}>
      <div className="design-tile-body" {...(variant.plain ? {} : { 'data-react-root': '' })}>
        {variant.frame ? <Frame {...variant.frame} title={`${page.name}: ${variant.label}`} /> : variant.node}
      </div>
      <figcaption className="design-tile-label">{variant.label}</figcaption>
    </figure>
  );
}

export function PageView({ page, content }: { page: PageEntry; content: PageContent }) {
  const { usage } = content;
  return (
    <article className="design-page" data-page={page.id} aria-labelledby="design-page-title">
      <header className="design-page-head">
        <p className="xrb-section-label design-page-group">{page.group}</p>
        <h1 id="design-page-title" className="design-page-title">{page.name}</h1>
        <p className="design-page-description">{content.description}</p>
        <p className="xrb-help design-page-used"><strong>Used in</strong> {content.usedIn}</p>
      </header>
      <section className="design-section" aria-label="Variants">
        <h2 className="xrb-section-label">Variants</h2>
        <div className="design-tiles">
          {content.variants.map(variant => <Tile key={variant.label} variant={variant} page={page} />)}
        </div>
      </section>
      <section className="design-section design-usage" aria-label="Usage">
        <h2 className="xrb-section-label">Usage</h2>
        <CodeBlock className="design-usage-code"><code>{usage.import}{'\n\n'}{usage.code}</code></CodeBlock>
        <div className="design-usage-live" {...(content.variants[0]?.plain && !usage.live ? {} : { 'data-react-root': '' })}>
          {usage.live ?? content.variants[0]?.node ?? null}
        </div>
      </section>
    </article>
  );
}

/** Loads a page's file on demand and draws it; a failed load is shown on the page. */
export function LoadedPage({ page }: { page: PageEntry }) {
  const [state, setState] = useState<{ id: string; content?: PageContent; error?: string }>({ id: '' });
  useEffect(() => {
    let current = true;
    import(/* @vite-ignore */ `/gallery/pages/${page.id}.tsx`).then(
      module => { if (current) setState({ id: page.id, content: module.default }); },
      error => { if (current) setState({ id: page.id, error: (error as Error).message }); },
    );
    return () => { current = false; };
  }, [page.id]);
  if (state.id !== page.id) return null;
  if (state.error || !state.content) return <p className="xrb-help field-error" role="alert" data-page-error="">{state.error ?? `The ${page.name} page is unavailable.`}</p>;
  return <Fragment key={page.id}><PageView page={page} content={state.content} /></Fragment>;
}
