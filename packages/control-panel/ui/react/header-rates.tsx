import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { panelStore } from './panel-store.ts';
import { useStore } from './store.ts';
import { iconSvg } from '../design-system.js';

type Rate = { value: string; tone: string; tooltip: string };
export type HeaderRatesModel = { page: Rate; hands: Rate | null };
let root: Root | null = null;
let container: HTMLElement | null = null;

function HeaderRates() {
  const { model } = useStore(panelStore.headerRates);
  if (!model) return null;
  const { page, hands } = model;
  return <>
    <span className={`stat ${page.tone}`} data-stat="page" data-tooltip={page.tooltip}><span className="stat-icon" aria-hidden="true" dangerouslySetInnerHTML={{ __html: iconSvg('screen') }} /><b>{page.value}</b><small>fps</small></span>
    {hands ? <span className={`stat ${hands.tone}`} data-stat="hands" data-tooltip={hands.tooltip}><span className="stat-icon" aria-hidden="true" dangerouslySetInnerHTML={{ __html: iconSvg('hand') }} /><b>{hands.value}</b><small>fps</small></span> : null}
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
  flushSync(() => { panelStore.headerRates.publish(model); root!.render(<HeaderRates />); });
}
