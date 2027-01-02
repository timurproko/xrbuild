import type { ScreenshotPlatform, ScreenshotRecord, ScreenshotStore } from '../../screenshots.ts';
import type { VideoService, VideoStatus } from './video-service.ts';
import type { VideoRecord } from '../../recordings-video.ts';
import type { VideoFormat } from '../../video-formats.ts';

export interface ScreenshotCaptureState { available: boolean; platform: ScreenshotPlatform | null; busy: boolean }

export interface ScreenshotRoutePort {
  readonly store: ScreenshotStore;
  readonly video: VideoService;
  capture(headsetSize?: number): Promise<ScreenshotRecord>;
  captureState(): ScreenshotCaptureState;
  list(): Promise<{ screenshots: ScreenshotRecord[]; videos: VideoRecord[]; video: VideoStatus; capture: ScreenshotCaptureState }>;
  videoFormats(): Promise<{ formats: VideoFormat[]; reason?: string }>;
  openFolder(record: ScreenshotRecord | null): Promise<void>;
  openVideoFolder(record: VideoRecord | null): Promise<void>;
  /** Opens the folder of a Hands take the Recorder lists, with its file selected. */
  openTakeFolder(id: string): Promise<void>;
  /** Debug Tests only: the Quest video probe; it records no product clip. */
  probeHeadsetVideo(body: unknown, gone?: AbortSignal): Promise<unknown>;
}
