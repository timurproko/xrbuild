import { createRootMount } from '../../shared/mount.tsx';
import { panelStore } from '../../state/panel-store.ts';
import { useStore } from '../../state/store.ts';
import { Stat } from '../../design-system/components/index.ts';
import type { HeaderRatesModel } from '../../state/models/page-view-models.ts';

// The dock is not a data-react-root: its page's enhancers still reach the rate chips' tooltips.
const mount = createRootMount({ reactRoot: false });

function HeaderRates() {
  const { model } = useStore(panelStore.headerRates);
  if (!model) return null;
  const { page, hands } = model;
  return <>
    <Stat tone={page.tone} icon="screen" value={page.value} unit="fps" data-stat="page" data-tooltip={page.tooltip} />
    {hands ? <Stat tone={hands.tone} icon="hand" value={hands.value} unit="fps" data-stat="hands" data-tooltip={hands.tooltip} /> : null}
  </>;
}

export function showHeaderRates(dock: HTMLElement, model: HeaderRatesModel) {
  dock.dataset.rateShape = model.hands ? 'page,hands' : 'page';
  // The root is kept between updates so the tooltip's anchor stays in place.
  panelStore.headerRates.publish(model);
  mount.show(dock, <HeaderRates />);
}
