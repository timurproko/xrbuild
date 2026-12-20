import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';

let mounted: { host: HTMLElement; root: Root } | null = null;

export function hideSidebarRecovery() {
  if (!mounted) return;
  mounted.root.unmount();
  mounted.host.removeAttribute('data-react-root');
  mounted = null;
}

export function showSidebarRecovery(host: HTMLElement, error: string, retry: () => void) {
  if (mounted?.host !== host) {
    hideSidebarRecovery();
    host.setAttribute('data-react-root', '');
    mounted = { host, root: createRoot(host) };
  }
  flushSync(() => mounted!.root.render(
    <div className="xrb-workspace-sidebar-content xrb-sidebar-list nav-list">
      <div className="empty-note xrb-sidebar-list-empty ">{`Projects could not be loaded: ${error}`}</div>
      <button type="button" id="projects-retry" className="xrb-add-action xrb-focus-inset " onClick={retry}>Retry</button>
    </div>,
  ));
}
