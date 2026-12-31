// A headset photo of both eyes. The panel asks the running page for one still (the page polls for the request id), the page
// draws the app's scene through the left and right view of one XR frame and posts a side-by-side PNG, and this holds the one
// request between the two. The page can also refuse, so the person reads the reason instead of waiting out the timeout.
import { randomUUID } from 'node:crypto';
import { HttpError } from './http.ts';
import { imageSize } from './screenshots.ts';

/** Eyes nearer than this are one view drawn twice; the same bound the page applies before it sends. */
export const MIN_EYE_SEPARATION_MM = 20;
/** The largest capture taken: two eyes of a current headset's full view, with room to spare. */
export const MAX_EYE_PNG_BYTES = 48 << 20;

export interface HeadsetEyeShot { bytes: Buffer; mode: 'mr' | 'vr'; separationMm: number; width: number; height: number }

export const EYE_REFUSALS: Record<string, string> = {
  'no-views': 'The headset is not showing two eye views. Put the headset on in the running app and try again.',
  'same-view': 'The headset gave the same view for both eyes, so no stereo photo was saved.',
  failed: 'The headset could not draw the two eyes. Try again.',
};

interface Pending { id: string; resolve(shot: HeadsetEyeShot): void; reject(error: Error): void; timer: ReturnType<typeof setTimeout> }

export class HeadsetEyeBroker {
  private pending: Pending | null = null;

  /** The request the page should answer now, if any. */
  get requestId(): string | null { return this.pending?.id ?? null; }

  /** Asks for one capture. A second request while one waits is refused: the service takes one photo at a time. */
  request(timeoutMs = 20_000): Promise<HeadsetEyeShot> {
    if (this.pending) return Promise.reject(new HttpError(409, 'A headset photo is being taken'));
    return new Promise((resolve, reject) => {
      const id = randomUUID();
      const timer = setTimeout(() => this.end(id, error => error(new HttpError(409, 'The headset did not answer in time. Put the headset on in the running app and try again.'))), timeoutMs);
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
    if (!valid) { this.end(requestId, reject => reject(new HttpError(409, EYE_REFUSALS.failed!))); throw new HttpError(400, 'The headset capture is not a two-eye PNG'); }
    return this.end(requestId, (_reject, resolve) => resolve({ bytes, mode: claim.mode as 'mr' | 'vr', separationMm: claim.separationMm, width: claim.width, height: claim.height }));
  }

  refuse(requestId: string, reason: string): boolean {
    return this.end(requestId, reject => reject(new HttpError(409, EYE_REFUSALS[reason] ?? EYE_REFUSALS.failed!)));
  }

  /** The run ended or the headset left: whoever waits is told. */
  cancel(message = 'The headset run ended before the photo was taken'): void {
    if (this.pending) this.end(this.pending.id, reject => reject(new HttpError(409, message)));
  }
}
