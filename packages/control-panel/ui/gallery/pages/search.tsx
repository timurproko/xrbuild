import { SearchField } from '/design-system/composites/index.ts';
import { definePage } from '../library.ts';

const bar = (label: string, value: string) => (
  <div className="nav-tabs xrb-tabs xrb-tabs-compact xrb-search-bar" data-xrb-tabs-search="">
    <SearchField label={label} placeholder="Search apps" value={value} closeId={`${label.toLowerCase().replace(/ /g, '-')}-close`} onSearch={() => {}} onClose={() => {}} />
  </div>
);

export default definePage({
  description: 'The search bar of a sidebar: a magnifier, a field and a close button.',
  usedIn: 'Apps sidebar',
  variants: [
    { label: 'Empty', node: bar('Search empty', '') },
    { label: 'With text', node: bar('Search with text', 'studio') },
    { label: 'Clear', node: bar('Search clear', 'studio') },
  ],
  usage: {
    import: "import { SearchField } from '/design-system/composites/index.ts';",
    code: '<SearchField label="Search apps" value={query} onSearch={setQuery} onClose={close} onSubmit={openFirst} />',
    live: bar('Search usage', ''),
  },
});
