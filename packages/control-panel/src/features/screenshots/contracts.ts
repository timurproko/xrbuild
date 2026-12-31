import type { ScreenshotPlatform, ScreenshotRecord, ScreenshotStore } from '../../screenshots.ts';
import type { VideoService, VideoStatus } from './video-service.ts';
import type { VideoRecord } from '../../recordings-video.ts';

export interface ScreenshotRoutePort {
  readonly store: ScreenshotStore;
  readonly video: VideoService;
  capture(): Promise<ScreenshotRecord>;
  list(): Promise<{ screenshots: ScreenshotRecord[]; videos: VideoRecord[]; video: VideoStatus; capture: { available: boolean; platform: ScreenshotPlatform | null; busy: boolean } }>;
  openFolder(record: ScreenshotRecord | null): Promise<void>;
  openVideoFolder(record: VideoRecord | null): Promise<void>;
}
