// Loaded before styles so a saved appearance never flashes the opposite palette.
(() => {
  // Remote typography is optional: never block the local shell's first paint on it.
  document.addEventListener('load', event => {
    if (event.target instanceof HTMLLinkElement && event.target.hasAttribute('data-xrb-fonts')) event.target.media = 'all';
  }, true);
  const root = document.documentElement, key = 'panel.theme';
  // A restart that reloads this page marks it until the page is ready (page-loading.js); the status bar shows
  // "Reloading automatically…" meanwhile and the page stays visible. A page without delayed loading never takes the
  // handoff, and the mark never stays longer than 20 s.
  try {
    const at = Number(sessionStorage.getItem('panel.restartHandoff'));
    if (at > 0 && Date.now() - at < 120000) {
      root.dataset.restartHandoff = '';
      const release = () => { delete root.dataset.restartHandoff; document.xrbStatusBar?.syncBlocked(); };
      document.addEventListener('DOMContentLoaded', () => { if (!document.querySelector('[data-page-content]')) release(); }, { once: true });
      setTimeout(release, 20000);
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
