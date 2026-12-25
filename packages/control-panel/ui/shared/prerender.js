/**
 * Resolves once the page is in view: at once for an ordinary page, and at activation for a page the browser loaded out
 * of sight (restart swap, section prerender). Code that starts a stream, a session or a repeating read waits on it.
 */
export function whenShown(doc = document) {
  if (!doc.prerendering) return Promise.resolve();
  return new Promise(resolve => doc.addEventListener('prerenderingchange', () => resolve(), { once: true }));
}
