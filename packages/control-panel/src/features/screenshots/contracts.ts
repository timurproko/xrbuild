import type { FileHandle } from 'node:fs/promises';
import type { MediaSyncReading } from '../../headset-adb.ts';
import type { ScreenshotPlatform, ScreenshotRecord, ScreenshotStore } from '../../screenshots.ts';
import type { VideoService, VideoStatus } from './video-service.ts';
import type { VideoRecord } from '../../recordings-video.ts';
import type { Eye } from '../../eye-export.ts';
import type { VideoFormat } from '../../video-formats.ts';

export interface ScreenshotRoutePort {
  readonly store: ScreenshotStore;
  readonly video: VideoService;
  capture(options?: { waitForMediaSync?: boolean }): Promise<ScreenshotRecord & { mediaSync?: MediaSyncReading }>;
  list(): Promise<{ screenshots: ScreenshotRecord[]; videos: VideoRecord[]; video: VideoStatus; capture: { available: boolean; platform: ScreenshotPlatform | null; busy: boolean }; mediaSyncNote: boolean }>;
  acknowledgeMediaSyncNote(): Promise<void>;
  mediaSyncWindow(window: { since: string; removedAfter: number | null; until: string | null }): Promise<MediaSyncReading | null>;
  videoFormats(): Promise<VideoFormat[]>;
  openFolder(record: ScreenshotRecord | null): Promise<void>;
  openVideoFolder(record: VideoRecord | null): Promise<void>;
  /** Re-encodes one eye of a stereo clip into `output`; rejects with an EyeExportError the person can read. */
  exportEye(input: string | FileHandle, output: string, eye: Eye, signal: AbortSignal, maxBytes?: number, bytes?: number): Promise<void>;
  /** Opens the folder of a Hands take the Recorder lists, with its file selected. */
  openTakeFolder(id: string): Promise<void>;
}
