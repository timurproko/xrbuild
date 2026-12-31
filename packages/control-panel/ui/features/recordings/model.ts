// What the Recordings drawer knows: the photos and the takes it lists, the run's capture state, and the filters. One store
// feeds the drawer, its viewer and each run bar's capture slot, so they never disagree.
import { useSyncExternalStore } from 'react';

export const PLATFORMS = ['browser', 'desktop', 'station', 'headset'] as const;
export const PLATFORM_LABELS: Record<string, string> = { all: 'All platforms', browser: 'Browser', desktop: 'Desktop', station: 'Station', headset: 'Headset', unknown: 'Unknown' };
export const FORMAT_LABELS: Record<string, string> = { all: 'All formats', photo: 'Photo', hands: 'Hands', input: 'App input' };

export interface Photo { id: string; app: string; appName: string; platform: string; layout: 'single' | 'sbs'; width: number; height: number; takenAt: number; origin: 'user' | 'workspace'; scene?: 'app'; mode?: 'mr' | 'vr'; mono?: string }
/** The one fact a photo's tile tooltip adds, when there is one: why it has one eye, or that it holds only the app's scene. */
export function photoFact(photo: Photo): string | undefined {
  if (photo.mono) return `Mono · ${photo.mono}`;
  return photo.scene === 'app' ? 'App scene only' : undefined;
}
/** What a photo is, for its tile's tooltip: the stereo mark is never shown for a mono photo, which says why it is mono. */
export function photoDetail(photo: Photo): string {
  const fact = photoFact(photo);
  return fact ? `Photo · ${fact}` : 'Photo';
}
export interface Take { id: string; name: string; duration: number; in: number; out: number; revision: string; createdUtc?: string; kinds?: string[]; platform?: string; origin?: 'user' | 'workspace' }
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
  key: string; type: 'photo' | 'hands' | 'input'; title: string; platform: string; at: number; stereo: boolean;
  photo?: Photo; take?: Take;
}

export interface RecordingsState {
  photos: Photo[]; photoCapture: PhotoCapture; takes: Take[]; handsCapture: HandsCapture | null;
  platform: string; format: string;
  /**
   * Keys of the items deleted on this page, hidden from the moment Delete is confirmed. A key stays after its deletion
   * succeeds, so a list read before the file went cannot draw it again; it leaves only when the deletion fails.
   */
  deleted: string[];
  mediaSyncNote: boolean;
}
export const initial: RecordingsState = { photos: [], photoCapture: { available: false, platform: null, busy: false }, takes: [], handsCapture: null, platform: 'all', format: 'all', deleted: [], mediaSyncNote: false };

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

export function itemsOf(state: Pick<RecordingsState, 'photos' | 'takes'> & Partial<Pick<RecordingsState, 'deleted'>>): Item[] {
  const items: Item[] = state.photos.map(photo => ({ key: `photo:${photo.id}`, type: 'photo', title: photo.appName, platform: knownPlatform(photo.platform), at: photo.takenAt, stereo: photo.layout === 'sbs', photo }));
  for (const take of state.takes) {
    items.push({ key: `take:${take.id}`, type: take.kinds && !take.kinds.includes('hands') && !take.kinds.includes('webxr-hands') ? 'input' : 'hands', title: take.name, platform: knownPlatform(take.platform), at: Date.parse(take.createdUtc ?? '') || 0, stereo: false, take });
  }
  const deleted = new Set(state.deleted);
  return items.filter(item => !deleted.has(item.key)).sort((a, b) => b.at - a.at || (a.key < b.key ? 1 : -1));
}

/** Both filters intersect; an empty library and a filter that matches nothing are told apart by the caller. */
export const filtered = (items: Item[], platform: string, format: string) =>
  items.filter(item => (platform === 'all' || item.platform === platform) && (format === 'all' || item.type === format));

export const clock = (ms: number) => { const seconds = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`; };
