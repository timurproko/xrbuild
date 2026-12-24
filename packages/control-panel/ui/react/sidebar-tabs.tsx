import type { DragEvent } from 'react';
import { useStore } from './store.ts';
import { panelStore } from './panel-store.ts';
import { IconButton, Tabs, type TabModel } from './design-system/index.ts';
import { SearchField } from './composites/index.ts';

export type SidebarTabsModel = {
  empty: boolean; search: string | null; view: string; activeCount: number; archiveCount: number;
  onView: (view: 'projects' | 'archive') => void; onOpenSearch: () => void; onCloseSearch: () => void;
  onSearch: (value: string) => void; onOpenFirst: () => void;
  onDragOver: (event: DragEvent<HTMLButtonElement>) => void; onDragLeave: (event: DragEvent<HTMLButtonElement>) => void; onDrop: (event: DragEvent<HTMLButtonElement>) => void;
};

/** The strip along the top of the project list: Active and Archive with their counts, or the search bar, or the lone Active label. */
export function SidebarTabs({ empty, search, view, activeCount, archiveCount, onView, onOpenSearch, onCloseSearch, onSearch, onOpenFirst, onDragOver, onDragLeave, onDrop }: SidebarTabsModel) {
  const { model: marks } = useStore(panelStore.dragMarks);
  if (empty) return <div className="nav-tabs xrb-tabs xrb-tabs-compact"><span className="xrb-tab">Active</span></div>;
  if (search !== null) return (
    <div className="nav-tabs xrb-tabs xrb-tabs-compact xrb-search-bar" data-xrb-tabs-search="">
      <SearchField label="Search projects and archive" placeholder="Search projects and archive" value={search} onSearch={onSearch} onClose={onCloseSearch} onSubmit={onOpenFirst} />
    </div>
  );
  const drag = { onDragOver, onDragLeave, onDrop };
  const tab = (key: 'projects' | 'archive', label: string, count: number): TabModel => ({
    key, label, count, props: { 'data-view': key, ...drag },
    className: `xrb-tab${marks?.tab === key ? ' xrb-drop-target' : ''}`,
  });
  return (
    <Tabs label="Projects" stripId="project-inventory" className="nav-tabs xrb-tabs-compact" tabs={[tab('projects', 'Active', activeCount), tab('archive', 'Archive', archiveCount)]} selected={view} onSelect={key => onView(key as 'projects' | 'archive')}>
      <IconButton icon="search" label="Search" id="search-open" title="Search projects" data-react-island="" onClick={onOpenSearch} />
    </Tabs>
  );
}
