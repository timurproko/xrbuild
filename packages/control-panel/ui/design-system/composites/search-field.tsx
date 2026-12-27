import { Icon, IconButton } from '../components/index.ts';

/**
 * A search bar's three parts: the magnifier, the field and a close button. The host strip supplies the bar around them.
 * Escape closes the search and Enter opens the first match.
 */
export type SearchFieldProps = { label: string; placeholder?: string; value: string; onSearch: (value: string) => void; onClose: () => void; onSubmit?: () => void; closeId?: string; listId?: string };

export function SearchField({ label, placeholder = label, value, onSearch, onClose, onSubmit, closeId = 'search-close', listId }: SearchFieldProps) {
  return <>
    <span className="ds-search-icon" aria-hidden="true"><Icon name="search" /></span>
    <input type="search" className="ds-search-input" placeholder={placeholder} defaultValue={value} aria-label={label}
      role={listId ? 'combobox' : undefined} aria-controls={listId} aria-expanded={listId ? true : undefined} aria-autocomplete={listId ? 'list' : undefined}
      onInput={event => onSearch(event.currentTarget.value)} onKeyDown={event => {
      if (listId) return; // The dropdown owns keyboard navigation and focus while it is open.
      if (event.key === 'Escape') { event.preventDefault(); onClose(); }
      if (event.key === 'Enter') onSubmit?.();
    }} />
    <IconButton icon="close" id={listId ? undefined : closeId} className="ds-search-close" data-search-clear={listId ? '' : undefined} label={listId ? 'Clear search' : 'Close'} title={listId ? 'Clear search' : 'Close search (Esc)'} data-react-island="" tabIndex={listId ? -1 : undefined} onClick={onClose} />
  </>;
}

/** A sidebar's search bar: the field in the strip that holds the sidebar's tabs while no search is open. */
export function SearchBar(props: SearchFieldProps) {
  return <div className="nav-tabs ds-tabs ds-tabs-compact ds-search-bar" data-ds-tabs-search=""><SearchField {...props} /></div>;
}
