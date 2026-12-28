// What the panel needs to know about a publisher's sign-in and prerequisite, and the Publish tab's result block. The
// sign-in row itself is the PublisherAccess component (features/plugins/publisher-access.tsx); the design gallery draws that same one.

export interface PublisherStatus {
  publisher?: unknown;
  setup?: { state?: string } | null;
  account?: { state?: string } | null;
  [key: string]: unknown;
}

const esc = (value: unknown): string => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** Whether a publisher shows an access row at all: a pending prerequisite, or an account it reports on. */
export function publisherAccessShown(status: PublisherStatus | null | undefined): boolean {
  if (!status?.publisher) return false;
  return (!!status.setup && status.setup.state !== 'ready') || Object.hasOwn(status, 'account');
}

/** Whether the access row already says why the publisher is not configured (so the problem line is not repeated). */
export function publisherAccessExplains(status: PublisherStatus | null | undefined): boolean {
  if (!status?.publisher) return false;
  if (status.setup && status.setup.state !== 'ready') return true;
  return Object.hasOwn(status, 'account') && status.account?.state !== 'signedIn';
}

/**
 * A publication result block (the Publish tab draws its own copy as PublicationResult). `tone` 'warn' (amber outline) says what is missing before a publisher can be used;
 * 'error' (red outline) reports a failure. Both use the normal text colour; `configureHref` adds the Configure link.
 */
export function publicationResultHtml({ tone, title, message, configureHref = null, attributes = '' }: { tone: string; title: string; message: string; configureHref?: string | null; attributes?: string }): string {
  return `<div class="publication-result ${tone === 'warn' ? 'warn' : 'error'}" role="status" ${attributes}><div class="publication-result-head"><span>${esc(title)}</span></div><span class="publication-result-text">${esc(message)}</span>${configureHref ? `<a class="publication-configure" href="${esc(configureHref)}">Configure…</a>` : ''}</div>`;
}
