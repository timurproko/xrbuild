// Contract of hands-view.js, the Hands 3D view. The page and the session call these; nothing else of the view is named here.
import type { HandsKey, HandsSource, HandsBadge } from './hands-types.ts';

export interface HandsViewMetrics { renderFps: number; trackingFps?: number | null; frameAgeMs?: number | null; [field: string]: unknown }

export interface HandsViewStatus { phase: string; hands?: number | null; space?: unknown; source?: HandsSource; epoch?: string; sessionId?: string }

export interface HandsView {
  readonly active: boolean;
  readonly replaying: boolean;
  readonly profile: Record<string, unknown> | null;
  readonly recordedSupport: boolean;
  readonly meshState: unknown;
  readonly meshStatus: string;
  readonly meshConnectError: string | null;
  readonly correctionState: { state: string; reason?: string; status?: unknown };
  readonly correctionReadouts: { noiseMm?: number | null; jitterMm?: number | null; lagMm?: number | null } | null;
  readonly rawComparison: unknown;
  readonly rawComparisonVisible: boolean;
  readonly handsCompiled: Promise<boolean> | null;
  readonly currentHands: unknown[];
  readonly sceneHands: unknown[];
  readonly interaction: unknown;
  readonly testTargets: unknown;
  readonly testState: unknown;
  setProfile(profile: unknown, options?: { isCurrent?: () => boolean; mode?: 'live' | 'replay'; correction?: unknown }): Promise<boolean>;
  setRecordedClock(clock: () => number): void;
  beginRecorded(position: number, timeline: unknown): void;
  consumeRecorded(event: { offsetMs: number; data: { type: string; frame?: { hands: { id: string }[] } } }, track: unknown, silent?: boolean): void;
  completeRecorded(): void;
  recordedPosition(position: number): void;
  recordedPause(value: boolean): void;
  releaseRecorded(): void;
  beginSession(options: { epoch: string; source?: HandsSource; mode?: 'live' | 'replay' }): boolean;
  setMeshRuntime(value: unknown): boolean;
  setLayerColors(colors?: { last?: string | null; first?: string | null }): void;
  pushFrame(value: { epoch: string; sequence: number; frame: { hands: unknown[] }; capturePageMs: number; mappingUncertaintyMs?: number | null }): boolean;
  clearHands(): void;
  setFrozen(value: boolean): void;
  clearSession(): void;
  showLegacyFrame(frame: { hands: { joints: ({ x: number; y: number; z: number } | null)[] }[]; space?: unknown }): void;
  clearLegacy(): void;
  resetView(): void;
  setViewOptions(options: readonly string[]): void;
  setObject(kind: string): unknown;
  setObjectPosition(x: number, y: number, z: number): void;
  setDisplay(options: { skeleton?: boolean; mesh?: boolean; raw?: boolean; layer?: boolean; axes?: boolean }): void;
  setMeshStyle(style: { color: string; brightness: number }): void;
  setGrid(grid: { color?: string; opacity?: number }): void;
  setHost(element?: HTMLElement, win?: Window): void;
  dispose(): void;
}

export interface HandsViewOptions {
  canvas: HTMLCanvasElement | null;
  viewport: HTMLElement | null;
  onMetrics?(metrics: HandsViewMetrics): void;
  onStatus?(status: HandsViewStatus): void;
  onTestFeedback?(feedback: HandsBadge | unknown): void;
}

export function createHandsView(options: HandsViewOptions): HandsView;

export type { HandsKey };
