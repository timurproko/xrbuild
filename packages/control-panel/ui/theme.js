// Loaded before styles so a saved appearance never flashes the opposite palette.
(() => {
  // Remote typography is optional: never block the local shell's first paint on it.
  document.addEventListener('load', event => {
    if (event.target instanceof HTMLLinkElement && event.target.hasAttribute('data-xrb-fonts')) event.target.media = 'all';
  }, true);
  const root = document.documentElement, key = 'panel.theme';
  // Opt in before the first paint of the replacement, but never opt ordinary navigation into a transition.
  document.xrbEnableReloadTransition = () => {
    let style = document.head.querySelector('style[data-panel-reload-transition]');
    if (!style) {
      style = document.createElement('style');
      style.dataset.panelReloadTransition = '';
      style.textContent = '@view-transition { navigation: auto; }';
      document.head.append(style);
    }
    return () => style.remove();
  };
  try {
    const at = Number(sessionStorage.getItem('panel.restartHandoff'));
    if (at > 0 && Date.now() - at < 120000) {
      root.dataset.restartHandoff = '';
      const optOut = document.xrbEnableReloadTransition();
      let transition, released = false;
      const release = () => {
        if (released) return;
        released = true;
        clearTimeout(deadline);
        transition?.skipTransition();
        transition = null;
        optOut();
      };
      // A stalled page must not keep covering its loading feedback with an old frame.
      const deadline = setTimeout(release, 20000);
      document.xrbReleaseReloadFrame = release;
      addEventListener('pagereveal', event => {
        if (released) { event.viewTransition?.skipTransition(); return; }
        transition = event.viewTransition;
        if (transition) void transition.finished.then(release, release);
        else release();
      }, { once: true });
      document.addEventListener('DOMContentLoaded', () => {
        if (document.body?.hasAttribute('data-page-shell-pending')) return;
        delete root.dataset.restartHandoff;
        document.xrbStatusBar?.syncBlocked();
        release();
      }, { once: true });
    }
  } catch {}
  const normalize = value => ['light', 'dark'].includes(value) ? value : 'system';
  const apply = value => {
    const theme = normalize(value);
    if (theme === 'system') delete root.dataset.theme;
    else root.dataset.theme = theme;
    window.dispatchEvent(new Event('xrb-theme-change'));
  };
  let saved;
  try { saved = localStorage.getItem(key); } catch {}
  apply(saved);
  window.xrbTheme = Object.freeze({
    get: () => normalize(root.dataset.theme),
    set: value => {
      const theme = normalize(value);
      try {
        if (theme === 'system') localStorage.removeItem(key);
        else localStorage.setItem(key, theme);
      } catch {}
      apply(theme);
    },
  });
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) apply(event.newValue);
  });
})();
