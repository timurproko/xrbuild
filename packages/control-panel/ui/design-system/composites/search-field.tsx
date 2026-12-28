import { SearchField, type SearchFieldProps } from '../components/search-field.tsx';
export { SearchField, type SearchFieldProps };

/** A sidebar's search bar: the field in the strip that holds the sidebar's tabs while no search is open. */
export function SearchBar(props: SearchFieldProps) {
  return <div className="nav-tabs ds-tabs ds-tabs-compact ds-search-bar" data-ds-tabs-search=""><SearchField {...props} /></div>;
}
