import type { OrderEvent, OrderLayout, PlatformOrderState, PlatformProjectFacts, PlatformSavesState, PlatformSelectionState, RunSurfacePin, SavedPlatformOrder, Surface } from './platform-state.js';

export interface PlatformProject { id: string; manifest?: unknown; [field: string]: unknown }
export interface PlatformWriteBase<P extends PlatformProject = PlatformProject> { project: P; [field: string]: unknown }

/** What the page supplies: observations and the effects the reducers ask for. */
export interface PlatformAdapterIO<P extends PlatformProject = PlatformProject> {
  storage: { get(key: string): string | null; set(key: string, value: string): void };
  slot(projectId: string): string | null;
  mapping(): Readonly<Record<string, Readonly<Record<string, string>>>>;
  project(id: string): P | null;
  facts(project: P): PlatformProjectFacts;
  run(): unknown;
  jobs(): readonly unknown[];
  render(projectId: string, animate: boolean): void;
  preview(project: P, choice: string): unknown;
  /** Shows the app on a platform; nothing is saved. */
  present(project: P, choice: string): unknown;
  snapshot(project: P): PlatformWriteBase<P>;
  restore(base: PlatformWriteBase<P>): void;
  writeChoice(projectId: string, surface: string, choice: string): Promise<unknown>;
  rebaseChoice(projectId: string, surface: string, choice: string): Promise<unknown>;
  failure(error: unknown): { status?: number; needsConfirm?: boolean; fields?: unknown };
  reloadProjects(): Promise<unknown>;
  fieldErrors(fields: readonly { field: string; message: string }[]): void;
  refreshPackageSetup(projectId: string): void;
  layout(): OrderLayout;
  setLayout(layout: OrderLayout): void;
  syncOrder(): void;
  organizationRevision(revision: string | number): void;
  toast(toast: { id: string; title: string; message?: string; tone: string }): void;
  writeOrder(write: { slots: readonly string[]; revision: string | number | undefined }): Promise<SavedPlatformOrder>;
  readOrder(): Promise<SavedPlatformOrder>;
}

export interface PlatformAdapters<P extends PlatformProject = PlatformProject> {
  press(project: P, surface: string, choice: string): Promise<void>;
  switchSurface(project: P, surface: string): Promise<void>;
  runPress<T>(project: P, start: () => T | Promise<T>): Promise<T>;
  releasePins(): Promise<void>;
  pinned(): boolean;
  runPin(projectId: string): RunSurfacePin | null;
  surface(project: P): Surface;
  slot(projectId: string): string | null;
  slotChoice(project: P, surface: string): string | null;
  saving(projectId: string): boolean;
  settled(projectId: string): Promise<void>;
  pendingChoice(projectId: string): string | null;
  reorder(event: OrderEvent): void;
  orderEpoch(): number;
  states(): { selection: PlatformSelectionState; saves: PlatformSavesState; order: PlatformOrderState };
}

export function createPlatformAdapters<P extends PlatformProject>(io: PlatformAdapterIO<P>): PlatformAdapters<P>;
