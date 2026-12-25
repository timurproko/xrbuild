// The library's sidebar and the page beside it. The sidebar is the Apps one: a tab per section (Tokens, Components,
// Samples) in place of Active and Archive, names grouped by kind, and the Apps search bar (a search button opens it in
// place of the tabs, X or Esc closes it, Enter opens the first match), which searches every section. Three section tabs
// fill the strip at the sidebar's compact width, so the search button sits between the tabs and the list, outside the
// list's scroll so it stays in view, as the Apps New project button does below its list.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon, Tabs } from '/design-system/components/index.ts';
import { SearchBar } from '/design-system/composites/index.ts';
import { SidebarAdd, SidebarEmpty, SidebarItem, SidebarList, SidebarSection } from '/design-system/composites/sidebar-list.tsx';
import { LoadedPage } from './page-view.tsx';
import { GROUPS, PAGES, SECTIONS, groupsOf, pageById, type PageEntry, type Section } from './pages.ts';

export const matching = (query: string): PageEntry[] => {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return PAGES.filter(entry => words.every(word => `${entry.name} ${entry.group} ${entry.section}`.toLowerCase().includes(word)));
};

function SidebarHead({ search, section, onSection, onClose, onSearch, onSubmit }: {
  search: string | null; section: Section; onSection(section: Section): void; onClose(): void; onSearch(value: string): void; onSubmit(): void;
}) {
  if (search !== null) return <SearchBar label="Search components" placeholder="Search components" value={search} onSearch={onSearch} onClose={onClose} onSubmit={onSubmit} />;
  return (
    <Tabs label="Design sections" className="nav-tabs xrb-tabs-compact" idPrefix="design-section-" selected={section} onSelect={key => onSection(key as Section)}
      tabs={SECTIONS.map(key => ({ key, label: key, props: { 'data-section': key } }))} />
  );
}

export function LibraryShell({ initial, onSelect }: { initial: string; onSelect(id: string): void }) {
  const [selected, setSelected] = useState(initial);
  const [section, setSection] = useState<Section>(pageById(initial)!.section);
  const [search, setSearch] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  // An open search lists matches from every section; otherwise the list is the chosen section's pages.
  const visible = useMemo(() => (search ? matching(search) : PAGES.filter(entry => entry.section === section)), [search, section]);
  const searching = search !== null;
  // The field mounts only while the search is open, so focus follows the opening as it does in the Apps sidebar.
  useEffect(() => {
    if (searching) document.querySelector<HTMLInputElement>('#design-nav .xrb-search-input')?.focus();
  }, [searching]);
  const choose = (id: string) => { setSelected(id); setSection(pageById(id)!.section); onSelect(id); };
  useEffect(() => {
    list.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [selected]);
  useEffect(() => {
    const popstate = () => {
      const entry = pageById(new URLSearchParams(location.search).get('page')) ?? pageById(initial)!;
      setSelected(entry.id); setSection(entry.section);
    };
    addEventListener('popstate', popstate);
    return () => removeEventListener('popstate', popstate);
  }, [initial]);
  const entry = pageById(selected)!;
  return (
    <>
      <nav id="design-nav" className="xrb-workspace-sidebar" aria-label="Components">
        <SidebarHead search={search} section={section} onSection={setSection} onClose={() => setSearch(null)} onSearch={setSearch}
          onSubmit={() => { const first = visible[0]; if (first) { choose(first.id); setSearch(null); } }} />
        {searching ? null : <SidebarAdd id="search-open" className="design-search-open" onClick={() => setSearch('')}><Icon name="search" /><span>Search components</span></SidebarAdd>}
        <SidebarList ref={list} compact>
          {(search ? GROUPS : groupsOf(section)).map(group => {
            const entries = visible.filter(item => item.group === group);
            // A section of one group (Tokens) needs no heading repeating the tab's name.
            const heading = search || groupsOf(section).length > 1 ? group : undefined;
            return entries.length ? (
              <SidebarSection key={group} heading={heading}>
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
