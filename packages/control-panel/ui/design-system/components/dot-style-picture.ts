// A pointer dot style drawn as a picture, for a round swatch item and its menu. Pages pass the address as a Select icon, so
// the drawing stays here rather than as inline SVG in the page's script. Dot is as wide as Ring's outer edge.
const SHAPES = {
  dot: '<circle cx="12" cy="12" r="7.5" fill="{c}"/>',
  ring: '<circle cx="12" cy="12" r="6.5" fill="none" stroke="{c}" stroke-width="2"/>',
  'ring-dot': '<circle cx="12" cy="12" r="6.5" fill="none" stroke="{c}" stroke-width="2"/><circle cx="12" cy="12" r="2.5" fill="{c}"/>',
};

export type DotStyle = keyof typeof SHAPES;

/** A data address of the dot style's picture in `color`. */
export function dotStylePicture(style: DotStyle, color: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${SHAPES[style].replaceAll('{c}', color)}</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
