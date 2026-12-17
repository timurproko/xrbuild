// The scene cursor's look, without three.js: the arrow's and the system pointer's procedural drawings and the ring's
// proportions. The runtime's MouseCursor builds its meshes from these, and the control panel draws its cursor preview
// with the same code.

/** Arrow texture: square canvas, tip and outline in its pixels (y down). */
export const ARROW_TEXTURE_SIZE = 256;
/**
 * The arrow: a notched arrowhead with no tail (tip, right corner, notch, bottom), its left edge nearly upright, its right
 * edge at about 45 degrees. The tip is the hotspot.
 */
export const ARROW_POINTS: ReadonlyArray<readonly [number, number]> = [
  [70.5, 43], [189, 163.5], [121.5, 162], [80.5, 212.5],
];
export const ARROW_TIP = ARROW_POINTS[0];
/** Tip to bottom, texture pixels. */
export const ARROW_PIXEL_HEIGHT = 212.5 - 43;
/** The whole texture square on the panel, metres: the arrow (tip to bottom) is about 7.7 mm tall. */
export const ARROW_TEXTURE_METRES = 0.0116;
/** Outline width (half of it outside the arrow) and the shadow's blur and opacity; the shadow lies evenly around it. */
const ARROW_OUTLINE = 23, ARROW_SHADOW_BLUR = 16, ARROW_SHADOW_OPACITY = 0.92;
/**
 * The system pointer, drawn in the scene where the operating system's pointer is not part of the 3D picture: the familiar
 * white arrow with a tail and a black edge. Its outline in units of the usual 32-pixel pointer (tip, down the left edge,
 * the notch, the tail's two ends, back to the notch, the right corner); the same texture, height and tip placement as the
 * arrow, so both are the same size on the panel. The tip is the hotspot.
 */
const POINTER_SHAPE: ReadonlyArray<readonly [number, number]> = [
  [0, 0], [0, 16.5], [4, 12.8], [6.8, 19], [9.2, 18], [6.6, 11.9], [11.6, 11.9],
];
const POINTER_UNIT = ARROW_PIXEL_HEIGHT / 19;
export const POINTER_POINTS: ReadonlyArray<readonly [number, number]> = POINTER_SHAPE.map(([x, y]) => [78 + x * POINTER_UNIT, 43 + y * POINTER_UNIT] as const);
export const POINTER_TIP = POINTER_POINTS[0];
/** Tip to the tail's end, texture pixels: the arrow's height. */
export const POINTER_PIXEL_HEIGHT = ARROW_PIXEL_HEIGHT;
/** The black edge (about one pointer pixel, half of it outside) and the pointer's usual soft drop shadow, down and right. */
const POINTER_EDGE = 16, POINTER_SHADOW_BLUR = 10, POINTER_SHADOW_OPACITY = 0.45, POINTER_SHADOW_OFFSET: readonly [number, number] = [4, 6];
/** Ring outer radius in panel metres, hover scale, and radius as a fraction of its drawing square. */
export const RING_RADIUS_METRES = 0.006;
export const RING_HOVER_SCALE = 0.75;
export const RING_DRAW_RADIUS_RATIO = 0.42;
/** The ring's inner radius and the hover dot's radius, as fractions of the ring's outer radius. */
export const RING_INNER_RATIO = 0.72;
export const RING_DOT_RATIO = 0.22;
/** The ring's and dot's opacity while nothing is under the pointer. */
export const RING_OPACITY = 0.9;

/**
 * Draws the arrow into a 2D context of ARROW_TEXTURE_SIZE square: a black body, a thick white outline with round corners
 * and a soft black shadow evenly around it. Procedural, so no image ships with the runtime.
 */
export function drawArrow(ctx: CanvasRenderingContext2D): void {
  // Plain context path calls (no Path2D): each pass traces the arrow again.
  const trace = () => {
    ctx.beginPath();
    ARROW_POINTS.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
  };
  ctx.clearRect(0, 0, ARROW_TEXTURE_SIZE, ARROW_TEXTURE_SIZE);
  ctx.lineJoin = 'round';
  // Only the outline casts the shadow: a canvas shadows every drawing call, and a second shadowed call would darken the
  // white already drawn.
  ctx.save();
  ctx.shadowColor = `rgba(0, 0, 0, ${ARROW_SHADOW_OPACITY})`;
  ctx.shadowBlur = ARROW_SHADOW_BLUR;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = ARROW_OUTLINE;
  trace();
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = '#ffffff';
  trace();
  ctx.fill();
  ctx.fillStyle = '#000000';
  trace();
  ctx.fill();
}

/** Draws the system pointer into a 2D context of ARROW_TEXTURE_SIZE square: white, a black edge, a soft drop shadow. */
export function drawPointer(ctx: CanvasRenderingContext2D): void {
  const trace = () => {
    ctx.beginPath();
    POINTER_POINTS.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
  };
  ctx.clearRect(0, 0, ARROW_TEXTURE_SIZE, ARROW_TEXTURE_SIZE);
  ctx.lineJoin = 'miter';
  ctx.miterLimit = 4;
  // As for the arrow, only the edge casts the shadow; the white body then covers the edge's inner half.
  ctx.save();
  ctx.shadowColor = `rgba(0, 0, 0, ${POINTER_SHADOW_OPACITY})`;
  ctx.shadowBlur = POINTER_SHADOW_BLUR;
  ctx.shadowOffsetX = POINTER_SHADOW_OFFSET[0];
  ctx.shadowOffsetY = POINTER_SHADOW_OFFSET[1];
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = POINTER_EDGE;
  trace();
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = '#ffffff';
  trace();
  ctx.fill();
}

/**
 * Draws the ring (and its hover dot) as the scene cursor shows it, centred in a `size` square 2D context: an annulus
 * of RING_INNER_RATIO and a dot of RING_DOT_RATIO of the outer radius, white at RING_OPACITY.
 */
export function drawRing(ctx: CanvasRenderingContext2D, size: number, dot: boolean, color = '#ffffff'): void {
  const c = size / 2, outer = size * RING_DRAW_RADIUS_RATIO;
  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.globalAlpha = RING_OPACITY;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(c, c, outer, 0, Math.PI * 2);
  ctx.arc(c, c, outer * RING_INNER_RATIO, 0, Math.PI * 2, true);
  ctx.fill();
  if (dot) { ctx.beginPath(); ctx.arc(c, c, outer * RING_DOT_RATIO, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
}
