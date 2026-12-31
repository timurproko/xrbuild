import { SearchField, type SearchFieldProps } from '../components/index.ts';
export { SearchField, type SearchFieldProps };

/**
 * A sidebar's search bar: the field in the strip that holds the sidebar's tabs while no search is open. The tab strip's
 * enhancement draws its full-width line wherever it renders, inside a React root too, as the Tabs component's does.
 */
export function SearchBar(props: SearchFieldProps) {
  return <div className="nav-tabs ds-tabs ds-tabs-compact ds-search-bar" data-ds-tabs-search="" data-react-enhance=""><SearchField {...props} /></div>;
}
