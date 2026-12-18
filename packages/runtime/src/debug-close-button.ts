import { closeButtonAvailable, closeButtonWanted } from './close-button.ts';
import { closeConfirmationDom, SceneCloseConfirmation, type CloseAction, type CloseChoice } from './debug-close-confirmation.ts';
import { closeCursorOverlay, type CloseCursorAppearance } from './debug-close-cursor.ts';
import type { HostInfo } from './host.ts';
import { markNativePointerTarget, pointerProvenance } from './pointer-provenance.ts';
import { returnTargetFromLaunch } from './return-overlay.ts';
import type { SceneHand } from './scene-hands.ts';
import { pointerEyePosition, type AppCamera, type EyePair, type PanelFrame } from './stereo.ts';
import type { HandRayInput } from './xr-hand-rays.ts';
import { CLOSE_BASE_OUTPUT_HEIGHT, CLOSE_GLYPH_SIZE, CLOSE_HIT_SIZE, CLOSE_INSET, closeOutputScale, hitsCloseGlyph, stereoCloseGlyph, type EyeSize } from './stereo-debug-close.ts';
import type { Object3D, Ray, Scene } from 'three';

const IDLE_MS = 2000;
const IDLE_COLOR = 'rgba(255,255,255,0.55)';
const positive = (value: number | undefined) => value && value > 0 && Number.isFinite(value) ? value : undefined;
const inputCancellations = new WeakMap<Document, Set<() => void>>();

/** Clear app-owned transient input when fullscreen close takes over. Returns an unregister function. */
export function registerInputCancellation(cancel: () => void, doc = globalThis.document): () => void {
  if (!doc) return () => {};
  let callbacks = inputCancellations.get(doc);
  if (!callbacks) inputCancellations.set(doc, callbacks = new Set());
  const entry = () => cancel();
  callbacks.add(entry);
  return () => { callbacks.delete(entry); };
}

function cancelAppInput(doc: Document): void {
  const callbacks = inputCancellations.get(doc);
  if (!callbacks) return;
  for (const cancel of [...callbacks]) {
    if (!callbacks.has(cancel)) continue;
    try { cancel(); } catch (error) { console.warn('[runtime] input cancellation callback failed:', error); }
  }
}

interface DebugCloseButtonOptions {
  option?: boolean;
  icon?: boolean;
  href?: string;
  appName?: string;
  cursor?(): CloseCursorAppearance;
  onModalChange?(open: boolean): void;
  onInputLock?(locked: boolean, event?: PointerEvent): void;
  stereo?: { canvas: HTMLCanvasElement; eyeSize(): EyeSize | null; spansPanel: boolean; ray?(event: PointerEvent): Ray | null };
}

function nativeMouse(event: PointerEvent): boolean {
  return event.isTrusted && event.pointerType === 'mouse' && !pointerProvenance(event);
}

