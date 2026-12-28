import type { ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';

/** Mount a React island before an imperative caller reads it, and dispose the owned container on close. */
export function drawInto(container: Element, node: ReactNode): () => void {
  const root = createRoot(container);
  flushSync(() => root.render(node));
  return () => {
    try { root.unmount(); } catch { /* an enhancer moved a top-level node: the container is emptied below */ }
    container.replaceChildren();
  };
}
