// Canvas text and the kit's font. A canvas draws text with whatever face the page has loaded at that moment. A system font
// such as Segoe UI that no page text has used yet may not be loaded on the first draw: Chromium (and so the desktop host)
// loads Windows system fonts on demand, and until then the draw falls back to another face, often a narrow one. Labels
// draw once, so they kept that face. The kit therefore asks the page for each family and weight it draws with, and
// redraws its text whenever that family's measurements change (the real face arrived).

/** A text the probe measures: wide and narrow letters, so a fallback face measures differently from the real one. */
const PROBE = 'Hamburgefonstiv WMQ 0123 il.';
const WEIGHTS = [400, 600, 700];
/** When the probe measures again after a family is first asked for (ms), besides when the page's fonts are ready. */
const CHECKS = [30, 120, 400, 1000, 2500, 5000];

type Redraw = { redrawText(): void };
const watched = new Map<string, string>();
const texts = new Set<WeakRef<Redraw>>();
const listeners = new Set<() => void>();

function measure(family: string): string {
  const canvas = globalThis.document?.createElement?.('canvas') as HTMLCanvasElement | undefined, ctx = canvas?.getContext?.('2d');
  if (!ctx) return '';
  return WEIGHTS.map((weight) => { ctx.font = `${weight} 64px ${family}`; return ctx.measureText(PROBE).width.toFixed(2); }).join('/');
}

/** Redraws every live text (and tells listeners, such as layouts that wrap text) after a family's face arrived. */
function changed(): void {
  for (const ref of texts) { const text = ref.deref(); if (text) text.redrawText(); else texts.delete(ref); }
  for (const listener of listeners) listener();
}

function check(family: string): void {
  const now = measure(family);
  if (now === watched.get(family)) return;
  watched.set(family, now);
  changed();
}

/**
 * Asks the page for `family` at the kit's weights (an invisible element in the page uses them, so the renderer loads the
 * faces) and measures again a few times and once the page's fonts are ready. Called by every text the kit draws.
 */
export function useKitFont(family: string): void {
  if (watched.has(family)) return;
  watched.set(family, measure(family));
  const doc = globalThis.document as Document | undefined;
  try {
    if (doc?.body && typeof doc.createElement === 'function') {
      const holder = doc.createElement('div');
      if (holder.style) {
        holder.setAttribute?.('aria-hidden', 'true');
        Object.assign(holder.style, { position: 'fixed', left: '-10000px', top: '0', opacity: '0', pointerEvents: 'none', whiteSpace: 'nowrap' });
        for (const weight of WEIGHTS) {
          const span = doc.createElement('span');
          Object.assign(span.style, { fontFamily: family, fontWeight: String(weight), fontSize: '16px' });
          span.textContent = PROBE;
          holder.appendChild?.(span);
        }
        doc.body.appendChild(holder);
      }
    }
  } catch { /* no DOM to ask in (tests): measuring still works */ }
  for (const ms of CHECKS) (setTimeout(() => check(family), ms) as unknown as { unref?: () => void }).unref?.();
  void doc?.fonts?.ready?.then(() => check(family));
  // A face loaded later (another font request finishing) is picked up too.
  doc?.fonts?.addEventListener?.('loadingdone', () => check(family));
}

/** Registers a text the kit redraws when a face arrives; held weakly, so a text that is never disposed is not kept. */
export function watchKitText(text: Redraw): () => void {
  const ref = new WeakRef(text);
  texts.add(ref);
  return () => { texts.delete(ref); };
}

/** Calls `listener` after a face arrived (for layouts that measure text, such as wrapped lines). Returns the unsubscribe. */
export function onKitFontChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Test seam: measure every watched family now. */
export function recheckKitFonts(): void { for (const family of watched.keys()) check(family); }
