// Pure platform state: Run's selected slot, surface switches and Run pins (selection), the queued platform writes
// that carry presses (saves), and the slot order (order). Reducers take (state, event, context) and return
// { state, effects } as new data; an adapter performs the effects (storage, fetch, render, toasts) and feeds their
// completions back as events with the request/press ids it supplied. Nothing here reads globals, storage or the clock.
import { PLATFORM_SLOT_MAPPING } from './platform-declarations.ts';
import { platformOrderSurface, platformSlotFor, platformSlotsFor, type PlatformSlotMapping } from './platform-order.ts';
import type { PlatformSlotLayout } from './platform-order.ts';

// Types of the pure platform state: selected slot, platform writes and the shared slot order.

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
  options: Readonly<{ display?: readonly string[]; build?: readonly string[]; publish?: readonly string[] }>;
  publishShown?: boolean;
  componentsPending?: boolean;
  packagedHeadset?: boolean;
  /** Choices that are Headset platforms (Publish never takes one). */
  headsetChoices?: readonly string[];
  /** The app's own saved Build platform, when the panel serves one. */
  saved?: string;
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

export const SURFACE_KEY = 'panel.surface' as const;

/** The shared slot's platform on a surface, or null. */
export function slotChoice(slot: string | null, surface: string, mapping: PlatformSlotMapping = PLATFORM_SLOT_MAPPING): string | null {
  return slot && Object.hasOwn(mapping, slot) ? mapping[slot]?.[platformOrderSurface(surface)] ?? null : null;
}

const read = (storage: StorageSnapshot | undefined, key: string): string | null => (storage && Object.hasOwn(storage, key) ? storage[key] : null) ?? null;
const without = <T extends object>(record: T | undefined, key: string): T => { const { [key]: _, ...rest } = (record ?? {}) as Record<string, unknown>; return rest as T; };
const set = (key: string, value: string): SelectionEffect => ({ type: 'storage-set', key, value });
const slotTo = (projectId: string, slot: string | null): SelectionEffect => ({ type: 'slot', projectId, slot });
const render = (projectId: string): { type: 'render'; projectId: string } => ({ type: 'render', projectId });
const present = (projectId: string, choice: string): SelectionEffect => ({ type: 'present-platform', projectId, choice });

/** The surface shown: a Run pin's, else the stored tab where it still fits the app's platform, else the platform's own. */
export function projectSurface(project: PlatformProjectFacts, storage: StorageSnapshot, pin: RunSurfacePin | null = null, slot: string | null = null, mapping: PlatformSlotMapping = PLATFORM_SLOT_MAPPING): Surface {
  if (pin) return pin.surface;
  const { current } = project, options = project.options ?? {};
  // Run's slot names a platform for the Run tab, so that tab stays chosen also where that platform is not offered now. Build
  // has a platform of its own: it is shown whenever it offers any.
  const offered = (surface: Surface): boolean => surface === 'build' ? !!options.build?.length
    : (options[surface] ?? []).includes(current) || !!options[surface]?.length && slotChoice(slot, surface, mapping) !== null;
  const stored = read(storage, SURFACE_KEY) ?? read(storage, `panel.surface.${project.id}`);
  if (stored === 'publish' && project.kind === 'app' && project.publishShown) return 'publish';
  // A Build tab locked until rebuild stays Build whatever the app's platform is meanwhile.
  if (stored === 'build' && project.componentsPending) return 'build';
  if ((stored === 'display' || stored === 'build') && offered(stored)) return stored;
  if ((options.display ?? []).includes(current)) return 'display';
  if ((options.build ?? []).includes(current)) return 'build';
  return 'display';
}
/** The platform Publish shows the app on: Run's, never a packaged Headset; null keeps the one shown. */
export function runPlatformChoice(project: PlatformProjectFacts, slot: string | null, surface: Surface, mapping: PlatformSlotMapping = PLATFORM_SLOT_MAPPING): string | null {
  const headset = new Set(project.headsetChoices ?? []);
  const options = (project.options?.display ?? []).filter(choice => surface !== 'publish' || !headset.has(choice));
  if (!options.length || options.includes(project.current) && !project.packagedHeadset) return null;
  const remembered = slotChoice(slot, 'display', mapping);
  return remembered && options.includes(remembered) ? remembered : options[0]!;
}
/**
 * The platform a switch to Run or Build shows. Run: the slot's, else its first; with no slot, the app's own if offered.
 * Build: the app's own saved Build platform (`saved`) if offered, else its first, whatever Run's slot is.
 */
