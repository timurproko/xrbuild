// Contract of hands-session.js, the page's Hands session: Start, Stop, Pause and the provider's status.
import type { HandsKey, HandsSessionStatus, HandsSource } from './hands-types.ts';
import type { HandsView } from './hands-view.js';

/** A lifecycle event: the status fields a session reports while it runs, stops or fails. */
export interface HandsLifecycle {
  phase: string;
  reason?: string;
  diagnostic?: string;
  cleanupPending?: boolean;
  epoch?: string;
  sessionId?: string;
  source?: HandsSource;
  busy?: boolean;
  trackingFps?: number | null;
  frameAgeMs?: number | null;
  uncertaintyMs?: number | null;
  reportedHz?: number | null;
  dropped?: number;
  rejected?: number;
  hands?: number | null;
  filtered?: boolean;
  takeoverAvailable?: boolean;
  sessionIdOwned?: boolean;
  handMeshRuntime?: unknown;
}

export interface HandsSelection {
  presetId: string;
  provider: HandsKey;
  revision: string;
  registryRevision?: string;
  animation?: string;
  takeoverSessionId?: string;
}

export interface HandsSession {
  start(selection: HandsSelection): Promise<void>;
  stop(reason?: string): Promise<void>;
  recover(sessionId: string): Promise<HandsSessionStatus>;
  refreshProfile(): Promise<void>;
  status(): Promise<HandsSessionStatus>;
  setPaused(value: boolean): Promise<void>;
  readonly active: boolean;
  readonly paused: boolean;
  readonly stopping: boolean;
  readonly blocked: boolean;
  recordingSource(): unknown;
  subscribeRawFrames(listener: (sample: unknown) => void): () => void;
  subscribeLifecycle(listener: (event: HandsLifecycle) => void): () => void;
  dispose(): void;
}

export interface HandsSessionOptions {
  view: HandsView | null;
  replaying?: () => boolean;
  onStatus?(status: HandsLifecycle): void;
  decode?(data: ArrayBuffer | Uint8Array | string): unknown;
  storage?: Storage;
  fetcher?: typeof fetch;
  Socket?: typeof WebSocket;
  now?(): number;
}

export function createHandsSession(options: HandsSessionOptions): HandsSession;
