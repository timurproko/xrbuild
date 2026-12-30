// Effect adapters for the platform reducers (platform-state.ts): selection (presses, surface switches, Run pins), saves
// (one write per project, queued presses, 409 rebases) and platform tab orders. Every decision is the reducers'; an
// adapter only feeds events, performs the effects they return through the page's `io`, and feeds each completion back
// bound to the write or order generation that started it, so a late answer never settles a newer write.
import {
  SURFACE_KEY, createPlatformOrder, createPlatformSaves, createPlatformSelection,
  platformOrderReducer, platformSaveReducer, platformSelectionReducer,
  projectSurface as surfaceShown, slotChoice as storedSlotChoice,
  type OrderEvent, type OrderLayout, type PlatformOrderState, type PlatformProjectFacts, type PlatformSavesState,
  type PlatformSelectionState, type RunSurfacePin, type SavedPlatformOrder, type Surface, type TabOrderEdit,
} from './platform-state.ts';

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
  writeOrder(write: TabOrderEdit & { revision: string | number | undefined }): Promise<SavedPlatformOrder>;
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
  pendingOn(projectId: string, surface: string): string | null;
  reorder(event: OrderEvent): void;
  orderEpoch(): number;
  states(): { selection: PlatformSelectionState; saves: PlatformSavesState; order: PlatformOrderState };
}

/** A platform event or effect as the reducers name it; each adapter reads only the fields its own type sets. */
type Loose = { type: string; [field: string]: any };

interface Waiter { resolve(value: unknown): void; reject(error: unknown): void; animate: boolean }

