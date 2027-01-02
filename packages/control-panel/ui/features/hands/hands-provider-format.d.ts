// Contract of hands-provider-format.js: validating and replaying a saved .xrbhands hand session.
import type { HandsView } from './hands-view.js';

/** The saved document: provider-published samples, the profile they were recorded with, and their provenance. */
export interface ProviderRecordingDocument {
  kind: 'xrbuild-hand-session';
  version: 1;
  source: { owner: string; id: string; version?: string };
  sessionId: string;
  epoch: string;
  profile: { version: 1; offsetMm: { x: number; y: number; z: number }; sizeFactor: number; appearance: Record<string, unknown> };
  frameSpace: 'panel-metres';
  processing: 'provider-published';
  globalAdjustmentsApplied: false;
  clockDomain: 'windows-qpc-ms';
  axes: 'x-right,y-up,z-viewer';
  samples: { sequence: number; captureTimeMs: number; publishTimeMs: number; packet: string }[];
}

/** A replay's stop function; `done` settles once the recording has played to its end. */
export type ProviderReplayStop = (() => void) & { done?: Promise<void> };

export interface ProviderFormat {
  validate(document: unknown): ProviderRecordingDocument;
  replay(document: unknown, options: { view: HandsView }): Promise<ProviderReplayStop>;
}

export function createProviderFormat(options: {
  decode(data: ArrayBuffer | Uint8Array | string): unknown;
  normalize(profile: unknown): Record<string, unknown>;
}): ProviderFormat;
