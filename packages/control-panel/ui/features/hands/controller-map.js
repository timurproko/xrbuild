// The controller map is the ControllerMap component (controller-map.tsx); this module is how a page script draws it.
//   mountControllerMap(host, { bindings, actions?, readOnly?, hand?, showHeading?, fieldGrid?, appId?, slots?, onChange? }) -> dispose
// The slots and the slot rules are the runtime's, served from /sdk/controller-schemas.js.
import { createElement } from 'react';
import { createRootMount } from '../../shared/mount.tsx';
import { ControllerMap } from './controller-map.tsx';
import { setSlotValue, slotValue } from '/sdk/controller-schemas.js';

export { setSlotValue, slotValue };
export { STACK_BELOW, LINES_BELOW } from './controller-map.tsx';

/** Draws the map in `host` and returns what takes it away. A second call with the same host draws the newest props in place. */
export function mountControllerMap(host, props) {
  const mount = createRootMount({ reactRoot: false });
  mount.show(host, createElement(ControllerMap, props));
  return () => { mount.hide(); host.replaceChildren(); };
}
