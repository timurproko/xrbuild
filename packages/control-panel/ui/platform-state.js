// Pure platform state: the shared selected slot, surface switches and Run pins (selection), the queued platform writes
// that carry presses (saves), and the shared slot order (order). Reducers take (state, event, context) and return
// { state, effects } as new data; an adapter performs the effects (storage, fetch, render, toasts) and feeds their
// completions back as events with the request/press ids it supplied. Nothing here reads globals, storage or the clock.
import { PLATFORM_SLOT_MAPPING } from './platform-declarations.js';
import { platformOrderSurface, platformSlotFor, platformSlotsFor } from './platform-order.js';

export const SURFACE_KEY = 'panel.surface';
export const platformSlotKey = preferenceId => `panel.platformSlot.${preferenceId}`;
/** Old per-surface choice: read only, Run ('display') before Build, until a slot is first chosen; never rewritten. */
export const legacySurfaceChoiceKey = (surface, preferenceId) => `panel.surfaceChoice.${surface}.${preferenceId}`;

const read = (storage, key) => (storage && Object.hasOwn(storage, key) ? storage[key] : null) ?? null;
const preferenceOf = project => project.preferenceId ?? project.id;
const without = (record, key) => { const { [key]: _, ...rest } = record ?? {}; return rest; };
const set = (key, value) => ({ type: 'storage-set', key, value });
const restore = (key, value) => value === null || value === undefined ? { type: 'storage-remove', key } : set(key, value);
const render = projectId => ({ type: 'render', projectId });

/** The project's shared slot: its stored slot, else the slot of an old per-surface choice (Run first), else null. */
export function sharedPlatformSlot(storage, preferenceId, mapping = PLATFORM_SLOT_MAPPING) {
  const stored = read(storage, platformSlotKey(preferenceId));
  if (stored && Object.hasOwn(mapping, stored) && mapping[stored]) return stored;
  for (const surface of ['display', 'build']) {
    const legacy = read(storage, legacySurfaceChoiceKey(surface, preferenceId)), slot = legacy && platformSlotFor(legacy, surface, mapping);
    if (slot) return slot;
  }
  return null;
}
/** The platform the shared slot selects on this surface, or null when no slot is chosen yet. */
export function slotChoice(storage, preferenceId, surface, mapping = PLATFORM_SLOT_MAPPING) {
  const slot = sharedPlatformSlot(storage, preferenceId, mapping);
  return slot ? mapping[slot]?.[platformOrderSurface(surface)] ?? null : null;
}
/** The surface shown: a Run pin's, else the stored tab where it still fits the app's platform, else the platform's own. */
export function projectSurface(project, storage, pin = null) {
  if (pin) return pin.surface;
  const { current } = project, options = project.options ?? {};
  const stored = read(storage, SURFACE_KEY) ?? read(storage, `panel.surface.${project.id}`);
  if (stored === 'publish' && project.kind === 'app' && project.publishShown) return 'publish';
  // A Build tab locked until rebuild stays Build whatever the app's platform is meanwhile.
  if (stored === 'build' && project.componentsPending) return 'build';
  if ((stored === 'display' || stored === 'build') && (options[stored] ?? []).includes(current)) return stored;
  if ((options.display ?? []).includes(current)) return 'display';
  if ((options.build ?? []).includes(current)) return 'build';
  return 'display';
}
/** The Run platform to save so the app runs as Run selects it (Publish never takes a Headset), or null to keep it. */
export function runPlatformChoice(project, storage, surface, mapping = PLATFORM_SLOT_MAPPING) {
  const headset = new Set(project.headsetChoices ?? []);
  const options = (project.options?.display ?? []).filter(choice => surface !== 'publish' || !headset.has(choice));
  if (!options.length || options.includes(project.current) && !project.packagedHeadset) return null;
  const remembered = slotChoice(storage, preferenceOf(project), 'display', mapping);
  return remembered && options.includes(remembered) ? remembered : options[0];
}
/** The platform a switch to Run or Build shows: the slot's, else that surface's first; with no slot, the app's own if offered. */
export function surfacePlatformChoice(project, storage, surface, mapping = PLATFORM_SLOT_MAPPING) {
  const options = project.options?.[surface] ?? [];
  if (!options.length) return null;
  const remembered = slotChoice(storage, preferenceOf(project), surface, mapping);
  return remembered ? (options.includes(remembered) ? remembered : options[0]) : options.includes(project.current) ? project.current : options[0];
}

