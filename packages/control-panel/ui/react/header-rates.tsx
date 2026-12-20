import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';

type Rate = { value: string; tone: string; tooltip: string };
type HeaderRatesModel = { page: Rate; hands: Rate | null };
let root: Root | null = null;
let container: HTMLElement | null = null;

function HeaderRates({ page, hands }: HeaderRatesModel) {
  return <>
    <span className={`stat ${page.tone}`} data-stat="page" data-tooltip={page.tooltip}><b>{page.value}</b><small>fps</small></span>
    {hands ? <span className={`stat ${hands.tone}`} data-stat="hands" data-tooltip={hands.tooltip}><b>{hands.value}</b><small>Hz</small></span> : null}
  </>;
}

export function showHeaderRates(dock: HTMLElement, model: HeaderRatesModel) {
  if (container !== dock) {
    root?.unmount();
    container = dock;
    root = createRoot(dock);
  }
  dock.dataset.rateShape = model.hands ? 'page,hands' : 'page';
  // Reuse the root so rate updates keep the tooltip's anchor in place.
  flushSync(() => root!.render(<HeaderRates {...model} />));
}
