import { ScrollArea } from './design-system/index.ts';
import { createRootMount } from './mount.tsx';

const mount = createRootMount();

export const hideSidebarRecovery = () => mount.hide();

export function showSidebarRecovery(host: HTMLElement, error: string, retry: () => void) {
  mount.show(host, (
    <ScrollArea className="xrb-workspace-sidebar-content xrb-sidebar-list nav-list">
      <div className="empty-note xrb-sidebar-list-empty ">{`Projects could not be loaded: ${error}`}</div>
      <button type="button" id="projects-retry" className="xrb-add-action xrb-focus-inset " onClick={retry}>Retry</button>
    </ScrollArea>
  ));
}