export function createPlatformAdapters<P extends PlatformProject>(io: PlatformAdapterIO<P>): PlatformAdapters<P> {
  let selection = createPlatformSelection(), saves = createPlatformSaves(), order = createPlatformOrder(), ids = 0;
  const requests = new Map<number, Waiter>(), bases = new Map<string, PlatformWriteBase<P>>();
  const idle = new Map<string, { promise: Promise<void>; resolve: () => void }>(), writeGenerations = new Map<string, number>();
  let orderGeneration = 0;
  const nextRequest = (): number => ++ids;

  /** The stored keys the selection decisions read for a project, as a snapshot. */
  const storageOf = (p: P): Record<string, string | null> =>
    Object.fromEntries([SURFACE_KEY, `panel.surface.${p.id}`].map(key => [key, io.storage.get(key)]));
  /** The slot a press chose while it saves, else the saved one. */
  const pressedSlots = new Map<string, string | null>();
  const slotOf = (id: string): string | null => pressedSlots.has(id) ? pressedSlots.get(id) ?? null : io.slot(id);
  const runPin = (id: string): RunSurfacePin | null => selection.pins[id] ?? null;
  const pinContext = () => ({ run: io.run(), jobs: io.jobs(),
    projects: Object.fromEntries(Object.keys(selection.pins).flatMap(id => {
      const p = io.project(id);
      return p?.manifest ? [[id, io.facts(p)] as const] : [];
    })) });

  /**
   * Feeds a selection event to its reducer and performs the effects: storage writes, renders and platform saves.
   * Resolves once the saves it started have settled; rejects with a failed save's error after its rollback ran.
   */
  async function select(event: Loose, context: Record<string, unknown> = {}, { animate = false } = {}): Promise<void> {
    const project = event.projectId ? io.project(event.projectId) : null;
    const { state: next, effects } = platformSelectionReducer(selection, event as never, {
      storage: project ? storageOf(project) : {}, slot: project ? slotOf(project.id) : null, mapping: io.mapping(), ...context,
    } as never);
    selection = next;
    const started: Promise<unknown>[] = [];
    let raised: unknown = null;
    for (const effect of effects as Loose[]) {
      if (effect.type === 'storage-set') io.storage.set(effect.key, effect.value);
      else if (effect.type === 'slot') pressedSlots.set(effect.projectId, effect.slot);
      else if (effect.type === 'present-platform') { const p = io.project(effect.projectId); if (p) io.present(p, effect.choice); }
      else if (effect.type === 'render') io.render(effect.projectId, animate);
      else if (effect.type === 'raise') raised = effect.error;
      else if (effect.type === 'save-platform') started.push(new Promise((resolve, reject) => {
        requests.set(effect.request, { resolve, reject, animate });
        void save({ type: 'save-request', projectId: effect.projectId, surface: effect.surface, choice: effect.choice, request: effect.request });
      }));
    }
    if (raised) throw raised;
    await Promise.all(started);
  }

  const saving = (id: string): boolean => !!saves.writes[id];
  /** Resolves once no platform save of the project is pending (a choice just made, and any queued after it). */
  async function settled(id: string): Promise<void> {
    while (saving(id)) {
      if (!idle.has(id)) {
        let resolve: () => void = () => {};
        const promise = new Promise<void>((done) => { resolve = done; });
        idle.set(id, { promise, resolve });
      }
      await idle.get(id)!.promise;
    }
  }
  /** Feeds a save event to its reducer and performs the effects; IO completions come back as generation-bound events. */
  async function save(event: Loose, context: Record<string, unknown> = {}): Promise<void> {
    const id: string = event.projectId;
    const { state: next, effects } = platformSaveReducer(saves, event as never, context as never);
    saves = next;
    try {
      for (const effect of effects as Loose[]) await saveEffect(effect, effects as Loose[]);
    } finally {
      // Once nothing saves, the slot is whatever is saved, also when another page changes it later.
      if (!saving(id)) pressedSlots.delete(id);
      if (!saving(id) && idle.has(id)) { idle.get(id)!.resolve(); idle.delete(id); }
    }
  }
  const failureOf = (projectId: string, error: unknown) => ({ projectId, error, ...io.failure(error) });
  /** Starts one IO operation of a write; its answer is fed back only while that write is still the project's current. */
  function perform(projectId: string, operation: () => Promise<unknown>, written: Loose, failed: string): void {
    const generation = (writeGenerations.get(projectId) ?? 0) + 1;
    writeGenerations.set(projectId, generation);
    const current = () => writeGenerations.get(projectId) === generation;
    void operation().then(
      () => current() ? save(written, { projectExists: !!io.project(projectId) }) : undefined,
      (error: unknown) => current() ? save({ ...failureOf(projectId, error), type: failed }) : undefined);
  }
  async function saveEffect(effect: Loose, effects: Loose[]): Promise<void> {
    const p = effect.projectId ? io.project(effect.projectId) : null;
    switch (effect.type) {
      case 'preview-platform':
        if (!p) return;
        // A write starting: what a failure puts back is the project as it was before this preview.
        if (effects.some(other => other.type === 'write-platform' && other.projectId === p.id)) bases.set(p.id, io.snapshot(p));
        io.preview(p, effect.choice); return;
      case 'write-platform':
        perform(effect.projectId, () => io.writeChoice(effect.projectId, effect.surface, effect.choice), { type: 'save-written', projectId: effect.projectId }, 'save-failed'); return;
      case 'rebase-platform':
        perform(effect.projectId, () => io.rebaseChoice(effect.projectId, effect.surface, effect.choice), { type: 'rebase-settled', projectId: effect.projectId }, 'rebase-settled'); return;
      case 'settle': {
        const waiter = requests.get(effect.request);
        requests.delete(effect.request);
        try {
          await select({ type: 'platform-settled', request: effect.request, saved: effect.saved, ...(effect.error ? { error: effect.error } : {}) }, pinContext(), { animate: !!waiter?.animate });
          waiter?.resolve(effect.saved);
        } catch (error) { waiter?.reject(error); }
        return;
      }
      case 'reload-projects': await io.reloadProjects(); return;
      case 'restore-project': {
        const base = bases.get(effect.projectId);
        bases.delete(effect.projectId);
        if (base) io.restore(base);
        return;
      }
      case 'field-errors': io.fieldErrors(effect.fields); return;
      case 'refresh-package-setup': bases.delete(effect.projectId); io.refreshPackageSetup(effect.projectId); return;
      case 'render': io.render(effect.projectId, true); return;
    }
  }

  /**
   * Feeds an order event to its reducer, shows the resulting layout and performs the effects (DOM order, the
   * one-at-a-time write, the recovering read, toasts); each answer is fed back only for the write that asked.
   */
  function reorder(event: OrderEvent): void {
    const { state: next, effects } = platformOrderReducer({ ...order, layout: io.layout() }, event, { mapping: io.mapping() });
    order = next; io.setLayout(next.layout);
    for (const effect of effects as Loose[]) {
      if (effect.type === 'sync-order') io.syncOrder();
      else if (effect.type === 'organization-revision') io.organizationRevision(effect.revision);
      else if (effect.type === 'toast') io.toast(effect.toast);
      else if (effect.type === 'write-order') {
        const generation = ++orderGeneration, current = () => orderGeneration === generation;
        void io.writeOrder({ surface: effect.surface, order: effect.order, revision: effect.revision }).then(
          saved => current() && reorder({ type: 'order-write-acked', saved } as OrderEvent),
          (error: unknown) => current() && reorder({ type: 'order-write-failed', error: { message: (error as { message?: string } | null)?.message } } as OrderEvent));
      } else if (effect.type === 'read-order') {
        // A stale/failed write recovers the actual saved order; offline keeps the last confirmed one.
        const generation = orderGeneration, current = () => orderGeneration === generation;
        void io.readOrder().then(
          saved => current() && reorder({ type: 'order-read-settled', saved } as OrderEvent),
          () => current() && reorder({ type: 'order-read-settled', saved: null } as OrderEvent));
      }
    }
  }

  return {
    /** Choose a platform on a surface: Run's slot follows at once (Build's choice saves with the app); a refused or failed save puts it back. */
    press: async (p, surface, choice) => {
      // Run's slot and Build's platform are separate writes; the write queue keeps only the newest choice, so it holds one surface at a time.
      while (saves.writes[p.id] && (saves.writes[p.id].queued ?? saves.writes[p.id]).surface !== surface) await settled(p.id);
      return select({ type: 'platform-press', projectId: p.id, surface, choice, request: nextRequest() });
    },
    // The tab strip eases the card to the new surface's height itself, as every tabbed card does; the render only draws it.
    switchSurface: (p, surface) => select({ type: 'surface-switch', projectId: p.id, surface }, { project: io.facts(p) }),
    /**
     * A Run press: from Build or Publish a pin keeps the tab for the length of the run. `start` runs once every platform
     * save of the app has landed; the pin is then released unless the run holds it, also when a save or the start failed.
     */
    async runPress<T>(p: P, start: () => T | Promise<T>): Promise<T> {
      const pin = nextRequest();
      const pressed = select({ type: 'run-press', projectId: p.id, pin }, { project: io.facts(p) });
      const held = runPin(p.id)?.id === pin;
      try {
        await pressed;
        await settled(p.id);
        return await start();
      } finally {
        if (held) await select({ type: 'run-started', projectId: p.id, pin }, pinContext());
      }
    },
    releasePins: () => select({ type: 'release-pins' }, pinContext()),
    pinned: () => Object.keys(selection.pins).length > 0,
    runPin,
    surface: (p) => surfaceShown(io.facts(p), storageOf(p), runPin(p.id), slotOf(p.id), io.mapping()),
    /** The shared slot shown for an app: the one a press chose while it saves, else the saved one. */
    slot: slotOf,
    slotChoice: (p, surface) => storedSlotChoice(slotOf(p.id), surface, io.mapping()),
    saving,
    settled,
    /** The platform a project is still saving (the newest press wins), or null. */
    pendingChoice: (id) => { const write = saves.writes[id]; return write ? write.queued?.choice ?? write.choice : null; },
    /** What a surface shows of the platform still being saved: only a choice pressed on that surface. */
    pendingOn: (id, surface) => { const write = saves.writes[id], newest = write?.queued ?? write; return newest?.surface === surface ? newest.choice : null; },
    reorder,
    orderEpoch: () => order.epoch,
    /** For tests: the reducers' current states. */
    states: () => ({ selection, saves, order }),
  };
}
