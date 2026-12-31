import type { FileHandle } from 'node:fs/promises';
import type { ScreenshotPlatform, ScreenshotRecord, ScreenshotStore } from '../../screenshots.ts';
import type { VideoService, VideoStatus } from './video-service.ts';
import type { VideoRecord } from '../../recordings-video.ts';
import type { Eye } from '../../eye-export.ts';
import type { VideoFormat } from '../../video-formats.ts';

export interface ScreenshotRoutePort {
  readonly store: ScreenshotStore;
  readonly video: VideoService;
  capture(): Promise<ScreenshotRecord>;
  list(): Promise<{ screenshots: ScreenshotRecord[]; videos: VideoRecord[]; video: VideoStatus; capture: { available: boolean; platform: ScreenshotPlatform | null; busy: boolean } }>;
  videoFormats(): Promise<VideoFormat[]>;
  openFolder(record: ScreenshotRecord | null): Promise<void>;
  openVideoFolder(record: VideoRecord | null): Promise<void>;
  /** Re-encodes one eye of a stereo clip into `output`; rejects with an EyeExportError the person can read. */
  exportEye(input: string | FileHandle, output: string, eye: Eye, signal: AbortSignal, maxBytes?: number, bytes?: number): Promise<void>;
}
