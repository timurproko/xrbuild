// What the Quest capture service logged about syncing a capture to the wearer's Meta account, reduced to fixed words.
/**
 * What the Quest's capture service said about syncing one capture to the wearer's Meta account, in fixed words only: the
 * setting, event names of the shape `media_sync_*` or `auto_sync_*`, and when each came. No log line, account, file name or
 * address ever leaves the parser.
 */
export interface MediaSyncEvent {
  name: string;
  /** Seconds after the capture, on the headset's clock. */
  seconds: number;
  /** Against the moment XR Build removed the headset's file; null when no file was removed. */
  removal: 'before' | 'after' | null;
}
export interface MediaSyncReading {
  preference: 'on' | 'off' | 'unread';
  events: MediaSyncEvent[];
  /** The headset clock (epoch seconds) taken just before the capture, to read the same window again later; null when unreadable. */
  since: string | null;
  /** Seconds from the capture to the removal of the headset's file; null when none was removed. */
  removedAfter: number | null;
}
/** The headset's clock just before a capture, and this PC's clock (ms) at that moment. */
export interface MediaSyncClock { headset: string; pcAt: number }
/** A reading that runs after its photo: `stop` ends it; `until` (a later capture's clock) makes it read once more up to that moment. */
export interface MediaSyncFollower { stop: AbortController; until: string | null }
export const UNREAD_MEDIA_SYNC: MediaSyncReading = { preference: 'unread', events: [], since: null, removedAfter: null };
export const MEDIA_SYNC_UPLOADED = 'media_sync_succeed';
export const MEDIA_SYNC_DONE = [MEDIA_SYNC_UPLOADED, 'auto_sync_not_allow'];
export const MEDIA_SYNC_FILTER = 'media sync preference is enabled: (true|false)|(media|auto)_sync_[a-z_]+';
export const EPOCH = /^\s*(\d{9,11}\.\d{3})\s/;
const EVENT_NAME = /^(?:media|auto)_sync_[a-z_]{2,40}$/;
/** An epoch-seconds clock as adb prints it, which `logcat -T` takes back unchanged. */
export const isHeadsetClock = (value: unknown): value is string => typeof value === 'string' && /^\d{9,11}\.\d{3}$/.test(value);

/** Reads `logcat -v epoch` text from `since` (epoch seconds) on; `removedAfter` is seconds after `since`; `until` is on the same clock. */
export function parseMediaSync(text: string, window: { since: string | null; removedAfter?: number | null; until?: number | null }): MediaSyncReading {
  const since = window.since ? Number(window.since) : null;
  let preference: MediaSyncReading['preference'] = 'unread';
  const events: MediaSyncEvent[] = [];
  for (const line of text.split(/\r?\n/)) {
    const at = EPOCH.exec(line)?.[1];
    if (!at) continue;
    const time = Number(at);
    if ((since !== null && time < since) || (window.until != null && time >= window.until)) continue;
    const said = /media sync preference is enabled: (true|false)/.exec(line)?.[1];
    if (said) preference = said === 'true' ? 'on' : 'off';
    for (const match of line.matchAll(/(?<![A-Za-z0-9_])(?:media|auto)_sync_[a-z_]+/g)) {
      const name = match[0].replace(/_+$/, '');
      if (!EVENT_NAME.test(name)) continue;
      events.push({ name, seconds: since === null ? 0 : Math.max(0, Math.round((time - since) * 10) / 10), removal: window.removedAfter == null || since === null ? null : time - since < window.removedAfter ? 'before' : 'after' });
    }
  }
  const removedAfter = window.removedAfter == null ? null : Math.max(0, Math.round(window.removedAfter * 10) / 10);
  return { preference, events, since: window.since, removedAfter };
}

