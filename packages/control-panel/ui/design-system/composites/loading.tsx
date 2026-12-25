import type { HTMLAttributes } from 'react';

/**
 * The page-loading card's content: a spinner beside the heading and a line saying the page will show when ready.
 * The card element itself (`#page-loading`, `[data-page-loading]`) is in each page's HTML, so it can show before any script loads.
 */
export function LoadingStatus({ titleId }: { titleId?: string }) {
  return <div className="xrb-progress-status"><span className="xrb-progress-spinner" aria-hidden="true" /><div><h3 id={titleId}>Loading</h3><p className="muted">The page will show when it is ready.</p></div></div>;
}

/** The whole card, as the Design library draws it and as a page without the card in its HTML gets it. */
export function Loading({ titleId, ...rest }: { titleId?: string } & HTMLAttributes<HTMLDivElement>) {
  return <div className="xrb-loading-card" role="status" aria-label={titleId ? undefined : 'Loading'} aria-labelledby={titleId} {...rest}><LoadingStatus titleId={titleId} /></div>;
}

/** What the status bar shows while the panel restarts: a spacer and the Reloading item. */
export function ReloadingItems({ label }: { label: string }) {
  return <>
    <span className="xrb-status-spacer" aria-hidden="true" />
    <span className="xrb-status-item xrb-status-reloading" data-status-reloading="" role="status"><span className="xrb-status-reloading-spinner" aria-hidden="true" /><span>{label}</span></span>
  </>;
}

/** The placeholder bar that carries the Reloading item until the real status bar mounts after a restart. */
export function ReloadingBar({ label, ...rest }: { label: string } & HTMLAttributes<HTMLElement>) {
  return <footer className="xrb-status-bar" {...rest}><ReloadingItems label={label} /></footer>;
}
