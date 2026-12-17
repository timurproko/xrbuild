import { closeButtonAvailable, closeButtonWanted } from './close-button.ts';
import { closeCursorOverlay, type CloseCursorAppearance } from './debug-close-cursor.ts';
import type { HostInfo } from './host.ts';
import { markNativePointerTarget, pointerProvenance } from './pointer-provenance.ts';
import { returnTargetFromLaunch } from './return-overlay.ts';
import { pointerEyePosition, type PanelFrame } from './stereo.ts';
import { CLOSE_BASE_OUTPUT_HEIGHT, CLOSE_GLYPH_SIZE, CLOSE_HIT_SIZE, CLOSE_INSET, closeOutputScale, hitsCloseGlyph, stereoCloseGlyph, type EyeSize } from './stereo-debug-close.ts';
import type { Scene } from 'three';

const IDLE_MS = 2000;
const IDLE_COLOR = 'rgba(255,255,255,0.55)';
const positive = (value: number | undefined) => value && value > 0 && Number.isFinite(value) ? value : undefined;

interface DebugCloseButtonOptions {
  option?: boolean;
  icon?: boolean;
  href?: string;
  cursor?(): CloseCursorAppearance;
  stereo?: { canvas: HTMLCanvasElement; eyeSize(): EyeSize | null; spansPanel: boolean };
}

function nativeMouse(event: PointerEvent): boolean {
  return event.isTrusted && event.pointerType === 'mouse' && !pointerProvenance(event);
}

