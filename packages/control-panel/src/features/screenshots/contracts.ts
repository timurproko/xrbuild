import type { ScreenshotPlatform, ScreenshotRecord, ScreenshotStore } from '../../screenshots.ts';

export interface ScreenshotCaptureState { available: boolean; platform: ScreenshotPlatform | null; busy: boolean }

export interface ScreenshotRoutePort {
  readonly store: ScreenshotStore;
  capture(headsetSize?: number): Promise<ScreenshotRecord>;
  captureState(): ScreenshotCaptureState;
  list(): Promise<{ screenshots: ScreenshotRecord[]; capture: ScreenshotCaptureState }>;
  openFolder(record: ScreenshotRecord | null): Promise<void>;
  /** Opens the folder of a Hands take the Recorder lists, with its file selected. */
  openTakeFolder(id: string): Promise<void>;
}
