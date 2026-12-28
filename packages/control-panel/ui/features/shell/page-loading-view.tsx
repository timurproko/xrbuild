// Draws the page-loading card's content with the Loading component. Loaded on demand by page-loading.js, which Node tests
// import and which therefore cannot import a .tsx file itself.
import { LoadingStatus, ReloadingItems } from '../../design-system/composites/index.ts';
import { drawInto } from '../../design-system/components/draw.tsx';

/** The card is in each page's HTML so it can show before any script loads; this replaces its content with the same markup drawn by React. */
export function drawLoadingCard(card: HTMLElement) {
  return drawInto(card, <LoadingStatus titleId={card.querySelector('h3')?.id || undefined} />);
}

/** The placeholder status bar's content, as for the card: the bar and its label are in place before React loads. */
export function drawReloadingBar(bar: HTMLElement, label: string) {
  return drawInto(bar, <ReloadingItems label={label} />);
}
