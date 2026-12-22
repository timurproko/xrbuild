import type { EffectiveCursorStyle } from './cursor-style.ts';
import type { DisplayInfo } from './host.ts';
import { ARROW_TEXTURE_METRES, ARROW_TEXTURE_SIZE, ARROW_TIP, POINTER_TIP, RING_DRAW_RADIUS_RATIO, RING_HOVER_SCALE, RING_RADIUS_METRES, drawArrow, drawPointer, drawRing } from './interaction/core/cursor-drawing.ts';
import { markNativePointerTarget } from './pointer-provenance.ts';

export interface CloseCursorAppearance { style: EffectiveCursorStyle; scale: number }
type CursorPoint = { x: number; y: number };
type CursorCanvas = { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D | null; painted?: EffectiveCursorStyle };

// The close control and the debug overlay's toolbar are in the DOM above the WebGL canvas. Composite the same cursor
// artwork in front of them in screen space, where the native pointer position (not a projected Three.js ray) is the
// hotspot. With `eyes` 2 the view is side-by-side stereo on a display whose mouse spans the panel: each eye half shows
// the whole panel, so the cursor is drawn in both halves at the mouse's panel position, at screen depth.
export function closeCursorOverlay(doc: Document, display: DisplayInfo) {
  const size = ARROW_TEXTURE_SIZE;
  const canvases: CursorCanvas[] = [];
  const hide = () => { for (const { canvas } of canvases) canvas.style.display = 'none'; };
  const create = (): CursorCanvas => {
    const canvas = doc.createElement('canvas');
    canvas.width = canvas.height = size;
    canvas.setAttribute('aria-hidden', 'true');
    markNativePointerTarget(canvas);
    Object.assign(canvas.style, { all: 'initial', display: 'none', position: 'fixed', zIndex: '2147483647' });
    canvas.style.setProperty('pointer-events', 'none', 'important');
    doc.body.append(canvas); // After the close button and the overlay, so this paints above them at the same z-index.
    return { canvas, context: canvas.getContext('2d') };
  };
  return {
    hide,
    sync(point: CursorPoint, { style, scale }: CloseCursorAppearance, eyes: 1 | 2 = 1) {
      if (style === 'system') { hide(); return; } // The app already uses a real system cursor, do not draw a second one.
      const ring = style === 'ring' || style === 'ring-dot';
      // Match the native scene artwork's physical size and use CSS coordinates for the current fullscreen view.
      const viewWidth = doc.defaultView?.innerWidth ?? display.pixelsW;
      const metres = ring ? RING_RADIUS_METRES * RING_HOVER_SCALE / RING_DRAW_RADIUS_RATIO : ARROW_TEXTURE_METRES;
      const width = metres * scale * viewWidth / eyes / display.widthM;
      const height = metres * scale * (doc.defaultView?.innerHeight ?? display.pixelsH) / display.heightM;
      const tip = ring ? [size / 2, size / 2] : style === 'arrow' ? ARROW_TIP : POINTER_TIP;
      for (let eye = 0; eye < Math.max(eyes, canvases.length); eye++) {
        if (eye >= eyes) { canvases[eye].canvas.style.display = 'none'; continue; }
        const target = canvases[eye] ??= create();
        const { canvas, context } = target;
        if (!context) continue;
        if (style !== target.painted) {
          if (style === 'arrow') drawArrow(context);
          else if (style === 'pointer') drawPointer(context);
          else drawRing(context, size, style === 'ring-dot');
          target.painted = style;
        }
        const x = eye * viewWidth / eyes + point.x / eyes;
        const place = { width: `${width}px`, height: `${height}px`,
          left: `${x - width * tip[0] / size}px`, top: `${point.y - height * tip[1] / size}px` };
        for (const key of ['width', 'height', 'left', 'top'] as const) {
          if (canvas.style[key] !== place[key]) canvas.style[key] = place[key];
        }
        if (canvas.style.display !== 'block') canvas.style.display = 'block';
      }
    },
    dispose() { for (const { canvas } of canvases.splice(0)) canvas.remove(); },
  };
}