export function surfacePlatformChoice(project: PlatformProjectFacts, slot: string | null, surface: Surface, mapping: PlatformSlotMapping = PLATFORM_SLOT_MAPPING): string | null {
  const options = project.options?.[surface] ?? [];
  if (!options.length) return null;
  if (surface === 'build') { const own = project.saved ?? project.current; return options.includes(own) ? own : options[0]!; }
  const remembered = slotChoice(slot, surface, mapping);
  return remembered ? (options.includes(remembered) ? remembered : options[0]!) : options.includes(project.current) ? project.current : options[0]!;
}

// ---- Selection: presses own slot rollback; surface switches are counted, never mistaken for presses. ----

export const createPlatformSelection = (): PlatformSelectionState => ({ projects: {}, requests: {}, pins: {} });
const projectOf = (state: PlatformSelectionState, id: string): SelectionProject => state.projects[id] ?? { latestPress: null, switches: 0, hasConfirmed: false, confirmed: null };
const withProject = (state: PlatformSelectionState, id: string, project: SelectionProject): PlatformSelectionState => ({ ...state, projects: { ...state.projects, [id]: project } });
const withRequest = (state: PlatformSelectionState, request: RequestId, entry: SelectionRequest): PlatformSelectionState => ({ ...state, requests: { ...state.requests, [request]: entry } });
const save = (projectId: string, surface: Surface, choice: string, request: RequestId): SelectionEffect => ({ type: 'save-platform', projectId, surface, choice, request });
const runActive = (run: RunFacts | null | undefined, id: string): boolean => !!run && run.phase !== 'idle' && run.projectId === id;
const runQueued = (jobs: readonly JobFacts[] | undefined, id: string): boolean => (jobs ?? []).some(job => ['run', 'preview-run'].includes(job.kind) && job.projectId === id && ['queued', 'running'].includes(job.state));

function releasePins(state: PlatformSelectionState, context: SelectionContext): Transition<PlatformSelectionState, SelectionEffect> {
  let next = state; const effects: SelectionEffect[] = [];
  for (const [id, pin] of Object.entries(state.pins)) {
    if (pin.starting || runActive(context.run, id) || runQueued(context.jobs, id)) continue;
    const project = context.projects?.[id];
    next = { ...next, pins: without(next.pins, id) };
    if (project && pin.surface === 'build' && project.current !== pin.choice && (project.options?.build ?? []).includes(pin.choice)) effects.push(present(id, pin.choice));
    effects.push(render(id));
  }
  return { state: next, effects };
}

/**
 * Events: platform-press, platform-settled, surface-switch, run-press, run-started, release-pins. Context carries the
 * storage snapshot (key -> value), the app's slot, the slot mapping and project facts; writes come back as effects. Only a
 * platform press saves: a tab or a run only shows the app on the platform that slot means there.
 */
