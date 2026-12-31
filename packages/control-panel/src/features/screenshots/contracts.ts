import type { MediaSyncReading } from '../../headset-adb.ts';
import type { ScreenshotPlatform, ScreenshotRecord, ScreenshotStore } from '../../screenshots.ts';

export interface ScreenshotRoutePort {
  readonly store: ScreenshotStore;
  capture(options?: { waitForMediaSync?: boolean }): Promise<ScreenshotRecord & { mediaSync?: MediaSyncReading }>;
  list(): Promise<{ screenshots: ScreenshotRecord[]; capture: { available: boolean; platform: ScreenshotPlatform | null; busy: boolean }; mediaSyncNote: boolean }>;
  acknowledgeMediaSyncNote(): Promise<void>;
  mediaSyncWindow(window: { since: string; removedAfter: number | null; until: string | null }): Promise<MediaSyncReading | null>;
  openFolder(record: ScreenshotRecord | null): Promise<void>;
  /** Opens the folder of a Hands take the Recorder lists, with its file selected. */
  openTakeFolder(id: string): Promise<void>;
}
