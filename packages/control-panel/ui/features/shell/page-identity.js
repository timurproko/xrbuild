// Lightweight shell identity: use the same emoji SVG favicon and theme tint as Apps, Plugins and Design.
import { setPageIdentity } from '../../design-system/design-system.js';

const { pageProduct, pageGlyph } = document.documentElement.dataset;
if (pageProduct && pageGlyph) {
  const identity = () => setPageIdentity(pageProduct, pageGlyph, getComputedStyle(document.documentElement).getPropertyValue('--xrb-glyph-filter').trim());
  identity();
  window.addEventListener('xrb-theme-change', identity);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', identity);
}
