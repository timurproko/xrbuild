// What the Recordings drawer knows: the photos and the takes it lists, the run's capture state, and the filters. One store
// feeds the drawer, its viewer and each run bar's capture slot, so they never disagree.
import { useSyncExternalStore } from 'react';

export const PLATFORMS = ['browser', 'desktop', 'station', 'headset'] as const;
export const PLATFORM_LABELS: Record<string, string> = { all: 'All platforms', browser: 'Browser', desktop: 'Desktop', station: 'Station', headset: 'Headset', unknown: 'Unknown' };
export const FORMAT_LABELS: Record<string, string> = { all: 'All formats', photo: 'Photo', hands: 'Hands', video: 'Video', input: 'App input' };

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
export interface Video { id: string; app: string; appName: string; platform: string; layout: 'single' | 'sbs'; width: number; height: number; takenAt: number; durationMs: number; state: 'recording' | 'complete' | 'partial'; reason?: string; dropped?: number }
/** What a video's tile tooltip says: a clip that ends early says why. */
export const videoDetail = (video: Video): string => video.state === 'partial' && video.reason ? `Video · ${video.reason}` : 'Video';
export interface VideoStatus { phase: 'idle' | 'starting' | 'recording' | 'stopping' | 'saving'; id: string | null; elapsedMs: number; available: boolean; reason: string | null; stereo: boolean }
export interface Take { id: string; name: string; duration: number; in: number; out: number; revision: string; createdUtc?: string; kinds?: string[]; platform?: string; origin?: 'user' | 'workspace' }
export interface PhotoCapture { available: boolean; platform: string | null; busy: boolean }
export interface HandsCapture {
  busy: boolean; phase: string; error?: string;
  targets: { headerId: string; targetEpoch: number | string; eligible: boolean; reason: string; platform?: string; /** Per kind group: '' when that group can be recorded on its own, else why not. */ groups?: Record<string, string> }[];
  take: { id: string; headerId: string; elapsedMs: number; maxMs: number } | null;
}

/** One tile of the drawer: a photo or a take. A take with hands is Hands; one with only mouse input is App input. */
export interface Item {
  key: string; type: 'photo' | 'video' | 'hands' | 'input'; title: string; platform: string; at: number; stereo: boolean;
  photo?: Photo; video?: Video; take?: Take;
}

export interface RecordingsState {
  photos: Photo[]; photoCapture: PhotoCapture; videos: Video[]; video: VideoStatus | null; takes: Take[]; handsCapture: HandsCapture | null;
  platform: string; format: string;
}
export const initial: RecordingsState = { photos: [], photoCapture: { available: false, platform: null, busy: false }, videos: [], video: null, takes: [], handsCapture: null, platform: 'all', format: 'all' };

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

export function itemsOf(state: Pick<RecordingsState, 'photos' | 'videos' | 'takes'>): Item[] {
  const items: Item[] = state.photos.map(photo => ({ key: `photo:${photo.id}`, type: 'photo', title: photo.appName, platform: knownPlatform(photo.platform), at: photo.takenAt, stereo: photo.layout === 'sbs', photo }));
  for (const video of state.videos) items.push({ key: `video:${video.id}`, type: 'video', title: video.appName, platform: knownPlatform(video.platform), at: video.takenAt, stereo: video.layout === 'sbs', video });
  for (const take of state.takes) {
    items.push({ key: `take:${take.id}`, type: take.kinds && !take.kinds.includes('hands') && !take.kinds.includes('webxr-hands') ? 'input' : 'hands', title: take.name, platform: knownPlatform(take.platform), at: Date.parse(take.createdUtc ?? '') || 0, stereo: false, take });
  }
  return items.sort((a, b) => b.at - a.at || (a.key < b.key ? 1 : -1));
}

/** Both filters intersect; an empty library and a filter that matches nothing are told apart by the caller. */
export const filtered = (items: Item[], platform: string, format: string) =>
  items.filter(item => (platform === 'all' || item.platform === platform) && (format === 'all' || item.type === format));

export const clock = (ms: number) => { const seconds = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`; };