// ---- Selection: presses own slot rollback; surface switches are counted, never mistaken for presses. ----

export const createPlatformSelection = () => ({ projects: {}, requests: {}, pins: {} });
const projectOf = (state, id) => state.projects[id] ?? { latestPress: null, switches: 0, hasConfirmed: false, confirmed: null };
const withProject = (state, id, project) => ({ ...state, projects: { ...state.projects, [id]: project } });
const withRequest = (state, request, entry) => ({ ...state, requests: { ...state.requests, [request]: entry } });
const save = (projectId, choice, request) => ({ type: 'save-platform', projectId, choice, request });
const runActive = (run, id) => !!run && run.phase !== 'idle' && run.projectId === id;
const runQueued = (jobs, id) => (jobs ?? []).some(job => ['run', 'preview-run'].includes(job.kind) && job.projectId === id && ['queued', 'running'].includes(job.state));

function releasePins(state, context) {
  let next = state; const effects = [];
  for (const [id, pin] of Object.entries(state.pins)) {
    if (pin.starting || runActive(context.run, id) || runQueued(context.jobs, id) || pin.releasing) continue;
    const project = context.projects?.[id];
    if (project && pin.surface === 'build' && project.current !== pin.choice && (project.options?.build ?? []).includes(pin.choice)) {
      // Build gets its platform back while the tab is still pinned; the pin ends when that save settles.
      next = withRequest({ ...next, pins: { ...next.pins, [id]: { ...pin, releasing: true } } }, pin.id, { kind: 'release', projectId: id, pin: pin.id });
      effects.push(save(id, pin.choice, pin.id));
    } else {
      next = { ...next, pins: without(next.pins, id) };
      effects.push(render(id));
    }
  }
  return { state: next, effects };
}

/**
 * Events: platform-press, platform-settled, surface-switch, run-press, run-started, release-pins. Context carries the
 * storage snapshot (key -> value), the slot mapping and project facts; storage writes come back as effects.
 */