/** A viewport close button for fullscreen host apps, separate from the launcher's scene control. */
export function mountDebugCloseButton(host: HostInfo | null, { option, icon, href, appName, cursor, onModalChange, onInputLock, stereo }: DebugCloseButtonOptions = {}, doc = globalThis.document) {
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
  let modal: ReturnType<typeof closeConfirmationDom> | null = null;
  let sceneModal: SceneCloseConfirmation | null = null;
  let lastModalMouse: PointerEvent | null = null, pendingHandAction = false;
  let leaving: ((hands: SceneHand[]) => boolean) | null = null;
  let focus: CloseAction = 'cancel';
  let modalPress: { id: number; choice: CloseChoice | null; released: boolean } | null = null;
  let restoreFocus: HTMLElement | null = null;
  let guard: { until: number; handHeld(hands: SceneHand[]): boolean; neutralFrame: boolean } | null = null;
  const downPointers = new Set<number>(), clickDebt = new Set<number>(), claimedKeys = new Set<string>();
  const appKeys = new Map<string, { target: EventTarget; init: KeyboardEventInit; keyCode: number; which: number }>();
  const releasedAtTakeover = new WeakSet<Event>();
  const releaseAppKeys = () => {
    const held = [...appKeys];
    appKeys.clear();
    for (const [id] of held) claimedKeys.add(id);
    for (const [, { target, init, keyCode, which }] of held) {
      const dispatch = (destination: EventTarget) => {
        const release = new KeyboardEvent('keyup', { ...init, bubbles: true, composed: true, cancelable: true });
        // The constructor does not initialize the legacy numeric identity used by some app key maps.
        Object.defineProperty(release, 'keyCode', { value: keyCode });
        Object.defineProperty(release, 'which', { value: which });
        releasedAtTakeover.add(release);
        destination.dispatchEvent(release);
      };
      const detached = (target as Node).isConnected === false;
      dispatch(target); // Also bubbles to document/window, unlike a physical release directed at Cancel.
      if (detached) dispatch(doc);
    }
  };
  const blocking = () => !!(modal || guard || closing);
  const ownPress = (event: PointerEvent) => {
    if (!event.isTrusted) return;
    downPointers.add(event.pointerId); clickDebt.add(event.pointerId);
  };
  const ownRelease = (event: PointerEvent) => {
    if (!event.isTrusted || !downPointers.delete(event.pointerId)) return;
    if (guard) { guard.until = performance.now() + 100; guard.neutralFrame = false; }
  };
  const updateCursor = () => {
    if (!visible || inStereo) return;
    const appearance = cursor?.();
    const next = appearance && appearance.style !== 'system' ? 'none' : 'default';
    if (next !== cssCursor) { button.style.setProperty('cursor', next, 'important'); cssCursor = next; }
    modal?.sync(next, focus);
    if (!sceneModal && (modal || hovered) && point && appearance) overlay?.sync(point, appearance);
  };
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
    button.disabled = !monoVisible || !!modal;
    button.setAttribute('aria-hidden', String(button.disabled));
    button.style.opacity = monoVisible ? '1' : '0';
    button.style.pointerEvents = button.disabled ? 'none' : 'auto';
    if (!visible) setHovered(false);
  };
  const eyeSize = () => {
    syncSize(); // A monitor/DPR change can precede (or arrive without) a resize event.
    const eye = stereo?.eyeSize() ?? null;
    if (!!eye !== inStereo) {
      inStereo = !!eye;
      setHovered(false);
      pressed = null; modalPress = null; sceneModal?.interaction.pointerCancel();
      if (inStereo && stereoGlyph === undefined) stereoGlyph = host?.display ? stereoCloseGlyph(doc, host.display) : null;
      if (!inStereo) stereoGlyph?.detach();
      else overlay?.hide();
      button.style.display = inStereo ? 'none' : 'grid';
      setVisible(visible);
    }
    return eye;
  };
  const eyePoint = (event: PointerEvent) => {
    if (!stereo) return null;
    const rect = stereo.canvas.getBoundingClientRect();
    const u = (event.clientX - rect.left) / rect.width, v = (event.clientY - rect.top) / rect.height;
    if (!(u >= 0 && u <= 1 && v >= 0 && v <= 1)) return null;
    return { u: pointerEyePosition(u, true, stereo.spansPanel).u, v };
  };
  const stereoHit = (event: PointerEvent, eye: EyeSize) => {
    const position = eyePoint(event);
    return !!(stereoGlyph && event.target === stereo?.canvas && position && hitsCloseGlyph(position.u, position.v, eye, eyeScale(eye)));
  };
  const hitModal = (event: PointerEvent, phase: 'move' | 'down' | 'up' | 'hit') => {
    if (!sceneModal) return modal?.hit(event.target) ?? null;
    const ray = stereo?.ray?.(event);
    return ray ? sceneModal.mouse(ray, phase) : 'backdrop';
  };
  const hide = () => {
    clearTimeout(idle);
    idle = undefined;
    setVisible(false);
  };
  const restartIdle = () => { clearTimeout(idle); idle = setTimeout(hide, IDLE_MS); };
  const absorb = (event: Event) => { event.preventDefault(); event.stopImmediatePropagation(); };
  const onMove = (event: PointerEvent) => {
    if (blocking()) absorb(event);
    if (closing || guard || !nativeMouse(event)) return;
    const eye = eyeSize();
    if (modal) {
      lastModalMouse = event;
      if (sceneModal) hitModal(event, 'move');
      else { point = { x: event.clientX, y: event.clientY }; updateCursor(); }
      return;
    }
    if (!visible) setVisible(true);
    if (eye) setHovered(stereoHit(event, eye));
    else {
      if (hovered) point = { x: event.clientX, y: event.clientY };
      updateCursor();
    }
    restartIdle();
  };
  const onEnter = (event: PointerEvent) => {
    if (button.disabled || !nativeMouse(event)) return;
    point = { x: event.clientX, y: event.clientY };
    setHovered(true);
    updateCursor();
  };
  const onLeave = (event: PointerEvent) => { if (nativeMouse(event)) setHovered(false); };
  const open = (event: PointerEvent) => {
    if (modal || closing) return;
    clearTimeout(idle); idle = undefined;
    setHovered(false);
    const name = appName?.trim() || doc.title?.trim() || 'this app';
    const title = `Do you really want to close ${name}?`;
    if (host?.display && stereo?.ray) sceneModal = new SceneCloseConfirmation(title, host.display, handAction);
    modal = closeConfirmationDom(doc, title, !!sceneModal);
    focus = 'cancel'; lastModalMouse = event;
    restoreFocus = doc.activeElement as HTMLElement | null;
    setVisible(true);
    doc.body.append(modal.root);
    modal.sync('default', focus);
    const opened = modal;
    releaseAppKeys();
    cancelAppInput(doc);
    if (modal !== opened) return; // App-owned release or cancellation may synchronously dispose the runtime.
    opened.buttons.cancel.focus({ preventScroll: true });
    onModalChange?.(true);
    onInputLock?.(true, event);
    if (!sceneModal) { point = { x: event.clientX, y: event.clientY }; updateCursor(); }
  };
  const finishDismiss = (keepButton: boolean) => {
    if (!modal) return;
    if (!closing) {
      const handHeld = leaving ?? sceneModal?.releaseBarrier() ?? (hands => hands.some(h => h.hand.pinching || h.hand.grabbing));
      guard = { until: performance.now() + 100, handHeld, neutralFrame: false };
      onModalChange?.(false);
    }
    modal.root.remove(); modal = null; modalPress = null;
    sceneModal?.dispose(); sceneModal = null; lastModalMouse = null; pendingHandAction = false; leaving = null;
    overlay?.hide(); point = null;
    setVisible(keepButton);
    if (keepButton) { restoreFocus?.focus?.({ preventScroll: true }); restartIdle(); }
    restoreFocus = null;
  };
  const dismiss = () => {
    if (!modal || leaving) return;
    if (!sceneModal) { finishDismiss(true); return; }
    leaving = sceneModal.releaseBarrier();
    sceneModal.dismiss();
  };
  const activate = (choice: CloseChoice) => {
    if (!modal || leaving || closing) return;
    if (choice === 'confirm') { closing = true; finishDismiss(false); host?.requestClose?.(); }
    else dismiss();
  };
  function handAction(choice: CloseAction) {
    if (pendingHandAction) return;
    pendingHandAction = true;
    const source = sceneModal;
    // Leave the Interactor's target-iteration stack before tearing the controls down.
    queueMicrotask(() => { if (sceneModal === source) activate(choice); });
  }
  const onClick = (event: PointerEvent) => {
    if (button.disabled || blocking() || !nativeMouse(event) || event.button !== 0) return;
    absorb(event);
    open(event);
  };
  const hitsX = (event: PointerEvent) => {
    const eye = eyeSize();
    return visible && (eye ? stereoHit(event, eye) : event.target === button || event.target === glyph);
  };
  const down = (event: PointerEvent) => {
    if (blocking()) {
      ownPress(event); absorb(event);
      if (modal && nativeMouse(event) && event.button === 0) modalPress = { id: event.pointerId, choice: hitModal(event, 'down'), released: false };
      return;
    }
    if (event.isTrusted) clickDebt.delete(event.pointerId); // A new, non-modal gesture owns its own click.
    if (!nativeMouse(event) || event.button !== 0) return;
    pressed = hitsX(event) ? event.pointerId : null;
    if (pressed !== null) { ownPress(event); absorb(event); }
  };
  const up = (event: PointerEvent) => {
    const owned = downPointers.has(event.pointerId);
    ownRelease(event);
    if (blocking()) {
      absorb(event);
      if (modal && nativeMouse(event) && event.button === 0 && modalPress?.id === event.pointerId) {
        if (modalPress.choice === hitModal(event, 'up')) modalPress.released = true;
        else modalPress = null;
      }
      return;
    }
    if (owned || event.pointerId === pressed) absorb(event);
  };
  const cancel = (event: PointerEvent) => {
    if (blocking() || downPointers.has(event.pointerId) || event.pointerId === pressed) absorb(event);
    ownRelease(event);
    if (!nativeMouse(event)) return;
    if (event.pointerId === pressed) pressed = null;
    if (modalPress?.id === event.pointerId) { modalPress = null; sceneModal?.interaction.pointerCancel(); }
  };
  const click = (event: PointerEvent) => {
    const owned = event.isTrusted && clickDebt.delete(event.pointerId);
    if (blocking()) {
      absorb(event);
      if (!modal || !nativeMouse(event) || event.button !== 0) return;
      const choice = hitModal(event, 'hit'), gesture = modalPress;
      modalPress = null;
      if (!gesture?.released || gesture.id !== event.pointerId || gesture.choice !== choice) return;
      if (choice) activate(choice);
      return;
    }
    if (nativeMouse(event) && pressed !== null && event.pointerId === pressed) {
      pressed = null;
      absorb(event);
      if (hitsX(event)) open(event);
    } else if (owned) absorb(event);
  };
  const out = (event: PointerEvent) => {
    if (blocking()) { absorb(event); return; }
    if (inStereo && nativeMouse(event) && event.target === stereo?.canvas) setHovered(false);
  };
  const block = (event: Event) => {
    if (blocking() || (pressed !== null && (event.type === 'mousedown' || event.type === 'mouseup'))) absorb(event);
  };
  const blur = (event: Event) => {
    if (event.target !== doc.defaultView) return; // Moving focus between controls isn't a window input loss.
    downPointers.clear(); claimedKeys.clear(); appKeys.clear(); pressed = null; modalPress = null; sceneModal?.interaction.pointerCancel();
  };
  const key = (event: KeyboardEvent) => {
    if (releasedAtTakeover.has(event)) return;
    // Takeover releases app-held keys at their old targets and owns their repeats and physical release.
    const id = event.code || event.key;
    if (event.type === 'keyup') {
      if (claimedKeys.has(id)) { if (event.isTrusted) claimedKeys.delete(id); absorb(event); return; }
      if (event.isTrusted) appKeys.delete(id);
      if (blocking()) absorb(event);
      return;
    }
    if (claimedKeys.has(id)) { absorb(event); return; }
    if (!blocking()) {
      if (event.isTrusted && event.type === 'keydown' && !appKeys.has(id)) {
        // From outside a closed shadow root, the original target visible in the path is its host.
        const target = event.composedPath()[0] ?? event.target;
        const { key, code, location, ctrlKey, shiftKey, altKey, metaKey, keyCode, which } = event;
        if (target) appKeys.set(id, { target, init: { key, code, location, ctrlKey, shiftKey, altKey, metaKey }, keyCode, which });
      }
      return;
    }
    absorb(event);
    if (!event.isTrusted || event.type !== 'keydown') return;
    claimedKeys.add(id);
    if (!modal || leaving || event.repeat) return;
    if (event.key === 'Escape' || (focus === 'cancel' && (event.key === 'Enter' || event.key === ' '))) dismiss();
    else if (event.key === 'Tab') {
      focus = focus === 'cancel' ? 'confirm' : 'cancel';
      modal.buttons[focus].focus({ preventScroll: true });
      sceneModal?.focus(focus);
      if (!inStereo) updateCursor();
    }
  };
  const events = { pointermove: onMove, pointerdown: down, pointerup: up, pointercancel: cancel, click, blur, resize: syncSize,
    pointerout: out, pointerover: block, pointerenter: block, pointerleave: block, auxclick: block, dblclick: block,
    mousedown: block, mouseup: block, mousemove: block, contextmenu: block, wheel: block,
    touchstart: block, touchmove: block, touchend: block, touchcancel: block, keydown: key, keyup: key, keypress: key } as const;
  const receiver = doc.defaultView ?? doc;
  const capture = { capture: true, passive: false };
  setVisible(false);
  eyeSize();
  doc.body.append(button);
  // Capture before the app's document/canvas listeners; while open, pointer motion only updates the cursor.
  for (const [type, listener] of Object.entries(events)) receiver.addEventListener(type, listener as EventListener, capture);
  button.addEventListener('pointerenter', onEnter);
  button.addEventListener('pointerleave', onLeave);
  button.addEventListener('click', onClick);
  return {
    updateCursor,
    get foreground() { return sceneModal; },
    update(scene: Scene, panel: PanelFrame, now: number, camera: AppCamera, eyes: EyePair,
      hands: SceneHand[], visiblePanel: { x: number; y: number }, handRays?: readonly HandRayInput[]) {
      if (guard) {
        if (downPointers.size || guard.handHeld(hands) || now < guard.until) guard.neutralFrame = false;
        else if (guard.neutralFrame) { guard = null; onInputLock?.(false); }
        else guard.neutralFrame = true;
      }
      const eye = eyeSize();
      if (eye) stereoGlyph?.update(sceneModal?.scene ?? scene, panel, eye, eyeScale(eye), visible, hovered, now);
      else updateCursor();
      if (sceneModal) {
        sceneModal.update(panel, camera, !!eye, eyes, hands, now,
          doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false, visiblePanel, handRays);
        if (leaving && !sceneModal.dialog.visible) finishDismiss(true);
        else if (lastModalMouse) hitModal(lastModalMouse, 'move');
      }
    },
    dispose() {
      finishDismiss(false);
      guard = null; downPointers.clear(); clickDebt.clear();
      hide();
      overlay?.dispose();
      stereoGlyph?.dispose();
      for (const [type, listener] of Object.entries(events)) receiver.removeEventListener(type, listener as EventListener, capture);
      button.removeEventListener('pointerenter', onEnter);
      button.removeEventListener('pointerleave', onLeave);
      button.removeEventListener('click', onClick);
      button.remove();
    },
  };
}
