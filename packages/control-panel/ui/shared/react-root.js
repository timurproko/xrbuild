// React owns the DOM under a [data-react-root] element: it creates, updates and removes those nodes itself. The
// design-system enhancers rewrite the nodes they find (moving a select into a wrapper, replacing an icon's content,
// moving a title to another attribute), which would leave React holding nodes that are no longer where it put them. So
// each enhancer skips such a subtree, and the React blocks draw the enhanced markup directly.
//
// [data-react-island] marks a node inside a React root that scripts fill or rewrite themselves (the console's debug
// filters and extension slots, the Run presets slot): the enhancers treat it as they do any other part of the page.
const MARKER = '[data-react-root],[data-react-island]';

/** Whether `node` lies in a React-owned subtree and not in an imperative island inside it. */
export function inReactRoot(node) {
  const element = node instanceof Element ? node : node?.parentElement;
  return element?.closest(MARKER)?.hasAttribute('data-react-root') === true;
}

/**
 * A tab strip a React Tabs block draws and asks the shared tab enhancement to run on (the sliding underline and the card
 * height animation), the one thing a block opts back into. The strip's children stay React's, but the enhancement also
 * makes the tabs draggable, moves them and fires `ds-tabs-reordered`: whoever draws the strip redraws on that event.
 */
export const enhancesInReact = (list) => list.hasAttribute('data-react-enhance');
