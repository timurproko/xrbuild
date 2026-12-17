// Types of the pure platform state (platform-state.js): selected slot, platform writes and the shared slot order.
import type { PlatformSlotLayout, PlatformSlotMapping } from './platform-order.js';

/** A storage snapshot: key -> stored string (absent keys read as null). Writes come back as effects. */
export type StorageSnapshot = Readonly<Record<string, string | null | undefined>>;
export type Surface = 'display' | 'build' | 'publish';
export type RequestId = string | number;

/** Facts of one project the adapter observed: the app's platform, each surface's offered platforms, tab facts. */
export interface PlatformProjectFacts {
  id: string;
  kind?: string;
  /** The platform the app is shown on now. */
  current: string;
  options: Readonly<{ display?: readonly string[]; build?: readonly string[] }>;
  publishShown?: boolean;
  componentsPending?: boolean;
  packagedHeadset?: boolean;
  /** Choices that are Headset platforms (Publish never takes one). */
  headsetChoices?: readonly string[];
}
export interface RunSurfacePin { id: RequestId; surface: Surface; choice: string; starting: boolean }
export interface RunFacts { phase: string; projectId: string }
export interface JobFacts { kind: string; projectId: string; state: string }

export type SelectionEffect =
  | { type: 'storage-set'; key: string; value: string }
  /** The app's shared slot as shown while a press saves it; null: not known. */
  | { type: 'slot'; projectId: string; slot: string | null }
  /** Show the app on this platform; nothing is saved. */
  | { type: 'present-platform'; projectId: string; choice: string }
  | { type: 'save-platform'; projectId: string; surface: Surface; choice: string; request: RequestId }
  | { type: 'render'; projectId: string }
  /** Rethrow: the adapter's action failed with this error after the other effects ran. */
  | { type: 'raise'; error: unknown };

export interface SelectionRequest { kind: 'press'; projectId: string; [detail: string]: unknown }
export interface SelectionProject { latestPress: RequestId | null; switches: number; hasConfirmed: boolean; confirmed: string | null }
export interface PlatformSelectionState {
  projects: Readonly<Record<string, Readonly<SelectionProject>>>;
  requests: Readonly<Record<string, Readonly<SelectionRequest>>>;
  pins: Readonly<Record<string, Readonly<RunSurfacePin>>>;
}
export type SelectionEvent =
  | { type: 'platform-press'; projectId: string; surface: Surface; choice: string; request: RequestId }
  /** A carried request settled: the choice its write saved, false when refused or dropped, or its own error. */
  | { type: 'platform-settled'; request: RequestId; saved: string | false; error?: unknown }
  | { type: 'surface-switch'; projectId: string; surface: Surface }
  | { type: 'run-press'; projectId: string; pin: RequestId }
  | { type: 'run-started'; projectId: string; pin: RequestId }
  | { type: 'release-pins' };
export interface SelectionContext {
  storage?: StorageSnapshot;
  /** The app's saved shared slot, or null while it is not known. */
  slot?: string | null;
  mapping?: PlatformSlotMapping;
  /** surface-switch, run-press: the project's facts. */
  project?: PlatformProjectFacts;
  /** run-started, release-pins: run phase, jobs and facts of pinned projects by id. */
  run?: RunFacts | null;
  jobs?: readonly JobFacts[];
  projects?: Readonly<Record<string, PlatformProjectFacts>>;
}

export type SaveEffect =
  | { type: 'preview-platform'; projectId: string; choice: string }
  /** Wait for field writes, read the manifest, PUT the platform choice, reload projects; answer save-written/save-failed. */
  | { type: 'write-platform'; projectId: string; surface: Surface; choice: string }
  | { type: 'rebase-platform'; projectId: string; surface: Surface; choice: string }
  | { type: 'settle'; request: RequestId; saved: string | false; error?: unknown }
  | { type: 'reload-projects' }
  | { type: 'restore-project'; projectId: string }
  | { type: 'field-errors'; fields: unknown }
  | { type: 'refresh-package-setup'; projectId: string }
  | { type: 'render'; projectId: string };
interface PlatformWriteFields {
  surface: Surface; choice: string; requests: readonly RequestId[];
  queued: { surface: Surface; choice: string; requests: readonly RequestId[] } | null;
}
/** A platform write in flight, not rebased. */
export interface PlatformNormalWrite extends PlatformWriteFields { rebasing: null; carried?: undefined }
/**
 * A 409 rebase in flight: it writes `rebasing` and settles the write's own presses plus `carried`, those queued before
 * the rebase began; presses arriving during it queue afresh in `queued`.
 */
