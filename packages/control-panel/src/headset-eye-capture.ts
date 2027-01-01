// A headset photo. The panel asks the running page for one still (the page polls for the request id), and the page answers by
// what the wearer sees in its next XR frame: with the app alone (VR) it draws the app's scene through the left and right view
// and posts a side-by-side PNG; with the room behind the app (MR) it says so, and the photo is the headset's own capture, the
// only one that holds the room. This holds the one request between the two. The page can also refuse, so the reason is known
// at once instead of after the timeout.
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import { HttpError } from './http.ts';
import { imageSize } from './screenshots.ts';
import type { MediaSyncReading } from './headset-adb.ts';

/** Eyes nearer than this are one view drawn twice; the same bound the page applies before it sends. */
export const MIN_EYE_SEPARATION_MM = 20;
/** The largest capture taken: two eyes of a current headset's full view, with room to spare. */
export const MAX_EYE_PNG_BYTES = 48 << 20;

export interface HeadsetEyeShot { bytes: Buffer; mode: 'vr'; separationMm: number; width: number; height: number }
/** What the page answered: both eyes of the app alone, or that the wearer sees the room behind the app. */
export type HeadsetStill = HeadsetEyeShot | 'room';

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

interface Pending { id: string; resolve(still: HeadsetStill): void; reject(error: Error): void; timer: ReturnType<typeof setTimeout> }

export class HeadsetEyeBroker {
  private pending: Pending | null = null;
  private lastPoll = 0;

  /** A page that can answer a still asked for the choices; an older page never does, so its photo is not waited for. */
  seen(now = Date.now()): void { this.lastPoll = now; }

  /** The request the page should answer now, if any. */
  get requestId(): string | null { return this.pending?.id ?? null; }

  /** Asks for one capture. A second request while one waits is refused: the service takes one photo at a time. */
  request(timeoutMs = 10_000, now: () => number = Date.now): Promise<HeadsetStill> {
    if (this.pending) return Promise.reject(new HttpError(409, 'A headset photo is being taken'));
    if (now() - this.lastPoll > POLL_FRESH_MS) return Promise.reject(new EyeFallbackError(this.lastPoll === 0 ? 'old-app' : 'link-lost'));
    return new Promise((resolve, reject) => {
      const id = randomUUID();
      const timer = setTimeout(() => this.end(id, error => error(new EyeFallbackError(now() - this.lastPoll > POLL_FRESH_MS ? 'link-lost' : 'too-slow'))), timeoutMs);
      this.pending = { id, resolve, reject, timer };
    });
  }

  private end(id: string, settle: (reject: (error: Error) => void, resolve: (still: HeadsetStill) => void) => void): boolean {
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
    // Only a page older than the room answer still draws an immersive-ar session as two eyes, which leave the room out; the
    // headset's own photo shows what the wearer saw instead.
    if (claim.mode === 'mr') return this.end(requestId, (_reject, resolve) => resolve('room'));
    return this.end(requestId, (_reject, resolve) => resolve({ bytes, mode: 'vr', separationMm: claim.separationMm, width: claim.width, height: claim.height }));
  }

  /** The page says the wearer sees the room behind the app; false when no such request waits. */
  room(requestId: string): boolean {
    return this.end(requestId, (_reject, resolve) => resolve('room'));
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

/** A headset photo: two app-drawn eyes, or the headset's own single photo, with what the wearer saw or why it is not two eyes. */
export type HeadsetPhoto = { stereo: true; mode: 'vr' } | { stereo: false; mode: 'mr'; file: string; mediaSync?: Promise<MediaSyncReading> } | { stereo: false; why: EyeFallback; file: string; mediaSync?: Promise<MediaSyncReading> };

/**
 * Takes the photo of a headset run: the page's two eyes written to `target` while the wearer sees the app alone; otherwise the
 * headset's own photo, which `systemPhoto` saves to the JPEG file it is given. In MR that photo is the only one holding the
 * room, so it is the photo, not a fallback; when it fails, its error is the person's notice and nothing is saved.
 */
export async function takeHeadsetPhoto(broker: HeadsetEyeBroker, target: string, systemPhoto: (file: string) => Promise<{ mediaSync: Promise<MediaSyncReading> } | void>): Promise<HeadsetPhoto> {
  const file = target.replace(/\.png$/, '.jpg');
  let still: HeadsetStill;
  try { still = await broker.request(); }
  catch (error) {
    if (!(error instanceof EyeFallbackError)) throw error;
    const taken = await systemPhoto(file);
    return { stereo: false, why: error.why, file, ...(taken ? { mediaSync: taken.mediaSync } : {}) };
  }
  if (still === 'room') { const taken = await systemPhoto(file); return { stereo: false, mode: 'mr', file, ...(taken ? { mediaSync: taken.mediaSync } : {}) }; }
  await fs.writeFile(target, still.bytes);
  return { stereo: true, mode: still.mode };
}
