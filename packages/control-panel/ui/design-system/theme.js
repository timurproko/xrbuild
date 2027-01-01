// Loaded before styles so a saved appearance never flashes the opposite palette.
(() => {
  // Remote typography is optional: never block the local shell's first paint on it.
  document.addEventListener('load', event => {
    if (event.target instanceof HTMLLinkElement && event.target.hasAttribute('data-ds-fonts')) event.target.media = 'all';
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
      root.dataset.restartHandoff = sessionStorage.getItem('panel.restartHandoffKind') ?? '';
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
  // A page the browser loads out of sight for a background swap (background-swap.js) tells the page in view, through
  // localStorage, that it started, when it has drawn its content (the moment a held frame is released), when its startup
  // reads have finished (the body attribute its root's data-background-swap names, if any), or that the browser dropped
  // it. Its sessionStorage is a copy of the page in view's, taken when the load began.
  try {
    const nonce = document.prerendering && sessionStorage.getItem('panel.backgroundSwap');
    if (nonce) {
      document.xrbBackgroundSwap = nonce;
      const tell = state => { try { localStorage.setItem('panel.backgroundSwap', JSON.stringify({ nonce, state, at: Date.now() })); } catch {} };
      const settledBy = root.getAttribute('data-background-swap');
      let observer = null, drawnTold = false, readyTold = false;
      const update = nonce.startsWith('update:');
      // An Update's page can switch once drawn from the values the page before it knew (data-restart-drawn), or once its
      // own reads have loaded and the restart handoff is gone.
      const drawn = () => document.readyState === 'complete' && !!document.body && !document.body.hasAttribute('data-page-shell-pending')
        && (!update || root.dataset.restartHandoff !== 'update' || root.hasAttribute('data-restart-drawn'));
      const check = () => {
        if (readyTold || !document.prerendering) { observer?.disconnect(); return; }
        if (!drawn()) return;
        if (update || !settledBy || document.body.hasAttribute(settledBy)) {
          readyTold = true; observer?.disconnect();
          // A hidden page paints first after the switch, and Chrome then decodes its images apart from that frame, which
          // shows without them. Sync decoding puts them in the first frame; the page's own setting returns after it.
          const images = [...document.images].filter(image => image.getAttribute('decoding') !== 'sync').map(image => [image, image.getAttribute('decoding')]);
          for (const [image] of images) image.decoding = 'sync';
          document.addEventListener('prerenderingchange', () => requestAnimationFrame(() => requestAnimationFrame(() => {
            for (const [image, decoding] of images) { if (decoding === null) image.removeAttribute('decoding'); else image.setAttribute('decoding', decoding); }
          })), { once: true });
          tell('ready');
          return;
        }
        if (!drawnTold) { drawnTold = true; tell('drawn'); }
      };
      tell('started');
      addEventListener('load', () => {
        check();
        if (readyTold || !document.prerendering) return;
        observer = new MutationObserver(check);
        observer.observe(document.body, { attributes: true, attributeFilter: ['data-page-shell-pending', settledBy].filter(Boolean) });
        if (update) observer.observe(root, { attributes: true, attributeFilter: ['data-restart-handoff', 'data-restart-drawn'] });
      }, { once: true });
      addEventListener('pagehide', () => { if (document.prerendering) tell('gone'); });
    }
  } catch {}
  // A page the browser loads out of sight to show later (an updated page after a restart, a section the product menu may
  // open) acts only once shown: its writes wait for activation and its repeating timers start then. Streams, sessions and
  // other startup work wait on whenShown (shared/prerender.js). A write that finishes in a page in view raises `xrb-write` with its method and
  // address, so what was loaded ahead of it can be loaded again (features/shell/section-prerender.js).
  try {
    const shown = new Promise(resolve => { if (!document.prerendering) resolve(); else document.addEventListener('prerenderingchange', () => resolve(), { once: true }); });
    const send = window.fetch;
    window.fetch = function(input, init) {
      const method = String(init?.method ?? input?.method ?? 'GET').toUpperCase();
      if (method === 'GET' || method === 'HEAD') return send.call(this, input, init);
      const wrote = () => document.dispatchEvent(new CustomEvent('xrb-write', { detail: { method, url: String(input?.url ?? input) } }));
      const run = () => send.call(this, input, init);
      return (document.prerendering ? shown.then(run) : run()).then(value => { wrote(); return value; }, error => { wrote(); throw error; });
    };
    // Held timers get ids below zero, which the browser never gives out, and take a real id once shown.
    const start = window.setInterval, stop = window.clearInterval, held = new Map(), started = new Map();
    let next = 0;
    window.setInterval = function(handler, delay, ...args) {
      if (!document.prerendering || typeof handler !== 'function') return start.call(this, handler, delay, ...args);
      const id = --next;
      held.set(id, [handler, delay, args]);
      return id;
    };
    window.clearInterval = function(id) {
      if (held.delete(id)) return;
      stop.call(this, started.get(id) ?? id);
      started.delete(id);
    };
    void shown.then(() => { for (const [id, [handler, delay, args]] of held) started.set(id, start.call(window, handler, delay, ...args)); held.clear(); });
  } catch {}
  const normalize = value => ['light', 'dark'].includes(value) ? value : 'system';
  const apply = value => {
    const theme = normalize(value);
    if (theme === 'system') delete root.dataset.theme;
    else root.dataset.theme = theme;
    window.dispatchEvent(new Event('ds-theme-change'));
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
