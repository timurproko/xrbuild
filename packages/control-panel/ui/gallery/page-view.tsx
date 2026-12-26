// One library page: what it is for, then one card whose tabs hold the page's blocks: a tile per variant, the tokens it
// lists and how to use it. A page shows only the tabs it has content for.
import { Fragment, useEffect, useState } from 'react';
import { Card, CodeBlock, Tabs } from '/design-system/components/index.ts';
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

type Block = 'variants' | 'tokens' | 'usage';
const BLOCK_LABEL: Record<Block, string> = { variants: 'Variants', tokens: 'Tokens', usage: 'Usage' };

export function PageView({ page, content }: { page: PageEntry; content: PageContent }) {
  const { usage, variants, tokens = [] } = content;
  const blocks: Block[] = [...(variants.length ? ['variants' as const] : []), ...(tokens.length ? ['tokens' as const] : []), 'usage'];
  const [shown, setShown] = useState<Block>(blocks[0]!);
  // Every block stays drawn and only the chosen one shows, so a tile keeps what a person did in it across a tab change.
  const panel = (block: Block) => ({ id: `design-block-${block}`, className: 'design-block', role: 'tabpanel', 'aria-labelledby': `design-block-tab-${block}`, 'data-block': block, hidden: shown !== block });
  const tiles = (list: Variant[]) => <div className="design-tiles">{list.map(variant => <Tile key={variant.label} variant={variant} page={page} />)}</div>;
  return (
    <article className="design-page" data-page={page.id} aria-labelledby="design-page-title">
      <header className="design-page-head">
        <h1 id="design-page-title" className="design-page-title">{page.name}</h1>
        <p className="design-page-description">{content.description}</p>
        <p className="ds-help design-page-used"><strong>Used in</strong> {content.usedIn}</p>
      </header>
      <Card className="design-blocks" aria-label={`${page.name} blocks`}>
        <Tabs label="Page blocks" idPrefix="design-block-tab-" selected={shown} onSelect={key => setShown(key as Block)}
          tabs={blocks.map(key => ({ key, label: BLOCK_LABEL[key], panelId: `design-block-${key}` }))} />
        {variants.length ? <div {...panel('variants')}>{tiles(variants)}</div> : null}
        {tokens.length ? <div {...panel('tokens')}>{tiles(tokens)}</div> : null}
        <div {...panel('usage')}>
          <CodeBlock className="design-usage-code"><code>{usage.import}{'\n\n'}{usage.code}</code></CodeBlock>
          <div className="design-usage-live" {...(variants[0]?.plain && !usage.live ? {} : { 'data-react-root': '' })}>
            {usage.live ?? variants[0]?.node ?? null}
          </div>
        </div>
      </Card>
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
  if (state.error || !state.content) return <p className="ds-help field-error" role="alert" data-page-error="">{state.error ?? `The ${page.name} page is unavailable.`}</p>;
  return <Fragment key={page.id}><PageView page={page} content={state.content} /></Fragment>;
}
