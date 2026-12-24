import { Icon, IconButton } from '../design-system/index.ts';

/**
 * A search bar's three parts: the magnifier, the field and a close button. The host strip supplies the bar around them.
 * Escape closes the search and Enter opens the first match.
 */
export function SearchField({ label, placeholder = label, value, onSearch, onClose, onSubmit, closeId = 'search-close' }:
  { label: string; placeholder?: string; value: string; onSearch: (value: string) => void; onClose: () => void; onSubmit?: () => void; closeId?: string }) {
  return <>
    <span className="xrb-search-icon" aria-hidden="true"><Icon name="search" /></span>
    <input type="search" className="xrb-search-input" placeholder={placeholder} defaultValue={value} aria-label={label} onInput={event => onSearch(event.currentTarget.value)} onKeyDown={event => {
      if (event.key === 'Escape') { event.preventDefault(); onClose(); }
      if (event.key === 'Enter') onSubmit?.();
    }} />
    <IconButton icon="close" id={closeId} className="xrb-search-close" label="Close" title="Close search (Esc)" data-react-island="" onClick={onClose} />
  </>;
}
