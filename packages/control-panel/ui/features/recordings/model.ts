// What the Recordings drawer knows: the photos and the takes it lists, the run's capture state, and the filters. One store
// feeds the drawer, its viewer and each run bar's capture slot, so they never disagree.
import { useSyncExternalStore } from 'react';
import { dateTime } from '../../shared/date-time.ts';

export const PLATFORMS = ['browser', 'desktop', 'station', 'headset'] as const;
export const PLATFORM_LABELS: Record<string, string> = { all: 'All platforms', browser: 'Browser', desktop: 'Desktop', station: 'Station', headset: 'Headset', unknown: 'Unknown' };
export const FORMAT_LABELS: Record<string, string> = { all: 'All formats', photo: 'Photo', hands: 'Hands', video: 'Video', input: 'App input' };

export interface Photo { id: string; app: string; appName: string; platform: string; layout: 'single' | 'sbs'; width: number; height: number; takenAt: number; origin: 'user' | 'workspace'; scene?: 'app'; mode?: 'mr' | 'vr'; mono?: string }
/** The one fact a photo's tile tooltip adds, when there is one: why it has one eye, or that it holds only the app's scene. */
export function photoFact(photo: Photo): string | undefined {
  if (photo.mono) return `Mono · ${photo.mono}`;
  return photo.scene === 'app' ? 'App scene only' : undefined;
}
/**
 * A tile's tooltip: when the recording was made, then the one fact a photo adds, or why a video ended early. The kind is already in the tile's badge
 * and accessible name; a recording with no time at all names its kind, so the tooltip is never empty.
 */
export function tileHint(item: Item): string {
  return [item.at ? dateTime(item.at) : FORMAT_LABELS[item.type], item.photo && photoFact(item.photo), item.video?.state === 'partial' && item.video.reason].filter(Boolean).join(' · ');
}
export interface Video { id: string; app: string; appName: string; platform: string; layout: 'single' | 'sbs'; width: number; height: number; takenAt: number; durationMs: number; state: 'recording' | 'complete' | 'partial'; reason?: string; dropped?: number }
export interface VideoStatus { phase: 'idle' | 'starting' | 'recording' | 'stopping' | 'saving'; id: string | null; elapsedMs: number; available: boolean; reason: string | null; stereo: boolean }
/** `fileUtc` is when the take's file was last written, sent for an older take saved without `createdUtc`. */
export interface Take { id: string; name: string; duration: number; in: number; out: number; revision: string; createdUtc?: string; fileUtc?: string; kinds?: string[]; platform?: string; origin?: 'user' | 'workspace' }
/** The note a headset capture owes the person once, when the headset says it keeps a copy in their Meta account. */
export const MEDIA_SYNC_NOTE = {
  title: 'Your headset keeps a copy in your Meta account',
  text: 'Sync photos and videos is on, so your headset also keeps a copy of each photo and video in your Meta account. Deleting it in XR Build does not delete that copy. To stop it, turn off Sync photos and videos in the headset\'s Settings > Camera. You can remove copies at meta.com/gallery.',
} as const;
export interface PhotoCapture { available: boolean; platform: string | null; busy: boolean }
export interface HandsCapture {
  busy: boolean; phase: string; error?: string;
  targets: { headerId: string; targetEpoch: number | string; eligible: boolean; reason: string; platform?: string; /** Per kind group: '' when that group can be recorded on its own, else why not. */ groups?: Record<string, string> }[];
  /** The latest take. The Recorder keeps it after it is saved or fails, until the next one starts: only `phase` says it still runs. */
  take: { id: string; headerId: string; elapsedMs: number; maxMs: number; paused?: boolean } | null;
}
/** The take that is still running: being armed, recording or being saved. */
export function liveTake(capture: HandsCapture | null): HandsCapture['take'] {
  return capture && ['arming', 'recording', 'saving'].includes(capture.phase) ? capture.take : null;
}

/** One tile of the drawer: a photo or a take. A take with hands is Hands; one with only mouse input is App input. */
export interface Item {
  key: string; type: 'photo' | 'video' | 'hands' | 'input'; title: string; platform: string; at: number; stereo: boolean;
  photo?: Photo; video?: Video; take?: Take;
}

export interface RecordingsState {
  photos: Photo[]; photoCapture: PhotoCapture; videos: Video[]; video: VideoStatus | null; takes: Take[]; handsCapture: HandsCapture | null;
  platform: string; format: string;
  /**
   * Keys of the items deleted on this page, hidden from the moment Delete is confirmed. A key stays after its deletion
   * succeeds, so a list read before the file went cannot draw it again; it leaves only when the deletion fails.
   */
  deleted: string[];
  mediaSyncNote: boolean;
}
export const initial: RecordingsState = { photos: [], photoCapture: { available: false, platform: null, busy: false }, videos: [], video: null, takes: [], handsCapture: null, platform: 'all', format: 'all', deleted: [], mediaSyncNote: false };

export function createStore() {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => state,
    set(patch: Partial<RecordingsState>) { state = { ...state, ...patch }; for (const listener of listeners) listener(); },
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
  };
}
export type Store = ReturnType<typeof createStore>;
export const useStore = (store: Store) => useSyncExternalStore(store.subscribe, store.get);

const knownPlatform = (value: string | undefined) => PLATFORMS.includes(value as typeof PLATFORMS[number]) ? value as string : 'unknown';

export function itemsOf(state: Pick<RecordingsState, 'photos' | 'videos' | 'takes'> & Partial<Pick<RecordingsState, 'deleted'>>): Item[] {
  const items: Item[] = state.photos.map(photo => ({ key: `photo:${photo.id}`, type: 'photo', title: photo.appName, platform: knownPlatform(photo.platform), at: photo.takenAt, stereo: photo.layout === 'sbs', photo }));
  for (const video of state.videos) items.push({ key: `video:${video.id}`, type: 'video', title: video.appName, platform: knownPlatform(video.platform), at: video.takenAt, stereo: video.layout === 'sbs', video });
  for (const take of state.takes) {
    items.push({ key: `take:${take.id}`, type: take.kinds && !take.kinds.includes('hands') && !take.kinds.includes('webxr-hands') ? 'input' : 'hands', title: take.name, platform: knownPlatform(take.platform), at: Date.parse(take.createdUtc ?? '') || Date.parse(take.fileUtc ?? '') || 0, stereo: false, take });
  }
  const deleted = new Set(state.deleted);
  return items.filter(item => !deleted.has(item.key)).sort((a, b) => b.at - a.at || (a.key < b.key ? 1 : -1));
}

/** Both filters intersect; an empty library and a filter that matches nothing are told apart by the caller. */
export const filtered = (items: Item[], platform: string, format: string) =>
  items.filter(item => (platform === 'all' || item.platform === platform) && (format === 'all' || item.type === format));

/**
 * A playback time as m:ss. Against a length under 10 s it adds tenths, since whole seconds would show a 1.5 s take's
 * playhead at mid-take as its full length.
 */
export const clock = (ms: number, length = Infinity) => {
  const tenths = Math.max(0, Math.floor(ms / 100)), seconds = Math.floor(tenths / 10);
  const text = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  return length < 10000 ? `${text}.${tenths % 10}` : text;
};
