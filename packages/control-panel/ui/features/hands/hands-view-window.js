/**
 * Shows the 3D hand view in its own window on another display while the panel stays where it is, so settings can be
 * changed on one monitor and watched on the other. The canvas moves into the window and back; nothing restarts.
 * Browsers enter fullscreen only on a user's click inside the window itself: the window covers the chosen display and
 * the first click or key there fills it, with no button in the way. It fills at once where Chrome allows this site
 * automatic fullscreen (its "Automatic full screen" site setting or policy), or opens it as a fullscreen popup.
 */
export function openViewWindow({ screen, canvas, viewport, view, onClose = () => {} }) {
  const area = screen ?? window.screen;
  const left = area.availLeft ?? area.left ?? 0, top = area.availTop ?? area.top ?? 0;
  const features = `popup,left=${left},top=${top},width=${area.availWidth ?? area.width},height=${area.availHeight ?? area.height}${screen ? ',fullscreen' : ''}`;
  const win = window.open('/features/hands/hands-view-window.html', 'xrb-hands-view', features);
  if (!win) throw new Error('The browser blocked the view window: allow pop-ups for this page, then try again');
  let closed = false, attached = false, watch = 0;
  viewport.dataset.viewAway = '';
  const attach = () => {
    const doc = win.document, host = doc.getElementById('host');
    if (closed || attached || !host) return;
    attached = true;
    host.append(canvas); view?.setHost(host, win);
    let refusal = '';
    const fill = () => { if (!doc.fullscreenElement) void doc.documentElement.requestFullscreen(screen ? { screen } : undefined).catch(error => { refusal = error?.message ?? String(error); }); };
    // Without a click this succeeds only where Chrome allows the site automatic fullscreen (site setting or policy),
    // and only while this window is the active one. It opens on another display while the panel's window can stay
    // active, so each try first brings it to the front; tries repeat for a few seconds, and again on focus.
    const bringForward = () => { try { win.focus(); } catch {} };
    bringForward(); fill();
    let tries = 0;
    const retry = win.setInterval(() => {
      if (closed || doc.fullscreenElement) { win.clearInterval(retry); return; }
      if (++tries > 40) { win.clearInterval(retry); console.warn(`[hands-view] fullscreen refused without a click: ${refusal || 'no reason given'}`); return; }
      bringForward(); fill();
    }, 150);
    win.addEventListener('focus', fill);
    doc.addEventListener('visibilitychange', fill);
    for (const type of ['pointerdown', 'keydown']) doc.addEventListener(type, fill, { capture: true });
    win.addEventListener('pagehide', restore);
  };
  function restore() {
    if (closed) return; closed = true; clearInterval(watch);
    viewport.prepend(canvas); view?.setHost(); delete viewport.dataset.viewAway;
    window.removeEventListener('pagehide', close);
    onClose();
  }
  function close() { if (!win.closed) win.close(); restore(); }
  // The page loads asynchronously; the canvas moves in once it is there. A window closed early, or with its own X
  // (which can miss pagehide), is noticed here too.
  watch = setInterval(() => { if (win.closed) restore(); else if (!attached && win.document.readyState === 'complete') attach(); }, 100);
  win.addEventListener('load', attach);
  window.addEventListener('pagehide', close);
  win.focus();
  return { close, get open() { return !closed; } };
}
