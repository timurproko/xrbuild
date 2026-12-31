// A headset photo of both eyes. The panel asks the running page for one still (the page polls for the request id), the page
// draws the app's scene through the left and right view of one XR frame and posts a side-by-side PNG, and this holds the one
// request between the two. The page can also refuse, so the reason is known at once instead of after the timeout.
import { randomUUID } from 'node:crypto';
import { HttpError } from './http.ts';
import { imageSize } from './screenshots.ts';

/** Eyes nearer than this are one view drawn twice; the same bound the page applies before it sends. */
export const MIN_EYE_SEPARATION_MM = 20;
/** The largest capture taken: two eyes of a current headset's full view, with room to spare. */
export const MAX_EYE_PNG_BYTES = 48 << 20;

export interface HeadsetEyeShot { bytes: Buffer; mode: 'mr' | 'vr'; separationMm: number; width: number; height: number }

/**
 * Why a headset photo is not two eyes. The photo is then the headset's own single view, labelled mono with the case, so
 * a photo never fails where it worked before the two-eye route existed.
 */
export const EYE_FALLBACKS = {
  'old-app': 'The app on the headset is older than this panel and cannot give two eyes',
  'no-session': 'The app was not in a headset session',
  paused: 'The headset session was paused',
  'link-lost': 'The link to the headset was lost while waiting',
  'too-slow': 'The app did not answer in time',
  'no-views': 'The headset did not give two eye views',
  'same-view': 'The headset gave the same view for both eyes',
  failed: 'The app could not draw or send the two eyes',
} as const;
export type EyeFallback = keyof typeof EYE_FALLBACKS;

/** A photo of two eyes was not possible for `why`; the caller may take the single system photo instead. */
export class EyeFallbackError extends HttpError {
  readonly why: EyeFallback;
  constructor(why: EyeFallback) { super(409, `${EYE_FALLBACKS[why]}, so no stereo photo was taken`); this.why = why; }
}

/** A page that polled within this long is still on the link. */
const POLL_FRESH_MS = 5_000;

interface Pending { id: string; resolve(shot: HeadsetEyeShot): void; reject(error: Error): void; timer: ReturnType<typeof setTimeout> }

export class HeadsetEyeBroker {
  private pending: Pending | null = null;
  private lastPoll = 0;

  /** A page that can answer a still asked for the choices; an older page never does, so its photo is not waited for. */
  seen(now = Date.now()): void { this.lastPoll = now; }

  /** The request the page should answer now, if any. */
  get requestId(): string | null { return this.pending?.id ?? null; }

  /** Asks for one capture. A second request while one waits is refused: the service takes one photo at a time. */
  request(timeoutMs = 10_000, now: () => number = Date.now): Promise<HeadsetEyeShot> {
    if (this.pending) return Promise.reject(new HttpError(409, 'A headset photo is being taken'));
    if (now() - this.lastPoll > POLL_FRESH_MS) return Promise.reject(new EyeFallbackError(this.lastPoll === 0 ? 'old-app' : 'link-lost'));
    return new Promise((resolve, reject) => {
      const id = randomUUID();
      const timer = setTimeout(() => this.end(id, error => error(new EyeFallbackError(now() - this.lastPoll > POLL_FRESH_MS ? 'link-lost' : 'too-slow'))), timeoutMs);
      this.pending = { id, resolve, reject, timer };
    });
  }

  private end(id: string, settle: (reject: (error: Error) => void, resolve: (shot: HeadsetEyeShot) => void) => void): boolean {
    const pending = this.pending;
    if (!pending || pending.id !== id) return false;
    clearTimeout(pending.timer); this.pending = null;
    settle(pending.reject, pending.resolve);
    return true;
  }

  /** The page's capture for `requestId`, checked against what it says it is; false when no such request waits. */
  accept(requestId: string, bytes: Buffer, claim: { mode: string; separationMm: number; width: number; height: number }): boolean {
    if (this.pending?.id !== requestId) return false;
    const size = imageSize(bytes);
    const valid = (claim.mode === 'mr' || claim.mode === 'vr') && size?.type === 'png' && size.width === claim.width && size.height === claim.height
      && claim.width % 2 === 0 && claim.height > 0 && Number.isFinite(claim.separationMm) && claim.separationMm >= MIN_EYE_SEPARATION_MM;
    if (!valid) { this.end(requestId, reject => reject(new EyeFallbackError('failed'))); throw new HttpError(400, 'The headset capture is not a two-eye PNG'); }
    return this.end(requestId, (_reject, resolve) => resolve({ bytes, mode: claim.mode as 'mr' | 'vr', separationMm: claim.separationMm, width: claim.width, height: claim.height }));
  }

  refuse(requestId: string, reason: string): boolean {
    return this.end(requestId, reject => reject(new EyeFallbackError(reason in EYE_FALLBACKS ? reason as EyeFallback : 'failed')));
  }

  /** The run ended or the headset left: whoever waits is told. */
  cancel(message = 'The headset run ended before the photo was taken'): void {
    this.lastPoll = 0;
    if (this.pending) this.end(this.pending.id, reject => reject(new HttpError(409, message)));
  }
}
