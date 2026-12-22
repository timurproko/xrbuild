// A publisher's sign-in and prerequisite on its plugin's Settings page, and the Publish tab's result block. Pure
// markup builders shared by the panel and the Design gallery; the panel binds the actions (data attributes).

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/**
 * What stands between a publisher and publishing, as Settings shows it: Install with the Prerequisite chip while its
 * prerequisite is missing, the reason alone when it cannot be installed, otherwise the account row (name and Sign
 * out, Sign in, or the reported problem). `status` is one `destinationStatus` entry of the plugin inventory; `busy`
 * names the action whose job is running. Empty for a publisher that declares neither.
 */
export function publisherAccessHtml(status, { disabled = false, busy = null } = {}) {
  if (!publisherAccessShown(status)) return '';
  const name = esc(status.publisher), setup = status.setup;
  const lock = disabled || !!busy ? 'disabled' : '';
  const account = status.account;
  if (setup && setup.state !== 'ready') {
    const installable = setup.state === 'setup-required';
    const prerequisite = `<div class="settings-publisher-access settings-prerequisite" data-publisher-access="${name}" data-access-state="${installable ? 'setup-required' : 'blocked'}">
      <div class="settings-prerequisite-head">${installable ? `<button type="button" class="xrb-setup-install" data-publisher-action="setup" data-publisher="${name}" ${busy === 'setup' ? 'aria-busy="true"' : ''} ${lock}><span>${esc(setup.action ?? 'Install')}</span></button>` : ''}<span class="state busy">Prerequisite</span></div>
      ${setup.reason ? `<p class="xrb-help">${esc(setup.reason)}</p>` : ''}
    </div>`;
    // A step after sign-in (for example, enabling hosting) keeps the account row above it; a missing tool replaces it.
    return (['signedIn', 'signedOut'].includes(account?.state) ? accountRow(name, account, busy, lock) : '') + prerequisite;
  }
  const site = status.configured && status.origin && account?.state === 'signedIn'
    ? `<div class="settings-publisher-access settings-site"><span class="settings-account-label">Site address</span><div class="settings-account-who"><span class="settings-account-text">${esc(status.origin)}</span></div></div>` : '';
  return accountRow(name, account, busy, lock) + site;
}

function accountRow(name, account, busy, lock) {
  // null: the sign-in could not be read at discovery (for example, the prerequisite was just installed).
  const state = account?.state ?? 'unavailable';
  const who = state === 'signedIn'
    ? `<span class="xrb-status-dot ok" aria-hidden="true"></span><span class="settings-account-text"><strong>${esc(account.name)}</strong>${account.detail ? `<span class="xrb-help">${esc(account.detail)}</span>` : ''}</span>`
    : state === 'signedOut'
      ? `<span class="xrb-status-dot warn" aria-hidden="true"></span><span class="settings-account-text"><strong>Not signed in</strong>${account?.problem ? `<span class="xrb-help">${esc(account.problem)}</span>` : ''}</span>`
      : `<span class="xrb-status-dot warn" aria-hidden="true"></span><span class="settings-account-text"><strong>Sign-in unavailable</strong><span class="xrb-help">${esc(account?.problem ?? 'The sign-in could not be read. Try again later.')}</span></span>`;
  const action = state === 'signedIn' ? 'sign-out' : state === 'signedOut' ? 'sign-in' : null;
  const button = action ? `<button type="button" class="action-button" data-publisher-action="${action}" data-publisher="${name}" ${busy === action ? 'aria-busy="true"' : ''} ${lock}>${action === 'sign-in' ? 'Sign in' : 'Sign out'}</button>` : '';
  return `<div class="settings-publisher-access settings-account" data-publisher-access="${name}" data-access-state="${state}">
    <span class="settings-account-label">Account</span>
    <div class="settings-account-row"><div class="settings-account-who" role="status">${who}</div>${button}</div>
  </div>`;
}

/** Whether a publisher shows an access row at all: a pending prerequisite, or an account it reports on. */
export function publisherAccessShown(status) {
  if (!status?.publisher) return false;
  return (!!status.setup && status.setup.state !== 'ready') || Object.hasOwn(status, 'account');
}

/** Whether the access row already says why the publisher is not configured (so the problem line is not repeated). */
export function publisherAccessExplains(status) {
  if (!status?.publisher) return false;
  if (status.setup && status.setup.state !== 'ready') return true;
  return Object.hasOwn(status, 'account') && status.account?.state !== 'signedIn';
}

/**
 * A publication result block (the Publish tab draws its own copy as PublicationResult). `tone` 'warn' (amber outline) says what is missing before a publisher can be used;
 * 'error' (red outline) reports a failure. Both use the normal text colour; `configureHref` adds the Configure link.
 */
export function publicationResultHtml({ tone, title, message, configureHref = null, attributes = '' }) {
  return `<div class="publication-result ${tone === 'warn' ? 'warn' : 'error'}" role="status" ${attributes}><div class="publication-result-head"><span>${esc(title)}</span></div><span class="publication-result-text">${esc(message)}</span>${configureHref ? `<a class="publication-configure" href="${esc(configureHref)}">Configure…</a>` : ''}</div>`;
}