export function platformSelectionReducer(state: PlatformSelectionState, event: SelectionEvent, context: SelectionContext = {}): Transition<PlatformSelectionState, SelectionEffect> {
  const mapping = context.mapping ?? PLATFORM_SLOT_MAPPING, storage = context.storage ?? {}, current = context.slot ?? null;
  switch (event.type) {
    case 'platform-press': {
      const { projectId, surface, choice, request } = event;
      // Only Run's platform is the slot; a Build press saves the app's Build platform and leaves Run's alone.
      const slot = surface === 'build' ? null : platformSlotFor(choice, surface, mapping), project = projectOf(state, projectId);
      const owner = { ...project, latestPress: request, ...(project.hasConfirmed ? {} : { hasConfirmed: true, confirmed: current }) };
      const next = withRequest(withProject(state, projectId, owner), request, { kind: 'press', projectId, choice, slot, switches: project.switches });
      return { state: next, effects: [...(slot ? [slotTo(projectId, slot)] : []), save(projectId, surface, choice, request)] };
    }
    case 'platform-settled': {
      const entry = state.requests[event.request];
      if (!entry) return { state, effects: [] };
      let next: PlatformSelectionState = { ...state, requests: without(state.requests, String(event.request)) };
      const effects: SelectionEffect[] = [], saved = event.error ? false : event.saved, id = entry.projectId;
      if (entry.kind === 'press') {
        const project = projectOf(next, id);
        if (project.latestPress !== event.request) {
          // An earlier press whose own choice was saved is the slot a later failure goes back to.
          if (saved === entry.choice && project.hasConfirmed && entry.slot) next = withProject(next, id, { ...project, confirmed: entry.slot as string });
        } else {
          const switched = project.switches !== entry.switches;
          next = withProject(next, id, { ...project, hasConfirmed: false, confirmed: null });
          if (saved === false || (!switched && saved !== entry.choice)) effects.push(...(entry.slot ? [slotTo(id, project.confirmed)] : []), render(id));
        }
      }
      if (event.error) effects.push({ type: 'raise', error: event.error });
      return { state: next, effects };
    }
    case 'surface-switch': {
      const { projectId, surface } = event, project = context.project!, effects: SelectionEffect[] = [];
      const counted = projectOf(state, projectId);
      const next = withProject({ ...state, pins: without(state.pins, projectId) }, projectId, { ...counted, switches: counted.switches + 1 });
      if (surface === 'publish') {
        if (!project.publishShown) return { state: next, effects };
        const after = { ...storage, [SURFACE_KEY]: surface };
        const choice = runPlatformChoice(project, current, projectSurface(project, after, null, current, mapping), mapping);
        effects.push(set(SURFACE_KEY, surface), ...(choice ? [present(projectId, choice)] : []), render(projectId));
        return { state: next, effects };
      }
      if (surface === 'build' && project.componentsPending) return { state: next, effects: [set(SURFACE_KEY, surface), render(projectId)] };
      const choice = surfacePlatformChoice(project, current, surface, mapping);
      // Nothing is offered before the plugins are known: the tab is still the person's choice.
      if (choice === null) return { state: next, effects: current ? [set(SURFACE_KEY, surface), render(projectId)] : effects };
      effects.push(set(SURFACE_KEY, surface), ...(choice === project.current ? [] : [present(projectId, choice)]), render(projectId));
      return { state: next, effects };
    }
    case 'run-press': {
      const { projectId, pin } = event, project = context.project!;
      if ((project.options?.display ?? []).includes(project.current) && !project.packagedHeadset) return { state, effects: [] };
      const held: RunSurfacePin = { id: pin, surface: projectSurface(project, storage, state.pins[projectId] ?? null, current, mapping), choice: project.current, starting: true };
      return { state: { ...state, pins: { ...state.pins, [projectId]: held } }, effects: [] };
    }
    case 'run-started': {
      const held = state.pins[event.projectId];
      const next = held?.id === event.pin ? { ...state, pins: { ...state.pins, [event.projectId]: { ...held, starting: false } } } : state;
      return runActive(context.run, event.projectId) ? { state: next, effects: [] } : releasePins(next, context);
    }
    case 'release-pins': return releasePins(state, context);
    default: return { state, effects: [] };
  }
}

// ---- Saves: one platform write per project; choices pressed meanwhile queue (latest wins) and settle with it. ----

export const createPlatformSaves = (): PlatformSavesState => ({ writes: {} });
const settle = (requests: readonly RequestId[] | undefined, saved: string | false, error?: unknown): SaveEffect[] =>
  (requests ?? []).map(request => error ? { type: 'settle', request, saved: false, error } : { type: 'settle', request, saved });
const startWrite = (state: PlatformSavesState, projectId: string, surface: Surface, choice: string, requests: readonly RequestId[]): Transition<PlatformSavesState, SaveEffect> => ({
  state: { writes: { ...state.writes, [projectId]: { surface, choice, requests, queued: null, rebasing: null } } },
  effects: [{ type: 'preview-platform', projectId, choice }, { type: 'write-platform', projectId, surface, choice }],
});
function failWrite(state: PlatformSavesState, projectId: string, write: PlatformWriteFields & { rebasing?: string | null; carried?: readonly RequestId[] }, { status, fields, error }: { status?: number; fields?: unknown; error?: unknown }): Transition<PlatformSavesState, SaveEffect> {
  const next: PlatformSavesState = { writes: without(state.writes, projectId) };
  // A queued choice is dropped with the failed write: its presses learn it was not saved.
  const effects = settle(write.queued?.requests, false);
  if (status === 409) return { state: next, effects: [...effects, { type: 'reload-projects' }, ...settle(write.requests, false)] };
  effects.push({ type: 'restore-project', projectId });
  if (status === 400 && fields) return { state: next, effects: [...effects, { type: 'field-errors', fields }, ...settle(write.requests, false)] };
  return { state: next, effects: [...effects, ...settle(write.requests, false, error)] };
}

/**
 * Events: save-request, save-written, save-failed (status, needsConfirm, fields, error), rebase-settled (error?).
 * Settle effects resolve the carried requests with the choice their write saved, false when refused (409/400) or
 * dropped, or the write's own error; feed each to platformSelectionReducer as platform-settled.
 */
