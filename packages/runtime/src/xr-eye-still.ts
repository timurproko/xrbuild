import type * as THREE from 'three';
import { answerEyeRequest, refuseEyeCapture, sayRoomShows, type EyeBackdrop } from './xr-eye-capture.ts';

const href = () => typeof location === 'undefined' ? '' : location.href;

/** What the runtime knows about the running session at the moment the still is drawn. */
export interface EyeStillContext {
  renderer: THREE.WebGLRenderer;
  /** an immersive-ar session */
  mixed: boolean;
  /** the output switch shows the app as VR inside an immersive-ar session: nothing of the room is behind the app */
  opaque: boolean;
  /** the page's background lets the room show through */
  passthroughBackground: boolean;
  clipping: THREE.Plane[];
  renderScale: number;
  /** the Environment the frame just drew behind the app, for each eye */
  backdrop?: EyeBackdrop;
}

/**
 * The panel's headset still request, held between the poll that carries it and the XR frame that can answer it.
 * An id already answered is never taken twice, because the panel keeps offering it until its own request ends.
 */
export class EyeStill {
  private pending: string | null = null;
  private answered = '';

  private readonly context: () => EyeStillContext;

  constructor(context: () => EyeStillContext) { this.context = context; }

  /** A request made while no session draws, or while the headset has hidden the session, is refused now: no frame will answer it. */
  ask(capture: { requestId: string } | undefined): void {
    if (!capture || capture.requestId === this.answered) return;
    const xr = this.context().renderer.xr, hidden = (xr.getSession() as { visibilityState?: string } | null)?.visibilityState === 'hidden';
    if (xr.isPresenting && !hidden) { this.pending = capture.requestId; return; }
    this.answered = capture.requestId;
    void refuseEyeCapture(href(), capture.requestId, xr.isPresenting ? 'paused' : 'no-session');
  }

  /**
   * Call right after an XR frame was drawn: the request, if any, is answered from that frame by what the wearer sees in it.
   * With the room behind the app the panel takes the headset's own photo; with the app alone, the page draws both eyes.
   */
  answer(scene: THREE.Scene): void {
    const requestId = this.pending;
    if (!requestId) return;
    this.pending = null; this.answered = requestId;
    const c = this.context();
    if (c.mixed && c.passthroughBackground && !c.opaque) { void sayRoomShows(href(), requestId); return; }
    answerEyeRequest({ renderer: c.renderer, scene, href: href(), requestId, clipping: c.clipping, renderScale: c.renderScale, backdrop: c.backdrop,
      markers: typeof document !== 'undefined' && !!document.querySelector('meta[name="app-xr-eye-markers"]') });
  }
}
