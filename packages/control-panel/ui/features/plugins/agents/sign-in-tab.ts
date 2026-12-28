export function signInAddress(value?: string): string | undefined {
  if (!value) return;
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) return url.href;
  } catch { /* malformed or not yet available */ }
}

export function closeSignInTab(tab: Window | null) {
  try { tab?.close(); } catch { /* The browser or the person closed it first. */ }
}

/** Must be called directly from the click. No third-party page loads while it can see our window. */
export function prepareSignInTab(): Window | null {
  let tab: Window | null = null;
  try {
    tab = window.open('about:blank', '_blank');
    if (!tab) return null;
    tab.opener = null;
    if (tab.opener !== null) throw new Error('Could not detach the sign-in tab.');
    return tab;
  } catch { closeSignInTab(tab); return null; }
}

/** Navigate only the window reserved by a click above. Never create a window in a response handler. */
export function sendSignInTab(tab: Window, href: string) {
  try {
    if (tab.closed) return;
    const link = tab.document.createElement('a');
    link.href = href; link.target = '_self'; link.referrerPolicy = 'no-referrer'; link.rel = 'noopener noreferrer';
    tab.document.body.append(link); link.click();
  } catch { closeSignInTab(tab); }
}