export interface PlatformRebaseWrite extends PlatformWriteFields { rebasing: string; carried: readonly RequestId[] }
export type PlatformWrite = PlatformNormalWrite | PlatformRebaseWrite;
export interface PlatformSavesState { writes: Readonly<Record<string, Readonly<PlatformWrite>>> }
export type SaveEvent =
  | { type: 'save-request'; projectId: string; surface: Surface; choice: string; request: RequestId }
  | { type: 'save-written'; projectId: string }
  | { type: 'save-failed'; projectId: string; status?: number; needsConfirm?: boolean; fields?: unknown; error: unknown }
  | { type: 'rebase-settled'; projectId: string; status?: number; fields?: unknown; error?: unknown };

export interface SavedPlatformOrder { revision: string | number; platformSlots: readonly string[] }
export interface OrderLayout extends PlatformSlotLayout { revision?: string | number; [field: string]: unknown }
export interface PlatformOrderState {
  layout: Readonly<OrderLayout>;
  confirmed: readonly string[];
  pending: number;
  sequence: number;
  /** Bumped by every local or accepted order; a projects load that began at another epoch keeps the slots. */
  epoch: number;
  deferred: SavedPlatformOrder | null;
  /** Revisions of our own writes, oldest first, at most PLATFORM_ORDER_RECEIPTS. */
  receipts: readonly (string | number)[];
  queue: readonly { slots: readonly string[]; sequence: number }[];
  inFlight: { slots: readonly string[]; sequence: number; phase: 'write' | 'read'; error?: { message?: string } } | null;
}
export type OrderEffect =
  | { type: 'sync-order' }
  | { type: 'write-order'; slots: readonly string[]; revision: string | number | undefined; sequence: number }
  | { type: 'read-order' }
  | { type: 'organization-revision'; revision: string | number | undefined }
  | { type: 'toast'; toast: { id: string; title: string; message: string | undefined; tone: 'err' } };
export type OrderEvent =
  | { type: 'order-drop'; slots: readonly string[] }
  | { type: 'order-write-acked'; saved: SavedPlatformOrder }
  | { type: 'order-write-failed'; error: { message?: string } }
  | { type: 'order-read-settled'; saved?: SavedPlatformOrder | null }
  | { type: 'order-incoming'; saved: SavedPlatformOrder }
  | { type: 'projects-loaded'; layout: OrderLayout | null | undefined; epoch: number };

export interface Transition<S, E> { state: S; effects: E[] }

export const SURFACE_KEY: 'panel.surface';
export const PLATFORM_ORDER_RECEIPTS: 64;
/** The shared slot's platform on a surface, or null. */
export function slotChoice(slot: string | null, surface: string, mapping?: PlatformSlotMapping): string | null;
/** The surface shown: the pin's, the stored tab where it fits, else the app platform's surface. */
export function projectSurface(project: PlatformProjectFacts, storage: StorageSnapshot, pin?: RunSurfacePin | null, slot?: string | null, mapping?: PlatformSlotMapping): Surface;
/** The platform Publish shows the app on, or null to keep the one shown. */
export function runPlatformChoice(project: PlatformProjectFacts, slot: string | null, surface: Surface, mapping?: PlatformSlotMapping): string | null;
/** The platform a switch to Run/Build shows (a surface lacking the slot's platform shows its first), or null when none. */
export function surfacePlatformChoice(project: PlatformProjectFacts, slot: string | null, surface: Surface, mapping?: PlatformSlotMapping): string | null;

export function createPlatformSelection(): PlatformSelectionState;
export function platformSelectionReducer(state: PlatformSelectionState, event: SelectionEvent, context?: SelectionContext): Transition<PlatformSelectionState, SelectionEffect>;
export function createPlatformSaves(): PlatformSavesState;
export function platformSaveReducer(state: PlatformSavesState, event: SaveEvent, context?: { projectExists?: boolean }): Transition<PlatformSavesState, SaveEffect>;
export function createPlatformOrder(layout?: OrderLayout): PlatformOrderState;
export function platformOrderReducer(state: PlatformOrderState, event: OrderEvent, context?: { mapping?: PlatformSlotMapping }): Transition<PlatformOrderState, OrderEffect>;
