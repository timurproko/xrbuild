/**
 * The page-loading card's content: a spinner beside the heading and a line saying the page will show when ready.
 * The card element itself (`#page-loading`, `[data-page-loading]`) is in each page's HTML, so it can show before any script loads.
 */
export function LoadingStatus({ titleId }: { titleId?: string }) {
  return <div className="ds-progress-status"><span className="ds-progress-spinner" aria-hidden="true" /><div><h3 id={titleId}>Loading</h3><p className="muted">The page will show when it is ready.</p></div></div>;
}

/** What the status bar shows while the panel restarts: a spacer and the Reloading item. */
export function ReloadingItems({ label }: { label: string }) {
  return <>
    <span className="ds-status-spacer" aria-hidden="true" />
    <span className="ds-status-item ds-status-reloading" data-status-reloading="" role="status"><span className="ds-status-reloading-spinner" aria-hidden="true" /><span>{label}</span></span>
  </>;
}
