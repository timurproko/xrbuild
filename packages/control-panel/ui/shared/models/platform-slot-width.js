// Paired slots keep main's real button layout. Measurement never enters a real button or its drag image.
const widths = new Map(), managed = new WeakSet(), fontsReady = new WeakSet();
const metrics = ['font', 'fontKerning', 'fontFeatureSettings', 'fontVariationSettings', 'letterSpacing', 'textTransform', 'padding', 'border', 'boxSizing', 'lineHeight'];
export function sizePairedPlatformSlots(group, mapping, labels) {
  if (!group?.isConnected) return;
  const doc = group.ownerDocument;
  if (doc.fonts && (!fontsReady.has(doc) || doc.fonts.status === 'loading')) {
    void doc.fonts.ready.then(() => { fontsReady.add(doc); sizePairedPlatformSlots(group, mapping, labels); }); return;
  }
  const desired = new Map();
  for (const row of Object.values(mapping)) {
    const identities = [...new Set([row.run, row.build].filter(Boolean))];
    const texts = [...new Set(identities.map(id => labels[id]).filter(Boolean))];
    if (identities.length < 2 || texts.length < 2 || identities.some(id => !labels[id])) continue;
    for (const button of group.querySelectorAll('button[data-choice]')) {
      if (!Object.values(row).includes(button.dataset.choice)) continue;
      const style = getComputedStyle(button), key = JSON.stringify([texts, metrics.map(name => style[name]), devicePixelRatio]);
      let width = widths.get(key);
      if (width === undefined) {
        const probe = doc.createElement('button'); probe.type = 'button'; probe.tabIndex = -1; probe.setAttribute('aria-hidden', 'true');
        Object.assign(probe.style, { position: 'fixed', left: '-10000px', top: '0', visibility: 'hidden', whiteSpace: 'nowrap', width: 'max-content', minWidth: '0', maxWidth: 'none', margin: '0' });
        for (const name of metrics) probe.style[name] = style[name];
        doc.body.append(probe);
        try { width = Math.ceil(Math.max(...texts.map(text => { probe.textContent = text; return probe.getBoundingClientRect().width; }))); }
        finally { probe.remove(); }
        widths.set(key, width); if (widths.size > 64) widths.delete(widths.keys().next().value);
      }
      desired.set(button, `${width}px`);
    }
  }
  for (const button of group.querySelectorAll('button[data-choice]')) {
    const value = desired.get(button);
    if (value) { if (button.style.minWidth !== value) button.style.minWidth = value; managed.add(button); }
    else if (managed.has(button)) { button.style.minWidth = ''; managed.delete(button); }
  }
}
export function watchPairedPlatformSlotWidths(refresh, doc = document) {
  const changed = () => refresh(), fontsChanged = () => { widths.clear(); refresh(); };
  const observer = new MutationObserver(changed);
  observer.observe(doc.documentElement, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] });
  if (doc.body) observer.observe(doc.body, { attributes: true, attributeFilter: ['class', 'style', 'data-theme'] });
  window.addEventListener('resize', changed); window.visualViewport?.addEventListener('resize', changed);
  doc.fonts?.addEventListener('loadingdone', fontsChanged); void doc.fonts?.ready.then(changed);
  let resolution;
  const zoomChanged = () => { resolution?.removeEventListener('change', zoomChanged); resolution = matchMedia(`(resolution: ${devicePixelRatio}dppx)`); resolution.addEventListener('change', zoomChanged); refresh(); };
  zoomChanged();
  return () => { observer.disconnect(); resolution?.removeEventListener('change', zoomChanged); window.removeEventListener('resize', changed); window.visualViewport?.removeEventListener('resize', changed); doc.fonts?.removeEventListener('loadingdone', fontsChanged); };
}
