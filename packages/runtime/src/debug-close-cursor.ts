import type { EffectiveCursorStyle } from './cursor-style.ts';
import type { DisplayInfo } from './host.ts';
import { ARROW_TEXTURE_METRES, ARROW_TEXTURE_SIZE, ARROW_TIP, POINTER_TIP, RING_DRAW_RADIUS_RATIO, RING_HOVER_SCALE, RING_RADIUS_METRES, drawArrow, drawPointer, drawRing } from './interaction/core/cursor-drawing.ts';
import { markNativePointerTarget } from './pointer-provenance.ts';

export interface CloseCursorAppearance { style: EffectiveCursorStyle; scale: number }
type CursorPoint = { x: number; y: number };

// The close control is in the DOM above the WebGL canvas. Composite the same cursor artwork in front of it
// in screen space, where the native pointer position (not a projected Three.js ray) is the hotspot.
export function closeCursorOverlay(doc: Document, display: DisplayInfo) {
  const size = ARROW_TEXTURE_SIZE;
  let canvas: HTMLCanvasElement | null = null, context: CanvasRenderingContext2D | null = null;
  let painted: EffectiveCursorStyle | undefined;
  const hide = () => { if (canvas) canvas.style.display = 'none'; };
  return {
    hide,
    sync(point: CursorPoint, { style, scale }: CloseCursorAppearance) {
      if (style === 'system') { hide(); return; } // The app already uses a real system cursor, do not draw a second one.
      if (!canvas) {
        canvas = doc.createElement('canvas');
        canvas.width = canvas.height = size;
        canvas.setAttribute('aria-hidden', 'true');
        markNativePointerTarget(canvas);
        Object.assign(canvas.style, { all: 'initial', display: 'none', position: 'fixed', zIndex: '2147483647' });
        canvas.style.setProperty('pointer-events', 'none', 'important');
        context = canvas.getContext('2d');
        doc.body.append(canvas); // After the close button, so this paints above it at the same z-index.
      }
      if (!context) return;
      const ring = style === 'ring' || style === 'ring-dot';
      if (style !== painted) {
        if (style === 'arrow') drawArrow(context);
        else if (style === 'pointer') drawPointer(context);
        else drawRing(context, size, style === 'ring-dot');
        painted = style;
      }
      // Match the native scene artwork's physical size and use CSS coordinates for the current fullscreen view.
      const metres = ring ? RING_RADIUS_METRES * RING_HOVER_SCALE / RING_DRAW_RADIUS_RATIO : ARROW_TEXTURE_METRES;
      const width = metres * scale * (doc.defaultView?.innerWidth ?? display.pixelsW) / display.widthM;
      const height = metres * scale * (doc.defaultView?.innerHeight ?? display.pixelsH) / display.heightM;
      const tip = ring ? [size / 2, size / 2] : style === 'arrow' ? ARROW_TIP : POINTER_TIP;
      const place = { width: `${width}px`, height: `${height}px`,
        left: `${point.x - width * tip[0] / size}px`, top: `${point.y - height * tip[1] / size}px` };
      for (const key of ['width', 'height', 'left', 'top'] as const) {
        if (canvas.style[key] !== place[key]) canvas.style[key] = place[key];
      }
      if (canvas.style.display !== 'block') canvas.style.display = 'block';
    },
    dispose() { canvas?.remove(); canvas = context = null; },
  };
}
