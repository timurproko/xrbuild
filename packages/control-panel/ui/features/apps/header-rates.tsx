import { createRootMount } from '../../shared/mount.tsx';
import { panelStore } from '../../state/panel-store.ts';
import { useStore } from '../../state/store.ts';
import { iconSvg } from '../../design-system/design-system.js';
import type { HeaderRatesModel } from '../../state/models/page-view-models.ts';

// The dock is not a data-react-root: its page's enhancers still reach the rate chips' tooltips.
const mount = createRootMount({ reactRoot: false });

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
  dock.dataset.rateShape = model.hands ? 'page,hands' : 'page';
  // The root is kept between updates so the tooltip's anchor stays in place.
  panelStore.headerRates.publish(model);
  mount.show(dock, <HeaderRates />);
}
