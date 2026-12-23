import type { DragEvent } from 'react';
import { useStore } from './store.ts';
import { panelStore } from './panel-store.ts';
import { Icon } from './design-system/index.ts';

export type SidebarTabsModel = {
  empty: boolean; search: string | null; view: string; activeCount: number; archiveCount: number;
  onView: (view: 'projects' | 'archive') => void; onOpenSearch: () => void; onCloseSearch: () => void;
  onSearch: (value: string) => void; onOpenFirst: () => void;
  onDragOver: (event: DragEvent<HTMLButtonElement>) => void; onDragLeave: (event: DragEvent<HTMLButtonElement>) => void; onDrop: (event: DragEvent<HTMLButtonElement>) => void;
};

export function SidebarTabs({ empty, search, view, activeCount, archiveCount, onView, onOpenSearch, onCloseSearch, onSearch, onOpenFirst, onDragOver, onDragLeave, onDrop }: SidebarTabsModel) {
  const { model: marks } = useStore(panelStore.dragMarks);
  const target = (view: string) => (marks?.tab === view ? ' xrb-drop-target' : '');
  if (empty) return <span className="xrb-tab">Active</span>;
  if (search !== null) return <>
    <span className="xrb-search-icon" aria-hidden="true"><Icon name="search" /></span>
    <input type="search" className="xrb-search-input" placeholder="Search projects and archive" defaultValue={search} aria-label="Search projects and archive" onInput={event => onSearch(event.currentTarget.value)} onKeyDown={event => {
      if (event.key === 'Escape') { event.preventDefault(); onCloseSearch(); }
      if (event.key === 'Enter') onOpenFirst();
    }} />
    <button type="button" className="xrb-icon-button xrb-search-close" id="search-close" title="Close search (Esc)" aria-label="Close" data-react-island="" onClick={onCloseSearch}><Icon name="close" /></button>
  </>;
  return <>
    <button type="button" role="tab" className={`xrb-tab${target('projects')}`} data-view="projects" aria-selected={view === 'projects'} onDragOver={onDragOver} onDragLeave={onDragLeave} onDrop={onDrop} onClick={() => onView('projects')}>Active <span className="xrb-tab-count">{activeCount}</span></button>
    <button type="button" role="tab" className={`xrb-tab${target('archive')}`} data-view="archive" aria-selected={view === 'archive'} onDragOver={onDragOver} onDragLeave={onDragLeave} onDrop={onDrop} onClick={() => onView('archive')}>Archive <span className="xrb-tab-count">{archiveCount}</span></button>
    <button type="button" className="xrb-icon-button" id="search-open" title="Search projects" aria-label="Search" data-react-island="" onClick={onOpenSearch}><Icon name="search" /></button>
  </>;
}