/** A viewport close button for fullscreen host apps, separate from the launcher's scene control. */
export function mountDebugCloseButton(host: HostInfo | null, { option, icon, href, cursor, stereo }: DebugCloseButtonOptions = {}, doc = globalThis.document) {
  if (icon || !doc?.body || returnTargetFromLaunch(href) || !closeButtonWanted(option, href) || !closeButtonAvailable(host)) return null;

  const button = doc.createElement('button');
  const svg = 'http://www.w3.org/2000/svg';
  const glyph = doc.createElementNS(svg, 'svg');
  const strokes = doc.createElementNS(svg, 'path');
  button.type = 'button';
  button.setAttribute('aria-label', 'Close app');
  markNativePointerTarget(button);
  markNativePointerTarget(glyph);
  // A square vector glyph has equal painted insets, independent of the font's side bearings or baseline.
  glyph.setAttribute('viewBox', '0 0 24 24');
  glyph.setAttribute('aria-hidden', 'true');
  strokes.setAttribute('d', 'M3 3L21 21M21 3L3 21');
  strokes.setAttribute('stroke', 'currentColor');
  strokes.setAttribute('stroke-width', '2');
  strokes.setAttribute('stroke-linecap', 'round');
  glyph.append(strokes);
  button.append(glyph);
  Object.assign(button.style, {
    all: 'initial', position: 'fixed', zIndex: '2147483647', display: 'grid', placeItems: 'center',
    color: IDLE_COLOR,
    outline: 'revert', transition: 'opacity 160ms ease-out, color 120ms ease-out',
  });
  // Transform the glyph, not the DOM hit area: the hover boundary stays fixed under the arrow tip.
  Object.assign(glyph.style, { pointerEvents: 'none', transform: 'scale(1)', transition: 'transform 120ms ease-out' });
  const view = doc.defaultView;
  let outputHeight = CLOSE_BASE_OUTPUT_HEIGHT, outputScale = 1, appliedCssScale = 0;
  const syncSize = () => {
    // In the fullscreen host the viewport is the native paint surface. Use its device pixels, not the WebGL
    // drawing buffer: app render scale can change it without changing the displayed output. SBS only splits width.
    const dpr = positive(view?.devicePixelRatio) ?? 1;
    const cssHeight = positive(view?.innerHeight) ?? positive(view?.screen?.height);
    outputHeight = cssHeight ? cssHeight * dpr : positive(host?.display?.pixelsH) ?? CLOSE_BASE_OUTPUT_HEIGHT;
    outputScale = closeOutputScale(outputHeight);
    const cssScale = outputScale / dpr;
    if (cssScale === appliedCssScale) return;
    appliedCssScale = cssScale;
    button.style.top = button.style.right = `${CLOSE_INSET * cssScale}px`;
    button.style.width = button.style.height = `${CLOSE_HIT_SIZE * cssScale}px`;
    glyph.style.width = glyph.style.height = `${CLOSE_GLYPH_SIZE * cssScale}px`;
    glyph.style.filter = `drop-shadow(0 0 ${2 * cssScale}px #000)`;
  };
  // Convert the shared physical size to eye-view units; the provider's eye dimensions need not match CSS pixels.
  const eyeScale = (eye: EyeSize) => (eye.height / outputHeight) * outputScale;
  const overlay = cursor && host?.display ? closeCursorOverlay(doc, host.display) : null;
  let idle: ReturnType<typeof setTimeout> | undefined;
  let closing = false, hovered = false, visible = false, inStereo = false, cssCursor: string | undefined;
  let point: { x: number; y: number } | null = null, pressed: number | null = null;
  let stereoGlyph: ReturnType<typeof stereoCloseGlyph> | undefined;
  const setHovered = (next: boolean) => {
    if (hovered === next) return;
    hovered = next;
    button.style.color = hovered ? '#fff' : IDLE_COLOR;
    glyph.style.transform = hovered ? 'scale(1.15)' : 'scale(1)';
    if (!hovered) { point = null; overlay?.hide(); }
  };
  const setVisible = (next: boolean) => {
    visible = next;
    const monoVisible = visible && !inStereo;
    button.disabled = !monoVisible;
    button.setAttribute('aria-hidden', String(button.disabled));
    button.style.opacity = monoVisible ? '1' : '0';
    button.style.pointerEvents = button.disabled ? 'none' : 'auto';
    if (!visible) setHovered(false);
  };
  const eyeSize = () => {
    syncSize();
    const eye = stereo?.eyeSize() ?? null;
    if (!!eye !== inStereo) {
      inStereo = !!eye;
      setHovered(false); pressed = null;
      if (inStereo && stereoGlyph === undefined) stereoGlyph = host?.display ? stereoCloseGlyph(doc, host.display) : null;
      if (!inStereo) stereoGlyph?.detach();
      else overlay?.hide();
      button.style.display = inStereo ? 'none' : 'grid';
      setVisible(visible);
    }
    return eye;
  };
  const hit = (event: PointerEvent, eye: EyeSize) => {
    if (!stereoGlyph || !stereo || event.target !== stereo.canvas) return false;
    const rect = stereo.canvas.getBoundingClientRect();
    const u = (event.clientX - rect.left) / rect.width, v = (event.clientY - rect.top) / rect.height;
    return u >= 0 && u <= 1 && v >= 0 && v <= 1 && hitsCloseGlyph(pointerEyePosition(u, true, stereo.spansPanel).u, v, eye, eyeScale(eye));
  };
  const updateCursor = () => {
    if (!visible || inStereo) return;
    const appearance = cursor?.(), next = appearance && appearance.style !== 'system' ? 'none' : 'default';
    if (next !== cssCursor) { button.style.setProperty('cursor', next, 'important'); cssCursor = next; }
    if (hovered && point && appearance) overlay?.sync(point, appearance);
  };
  const close = () => {
    if (closing) return;
    closing = true; clearTimeout(idle); setVisible(false); host?.requestClose?.();
  };
  const absorb = (event: Event) => { event.preventDefault(); event.stopImmediatePropagation(); };
  const onMove = (event: PointerEvent) => {
    if (closing || !nativeMouse(event)) return;
    const eye = eyeSize();
    if (!visible) setVisible(true);
    if (eye) setHovered(hit(event, eye));
    else { if (hovered) point = { x: event.clientX, y: event.clientY }; updateCursor(); }
    clearTimeout(idle); idle = setTimeout(() => setVisible(false), IDLE_MS);
  };
  const onEnter = (event: PointerEvent) => {
    if (button.disabled || !nativeMouse(event)) return;
    point = { x: event.clientX, y: event.clientY }; setHovered(true); updateCursor();
  };
  const onLeave = (event: PointerEvent) => { if (nativeMouse(event)) setHovered(false); };
  const onClick = (event: PointerEvent) => {
    if (button.disabled || !nativeMouse(event) || event.button !== 0) return;
    absorb(event); close();
  };
  const down = (event: PointerEvent) => {
    if (!nativeMouse(event) || event.button !== 0) return;
    const eye = eyeSize();
    if (visible && (eye ? hit(event, eye) : event.target === button || event.target === glyph)) {
      pressed = event.pointerId; absorb(event);
    }
  };
  const up = (event: PointerEvent) => { if (event.isTrusted && event.pointerId === pressed) absorb(event); };
  const cancel = (event: PointerEvent) => { if (event.isTrusted && event.pointerId === pressed) { pressed = null; absorb(event); } };
  const click = (event: PointerEvent) => {
    if (!nativeMouse(event) || pressed === null || event.pointerId !== pressed) return;
    pressed = null; absorb(event);
    const eye = eyeSize();
    if (visible && (eye ? hit(event, eye) : event.target === button || event.target === glyph)) close();
  };
  const out = (event: PointerEvent) => { if (inStereo && event.target === stereo?.canvas) onLeave(event); };
  const blur = (event: Event) => { if (event.target === view) pressed = null; };
  const events = { pointermove: onMove, pointerdown: down, pointerup: up, pointercancel: cancel, click, pointerout: out, blur, resize: syncSize };
  const receiver = view ?? doc;
  setVisible(false); eyeSize(); doc.body.append(button);
  for (const [type, listener] of Object.entries(events)) receiver.addEventListener(type, listener as EventListener, true);
  button.addEventListener('pointerenter', onEnter);
  button.addEventListener('pointerleave', onLeave);
  button.addEventListener('click', onClick);
  return {
    updateCursor,
    update(scene: Scene, panel: PanelFrame, now: number) {
      const eye = eyeSize();
      if (eye) stereoGlyph?.update(scene, panel, eye, eyeScale(eye), visible, hovered, now);
      else updateCursor();
    },
    dispose() {
      clearTimeout(idle); overlay?.dispose(); stereoGlyph?.dispose();
      for (const [type, listener] of Object.entries(events)) receiver.removeEventListener(type, listener as EventListener, true);
      button.removeEventListener('pointerenter', onEnter);
      button.removeEventListener('pointerleave', onLeave);
      button.removeEventListener('click', onClick);
      button.remove();
    },
  };
}