export function platformSelectionReducer(state, event, context = {}) {
  const mapping = context.mapping ?? PLATFORM_SLOT_MAPPING, storage = context.storage ?? {};
  switch (event.type) {
    case 'platform-press': {
      const { projectId, surface, choice, request } = event;
      const key = platformSlotKey(event.preferenceId ?? projectId), slot = platformSlotFor(choice, surface, mapping), project = projectOf(state, projectId);
      const owner = { ...project, latestPress: request, ...(project.hasConfirmed ? {} : { hasConfirmed: true, confirmed: read(storage, key) }) };
      const next = withRequest(withProject(state, projectId, owner), request, { kind: 'press', projectId, key, choice, slot, switches: project.switches });
      return { state: next, effects: [...(slot ? [set(key, slot)] : []), save(projectId, choice, request)] };
    }
    case 'platform-settled': {
      const entry = state.requests[event.request];
      if (!entry) return { state, effects: [] };
      let next = { ...state, requests: without(state.requests, event.request) };
      const effects = [], saved = event.error ? false : event.saved, id = entry.projectId;
      if (entry.kind === 'press') {
        const project = projectOf(next, id);
        if (project.latestPress !== event.request) {
          // An earlier press whose own choice was saved is the slot a later failure goes back to.
          if (saved === entry.choice && project.hasConfirmed && entry.slot) next = withProject(next, id, { ...project, confirmed: entry.slot });
        } else {
          const switched = project.switches !== entry.switches;
          next = withProject(next, id, { ...project, hasConfirmed: false, confirmed: null });
          if (saved === false || (!switched && saved !== entry.choice)) effects.push(restore(entry.key, project.confirmed), render(id));
        }
      } else if (entry.kind === 'switch') {
        if (event.error) effects.push(restore(SURFACE_KEY, entry.previous));
        effects.push(render(id));
      } else if (entry.kind === 'release') {
        if (next.pins[id]?.id === entry.pin) next = { ...next, pins: without(next.pins, id) };
        effects.push(render(id));
      }
      if (event.error) effects.push({ type: 'raise', error: event.error });
      return { state: next, effects };
    }
    case 'surface-switch': {
      const { projectId, surface, request } = event, project = context.project, effects = [];
      const counted = projectOf(state, projectId);
      let next = withProject({ ...state, pins: without(state.pins, projectId) }, projectId, { ...counted, switches: counted.switches + 1 });
      if (surface === 'publish') {
        if (!project.publishShown) return { state: next, effects };
        const after = { ...storage, [SURFACE_KEY]: surface };
        effects.push(set(SURFACE_KEY, surface), render(projectId));
        const choice = runPlatformChoice(project, after, projectSurface(project, after, null), mapping);
        if (choice) { next = withRequest(next, request, { kind: 'run', projectId }); effects.push(save(projectId, choice, request)); }
        return { state: next, effects };
      }
      if (surface === 'build' && project.componentsPending) return { state: next, effects: [set(SURFACE_KEY, surface), render(projectId)] };
      const choice = surfacePlatformChoice(project, storage, surface, mapping);
      if (choice === null) return { state: next, effects };
      effects.push(set(SURFACE_KEY, surface));
      if (choice === project.current) effects.push(render(projectId));
      else { next = withRequest(next, request, { kind: 'switch', projectId, previous: read(storage, SURFACE_KEY) }); effects.push(save(projectId, choice, request)); }
      return { state: next, effects };
    }
    case 'run-press': {
      const { projectId, pin, request } = event, project = context.project;
      if ((project.options?.display ?? []).includes(project.current) && !project.packagedHeadset) return { state, effects: [] };
      const held = { id: pin, surface: projectSurface(project, storage, state.pins[projectId] ?? null), choice: project.current, starting: true, releasing: false };
      let next = { ...state, pins: { ...state.pins, [projectId]: held } };
      const choice = runPlatformChoice(project, storage, held.surface, mapping);
      if (!choice) return { state: next, effects: [] };
      next = withRequest(next, request, { kind: 'run', projectId });
      return { state: next, effects: [save(projectId, choice, request)] };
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

export const createPlatformSaves = () => ({ writes: {} });
const settle = (requests, saved, error) => (requests ?? []).map(request => error ? { type: 'settle', request, saved: false, error } : { type: 'settle', request, saved });
const startWrite = (state, projectId, choice, requests) => ({
  state: { writes: { ...state.writes, [projectId]: { choice, requests, queued: null, rebasing: null } } },
  effects: [{ type: 'preview-platform', projectId, choice }, { type: 'write-platform', projectId, choice }],
});
function failWrite(state, projectId, write, { status, fields, error }) {
  const next = { writes: without(state.writes, projectId) };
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
export function platformSaveReducer(state, event, context = {}) {
  const { projectId } = event, write = state.writes[projectId];
  switch (event.type) {
    case 'save-request': {
      if (!write) return startWrite(state, projectId, event.choice, [event.request]);
      const queued = { choice: event.choice, requests: [...(write.queued?.requests ?? []), event.request] };
      return { state: { writes: { ...state.writes, [projectId]: { ...write, queued } } }, effects: [{ type: 'preview-platform', projectId, choice: event.choice }] };
    }
    case 'save-written': {
      if (!write) return { state, effects: [] };
      const done = settle(write.requests, write.choice), queued = write.queued;
      if (queued && queued.choice !== write.choice) {
        if (context.projectExists === false) return { state: { writes: without(state.writes, projectId) }, effects: [...done, ...settle(queued.requests, false)] };
        const next = startWrite(state, projectId, queued.choice, queued.requests);
        return { state: next.state, effects: [...done, ...next.effects] };
      }
      return { state: { writes: without(state.writes, projectId) },
        effects: [...done, ...settle(queued?.requests, write.choice), { type: 'refresh-package-setup', projectId }, render(projectId)] };
    }
    case 'save-failed': {
      if (!write) return { state, effects: [] };
      if (event.status === 409 && !event.needsConfirm && !write.rebasing) {
        // The rebase carries the write's presses and those queued so far; presses arriving during it queue afresh.
        const rebasing = write.queued?.choice ?? write.choice, carried = write.queued?.requests ?? [];
        return { state: { writes: { ...state.writes, [projectId]: { ...write, carried, queued: null, rebasing } } }, effects: [{ type: 'rebase-platform', projectId, choice: rebasing }] };
      }
      return failWrite(state, projectId, write, event);
    }
    case 'rebase-settled': {
      if (!write?.rebasing) return { state, effects: [] };
      // Refused: the presses queued before and during the rebase learn they were not saved; the write's own get its error.
      if (event.error) return failWrite(state, projectId, { ...write, queued: { requests: [...write.carried, ...(write.queued?.requests ?? [])] } }, event);
      const done = [...settle(write.requests, write.rebasing), ...settle(write.carried, write.rebasing)], queued = write.queued;
      // A newer choice pressed during the rebase is written next, never reported as saved by the older rebase.
      if (queued && queued.choice !== write.rebasing) {
        if (context.projectExists === false) return { state: { writes: without(state.writes, projectId) }, effects: [...done, ...settle(queued.requests, false)] };
        const next = startWrite(state, projectId, queued.choice, queued.requests);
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
export const createPlatformOrder = (layout = { sections: [] }) =>
  ({ layout, confirmed: [], pending: 0, sequence: 0, epoch: 0, deferred: null, receipts: [], queue: [], inFlight: null });
const sameSlots = (a, b) => a.length === b.length && a.every((slot, index) => slot === b[index]);
const plainLayout = layout => without(without(layout, 'platformOrder'), 'platformOrders');
function accept(state, saved) {
  const layout = { ...plainLayout(state.layout), revision: saved.revision, ...(state.pending ? {} : { platformSlots: [...saved.platformSlots] }) };
  return { state: { ...state, epoch: state.epoch + 1, layout, confirmed: [...saved.platformSlots] }, effects: [{ type: 'organization-revision', revision: saved.revision }] };
}
const writeNext = state => {
  if (state.inFlight || !state.queue.length) return { state, effects: [] };
  const [head, ...queue] = state.queue;
  return { state: { ...state, queue, inFlight: { ...head, phase: 'write' } }, effects: [{ type: 'write-order', slots: head.slots, revision: state.layout.revision, sequence: head.sequence }] };
};
const showConfirmed = state => ({ ...state, layout: { ...state.layout, platformSlots: [...state.confirmed] } });
function finish(state) {
  let next = { ...state, pending: state.pending - 1, inFlight: null }; const effects = [];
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
export function platformOrderReducer(state, event, context = {}) {
  const mapping = context.mapping ?? PLATFORM_SLOT_MAPPING;
  switch (event.type) {
    case 'order-drop': {
      const previous = platformSlotsFor(state.layout, mapping), slots = [...event.slots];
      if (sameSlots(slots, previous)) return { state, effects: [{ type: 'sync-order' }] };
      const sequence = state.sequence + 1;
      const next = { ...state, confirmed: state.pending ? state.confirmed : previous, sequence, epoch: state.epoch + 1,
        layout: { ...state.layout, platformSlots: slots }, pending: state.pending + 1, queue: [...state.queue, { slots, sequence }] };
      const queued = writeNext(next);
      return { state: queued.state, effects: [{ type: 'sync-order' }, ...queued.effects] };
    }
    case 'order-write-acked': {
      if (state.inFlight?.phase !== 'write') return { state, effects: [] };
      const revision = event.saved.revision;
      let receipts = state.receipts.includes(revision) ? state.receipts : [...state.receipts, revision];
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
      const effects = []; let next = state;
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
      const incoming = event.layout ?? { sections: [] };
      if (!state.pending && event.epoch === state.epoch) return { state: { ...state, layout: incoming }, effects: [] };
      const revision = state.layout.revision;
      const layout = { ...plainLayout(incoming), platformSlots: platformSlotsFor(state.layout, mapping), revision };
      return { state: { ...state, layout }, effects: [{ type: 'organization-revision', revision }] };
    }
    default: return { state, effects: [] };
  }
}