export function platformSaveReducer(state: PlatformSavesState, event: SaveEvent, context: { projectExists?: boolean } = {}): Transition<PlatformSavesState, SaveEffect> {
  const { projectId } = event, write = state.writes[projectId] as (PlatformWrite | undefined);
  switch (event.type) {
    case 'save-request': {
      if (!write) return startWrite(state, projectId, event.surface, event.choice, [event.request]);
      const queued = { surface: event.surface, choice: event.choice, requests: [...(write.queued?.requests ?? []), event.request] };
      return { state: { writes: { ...state.writes, [projectId]: { ...write, queued } } }, effects: [{ type: 'preview-platform', projectId, choice: event.choice }] };
    }
    case 'save-written': {
      if (!write) return { state, effects: [] };
      const done = settle(write.requests, write.choice), queued = write.queued;
      if (queued && (queued.choice !== write.choice || queued.surface !== write.surface)) {
        if (context.projectExists === false) return { state: { writes: without(state.writes, projectId) }, effects: [...done, ...settle(queued.requests, false)] };
        const next = startWrite(state, projectId, queued.surface, queued.choice, queued.requests);
        return { state: next.state, effects: [...done, ...next.effects] };
      }
      return { state: { writes: without(state.writes, projectId) },
        effects: [...done, ...settle(queued?.requests, write.choice), { type: 'refresh-package-setup', projectId }, render(projectId)] };
    }
    case 'save-failed': {
      if (!write) return { state, effects: [] };
      if (event.status === 409 && !event.needsConfirm && !write.rebasing) {
        // The rebase carries the write's presses and those queued so far; presses arriving during it queue afresh.
        const { surface, choice: rebasing } = write.queued ?? write, carried = write.queued?.requests ?? [];
        return { state: { writes: { ...state.writes, [projectId]: { ...write, surface, carried, queued: null, rebasing } } }, effects: [{ type: 'rebase-platform', projectId, surface, choice: rebasing }] };
      }
      return failWrite(state, projectId, write, event);
    }
    case 'rebase-settled': {
      if (!write?.rebasing) return { state, effects: [] };
      // Refused: the presses queued before and during the rebase learn they were not saved; the write's own get its error.
      if (event.error) return failWrite(state, projectId, { ...write, queued: { surface: write.surface, choice: write.choice, requests: [...write.carried, ...(write.queued?.requests ?? [])] } }, event);
      const done = [...settle(write.requests, write.rebasing), ...settle(write.carried, write.rebasing)], queued = write.queued;
      // A newer choice pressed during the rebase is written next, never reported as saved by the older rebase.
      if (queued && (queued.choice !== write.rebasing || queued.surface !== write.surface)) {
        if (context.projectExists === false) return { state: { writes: without(state.writes, projectId) }, effects: [...done, ...settle(queued.requests, false)] };
        const next = startWrite(state, projectId, queued.surface, queued.choice, queued.requests);
        return { state: next.state, effects: [...done, ...next.effects] };
      }
      return { state: { writes: without(state.writes, projectId) },
        effects: [...done, ...settle(queued?.requests, write.rebasing), { type: 'refresh-package-setup', projectId }, render(projectId)] };
    }
    default: return { state, effects: [] };
  }
}

// ---- Order: one revisioned slot order shared by every surface and project, distinct from selection. ----

export const PLATFORM_ORDER_RECEIPTS = 64;
export const createPlatformOrder = (layout: OrderLayout = { sections: [] } as OrderLayout): PlatformOrderState =>
  ({ layout, confirmed: [], pending: 0, sequence: 0, epoch: 0, deferred: null, receipts: [], queue: [], inFlight: null });
const sameSlots = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((slot, index) => slot === b[index]);
const plainLayout = (layout: OrderLayout): OrderLayout => without(without(layout, 'platformOrder'), 'platformOrders');
function accept(state: PlatformOrderState, saved: SavedPlatformOrder): Transition<PlatformOrderState, OrderEffect> {
  const layout: OrderLayout = { ...plainLayout(state.layout as OrderLayout), revision: saved.revision, ...(state.pending ? {} : { platformSlots: [...saved.platformSlots] }) };
  return { state: { ...state, epoch: state.epoch + 1, layout, confirmed: [...saved.platformSlots] }, effects: [{ type: 'organization-revision', revision: saved.revision }] };
}
const writeNext = (state: PlatformOrderState): Transition<PlatformOrderState, OrderEffect> => {
  if (state.inFlight || !state.queue.length) return { state, effects: [] };
  const [head, ...queue] = state.queue as PlatformOrderState['queue'] & [PlatformOrderState['queue'][number]];
  return { state: { ...state, queue, inFlight: { ...head!, phase: 'write' } }, effects: [{ type: 'write-order', slots: head!.slots, revision: state.layout.revision, sequence: head!.sequence }] };
};
const showConfirmed = (state: PlatformOrderState): PlatformOrderState => ({ ...state, layout: { ...state.layout, platformSlots: [...state.confirmed] } });
function finish(state: PlatformOrderState): Transition<PlatformOrderState, OrderEffect> {
  let next: PlatformOrderState = { ...state, pending: state.pending - 1, inFlight: null }; const effects: OrderEffect[] = [];
  if (!next.pending && next.deferred) {
    const saved = next.deferred; next = { ...next, deferred: null };
    if (!next.receipts.includes(saved.revision)) { const done = accept(next, saved); next = done.state; effects.push(...done.effects, { type: 'sync-order' }); }
  }
  const queued = writeNext(next);
  return { state: queued.state, effects: [...effects, ...queued.effects] };
}

