import type { ScreenshotPlatform, ScreenshotRecord, ScreenshotStore } from '../../screenshots.ts';

export interface ScreenshotRoutePort {
  readonly store: ScreenshotStore;
  capture(): Promise<ScreenshotRecord>;
  list(): Promise<{ screenshots: ScreenshotRecord[]; capture: { available: boolean; platform: ScreenshotPlatform | null; busy: boolean } }>;
  openFolder(record: ScreenshotRecord | null): Promise<void>;
  /** Opens the folder of a Hands take the Recorder lists, with its file selected. */
  openTakeFolder(id: string): Promise<void>;
}
