import { SearchBar } from '/design-system/composites/index.ts';
import { definePage } from '../library.ts';

const bar = (label: string, value: string) => (
  <SearchBar label={label} placeholder="Search apps" value={value} closeId={`${label.toLowerCase().replace(/ /g, '-')}-close`} onSearch={() => {}} onClose={() => {}} />
);

export default definePage({
  description: 'The search bar of a sidebar: a magnifier, a field and a close button, in the strip that holds the tabs.',
  usedIn: 'Apps sidebar, Design sidebar',
  variants: [
    { label: 'Empty', node: bar('Search empty', '') },
    { label: 'With text', node: bar('Search with text', 'studio') },
  ],
  usage: {
    import: "import { SearchBar, SearchField } from '/design-system/composites/index.ts';",
    code: '<SearchBar label="Search apps" value={query} onSearch={setQuery} onClose={close} onSubmit={openFirst} />',
    live: bar('Search usage', ''),
  },
});