/**
 * Events: order-drop (slots), order-write-acked (saved), order-write-failed (error), order-read-settled (saved?),
 * order-incoming (saved), projects-loaded (layout, epoch read when the load began). Writes run one at a time, each
 * sending the revision current when it starts.
 */
export function platformOrderReducer(state: PlatformOrderState, event: OrderEvent, context: { mapping?: PlatformSlotMapping } = {}): Transition<PlatformOrderState, OrderEffect> {
  const mapping = context.mapping ?? PLATFORM_SLOT_MAPPING;
  switch (event.type) {
    case 'order-drop': {
      const previous = platformSlotsFor(state.layout, mapping), slots = [...event.slots];
      if (sameSlots(slots, previous)) return { state, effects: [{ type: 'sync-order' }] };
      const sequence = state.sequence + 1;
      const next: PlatformOrderState = { ...state, confirmed: state.pending ? state.confirmed : previous, sequence, epoch: state.epoch + 1,
        layout: { ...state.layout, platformSlots: slots }, pending: state.pending + 1, queue: [...state.queue, { slots, sequence }] };
      const queued = writeNext(next);
      return { state: queued.state, effects: [{ type: 'sync-order' }, ...queued.effects] };
    }
    case 'order-write-acked': {
      if (state.inFlight?.phase !== 'write') return { state, effects: [] };
      const revision = event.saved.revision;
      let receipts: Array<string | number> = state.receipts.includes(revision) ? [...state.receipts] : [...state.receipts, revision];
      if (receipts.length > PLATFORM_ORDER_RECEIPTS) receipts = receipts.slice(1);
      const done = accept({ ...state, receipts }, event.saved);
      const shown = state.inFlight.sequence === state.sequence ? showConfirmed(done.state) : done.state;
      const finished = finish(shown);
      return { state: finished.state, effects: [...done.effects, ...finished.effects] };
    }
    case 'order-write-failed': {
      if (state.inFlight?.phase !== 'write') return { state, effects: [] };
      // A stale/failed write recovers the actual saved order, not another unconfirmed drag.
      return { state: { ...state, inFlight: { ...state.inFlight, phase: 'read', error: event.error } }, effects: [{ type: 'read-order' }] };
    }
    case 'order-read-settled': {
      if (state.inFlight?.phase !== 'read') return { state, effects: [] };
      const effects: OrderEffect[] = []; let next = state;
      if (event.saved) { const done = accept(next, event.saved); next = done.state; effects.push(...done.effects); }
      if (state.inFlight.sequence === state.sequence) { next = showConfirmed(next); effects.push({ type: 'sync-order' }); }
      effects.push({ type: 'toast', toast: { id: 'platform-order-save', title: 'Not saved', message: state.inFlight.error?.message, tone: 'err' } });
      const finished = finish(next);
      return { state: finished.state, effects: [...effects, ...finished.effects] };
    }
    case 'order-incoming': {
      if (state.pending) return { state: { ...state, deferred: event.saved }, effects: [] };
      if (state.receipts.includes(event.saved.revision)) return { state, effects: [] };
      const done = accept(state, event.saved);
      return { state: done.state, effects: [...done.effects, { type: 'sync-order' }] };
    }
    case 'projects-loaded': {
      const incoming: OrderLayout = event.layout ?? { sections: [] } as OrderLayout;
      if (!state.pending && event.epoch === state.epoch) return { state: { ...state, layout: incoming }, effects: [] };
      const revision = state.layout.revision;
      const layout: OrderLayout = { ...plainLayout(incoming), platformSlots: platformSlotsFor(state.layout, mapping), revision };
      return { state: { ...state, layout }, effects: [{ type: 'organization-revision', revision }] };
    }
    default: return { state, effects: [] };
  }
}
