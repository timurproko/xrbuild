// The library's sidebar and the page beside it. The sidebar is the Apps one: names only, grouped by purpose, with the Apps
// search bar (a search button opens it, X or Esc closes it, Enter opens the first match).
import { useEffect, useMemo, useRef, useState } from 'react';
import { IconButton } from '/design-system/components/index.ts';
import { SearchField } from '/design-system/composites/index.ts';
import { SidebarEmpty, SidebarItem, SidebarList, SidebarSection } from '/design-system/composites/sidebar-list.tsx';
import { LoadedPage } from './page-view.tsx';
import { GROUPS, PAGES, pageById, type PageEntry } from './pages.ts';

export const matching = (query: string): PageEntry[] => {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return PAGES.filter(entry => words.every(word => `${entry.name} ${entry.group}`.toLowerCase().includes(word)));
};

function SidebarHead({ search, onOpen, onClose, onSearch, onSubmit }: {
  search: string | null; onOpen(): void; onClose(): void; onSearch(value: string): void; onSubmit(): void;
}) {
  if (search !== null) return (
    <div className="nav-tabs xrb-tabs xrb-tabs-compact xrb-search-bar" data-xrb-tabs-search="">
      <SearchField label="Search components" placeholder="Search components" value={search} onSearch={onSearch} onClose={onClose} onSubmit={onSubmit} />
    </div>
  );
  return (
    <div className="nav-tabs xrb-tabs xrb-tabs-compact">
      <span className="xrb-tab">Components</span>
      <IconButton icon="search" label="Search" id="search-open" title="Search components" data-react-island="" onClick={onOpen} />
    </div>
  );
}

export function LibraryShell({ initial, onSelect }: { initial: string; onSelect(id: string): void }) {
  const [selected, setSelected] = useState(initial);
  const [search, setSearch] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const visible = useMemo(() => (search ? matching(search) : PAGES), [search]);
  const searching = search !== null;
  // The field mounts only while the search is open, so focus follows the opening as it does in the Apps sidebar.
  useEffect(() => {
    if (searching) document.querySelector<HTMLInputElement>('#design-nav .xrb-search-input')?.focus();
  }, [searching]);
  const choose = (id: string) => { setSelected(id); onSelect(id); };
  useEffect(() => {
    list.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [selected]);
  useEffect(() => {
    const popstate = () => setSelected(pageById(new URLSearchParams(location.search).get('page'))?.id ?? initial);
    addEventListener('popstate', popstate);
    return () => removeEventListener('popstate', popstate);
  }, [initial]);
  const entry = pageById(selected)!;
  return (
    <>
      <nav id="design-nav" className="xrb-workspace-sidebar" aria-label="Components">
        <SidebarHead search={search} onOpen={() => setSearch('')} onClose={() => setSearch(null)} onSearch={setSearch}
          onSubmit={() => { const first = visible[0]; if (first) { choose(first.id); setSearch(null); } }} />
        <SidebarList ref={list} compact>
          {GROUPS.map(group => {
            const entries = visible.filter(item => item.group === group);
            return entries.length ? (
              <SidebarSection key={group} heading={group}>
                {entries.map(item => <SidebarItem key={item.id} data-page={item.id} aria-current={item.id === selected ? 'true' : undefined} onClick={() => choose(item.id)}>{item.name}</SidebarItem>)}
              </SidebarSection>
            ) : null;
          })}
          {visible.length ? null : <SidebarEmpty>No component matches.</SidebarEmpty>}
        </SidebarList>
      </nav>
      <main id="design-view" className="design-view" data-page={selected}>
        <LoadedPage page={entry} />
      </main>
    </>
  );
}
