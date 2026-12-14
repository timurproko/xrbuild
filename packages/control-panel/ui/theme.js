// Loaded before styles so a saved appearance never flashes the opposite palette.
(() => {
  // Remote typography is optional: never block the local shell's first paint on it.
  document.addEventListener('load', event => {
    if (event.target instanceof HTMLLinkElement && event.target.hasAttribute('data-xrb-fonts')) event.target.media = 'all';
  }, true);
  const root = document.documentElement, key = 'panel.theme';
  // A Restart that reloads this page hands its Restarting dialog over (page-loading.js): until the page shows that dialog,
  // nothing else of it is painted, so the old page's dialog gives way straight to the same dialog and then the ready page.
  try {
    const at = Number(sessionStorage.getItem('panel.restartHandoff'));
    if (at > 0 && Date.now() - at < 120000) {
      root.dataset.restartHandoff = '';
      const style = document.createElement('style');
      style.textContent = 'html[data-restart-handoff] body > :not(dialog[data-xrb-restart-handoff]) { visibility: hidden !important; }';
      (document.head ?? root).append(style);
      const release = () => { delete root.dataset.restartHandoff; style.remove(); };
      // A page without delayed loading never takes the handoff: show it as soon as it is parsed; never hide longer than 20 s.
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
