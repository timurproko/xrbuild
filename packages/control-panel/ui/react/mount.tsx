// How a panel view takes an element to draw into: one React root per host, made when the host changes and kept while the
// same host is shown again, drawn before the caller's next line so code after it finds the finished DOM.
import type { ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';

export interface RootMount {
  /** Draws `node` in `host`; the root is made again only when `host` is not the one drawn last. */
  show(host: HTMLElement, node: ReactNode): void;
  /** Draws `node` only when `host` is new: a view that draws itself from a store needs no second render. Returns whether it drew. */
  showOnce(host: HTMLElement, node: ReactNode): boolean;
  /** Takes the view away and unmarks its host. */
  hide(): void;
}

/**
 * `reactRoot` marks the host `data-react-root`, which keeps the design-system enhancers out of it; a host whose plain-DOM
 * neighbours still need them stays unmarked.
 */
export function createRootMount({ reactRoot = true }: { reactRoot?: boolean } = {}): RootMount {
  let mounted: { host: HTMLElement; root: Root } | null = null;
  const attach = (host: HTMLElement): boolean => {
    if (mounted?.host === host) return false;
    hide();
    if (reactRoot) host.setAttribute('data-react-root', '');
    mounted = { host, root: createRoot(host) };
    return true;
  };
  function hide() {
    if (!mounted) return;
    mounted.root.unmount();
    if (reactRoot) mounted.host.removeAttribute('data-react-root');
    mounted = null;
  }
  return {
    show(host, node) { attach(host); flushSync(() => mounted!.root.render(node)); },
    showOnce(host, node) {
      if (!attach(host)) return false;
      flushSync(() => mounted!.root.render(node));
      return true;
    },
    hide,
  };
}

/** Draws `node` in `host` once as a React root (the design-system enhancers then leave `host` alone) and returns what takes it away. */
export function mountInto(host: HTMLElement, node: ReactNode): () => void {
  const mount = createRootMount();
  mount.show(host, node);
  return () => { mount.hide(); host.replaceChildren(); };
}
