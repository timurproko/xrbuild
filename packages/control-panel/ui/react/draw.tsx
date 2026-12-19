// Draws a React element into an existing container before the caller's next line runs, so a controller that adopts the
// nodes by id or data attribute (as it did the markup it used to write with innerHTML) finds them at once.
import type { ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';

/**
 * Renders `node` into `container` and returns what takes it away. The design-system enhancers may move a select or
 * number field into a wrapper of their own, so the container's own children should be plain wrappers (a form, a
 * section): `dispose` removes whatever is left in the container whether or not React still holds it.
 */
export function drawInto(container: Element, node: ReactNode): () => void {
  const root = createRoot(container);
  flushSync(() => root.render(node));
  return () => {
    try { root.unmount(); } catch { /* an enhancer moved a top-level node: the container is emptied below */ }
    container.replaceChildren();
  };
}
