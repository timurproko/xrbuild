import { ScrollArea } from '../../design-system/components/index.ts';
import { createRootMount } from '../../shared/mount.tsx';
import { EmptyState } from '../../design-system/composites/index.ts';

const mount = createRootMount();

export const hideSidebarRecovery = () => mount.hide();

export function showSidebarRecovery(host: HTMLElement, error: string, retry: () => void) {
  mount.show(host, (
    <ScrollArea className="xrb-workspace-sidebar-content xrb-sidebar-list nav-list">
      <EmptyState className="xrb-sidebar-list-empty">{`Projects could not be loaded: ${error}`}</EmptyState>
      <button type="button" id="projects-retry" className="xrb-add-action xrb-focus-inset " onClick={retry}>Retry</button>
    </ScrollArea>
  ));
}
