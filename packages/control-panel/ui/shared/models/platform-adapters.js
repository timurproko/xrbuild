// Effect adapters for the platform reducers (platform-state.js): selection (presses, surface switches, Run pins), saves
// (one write per project, queued presses, 409 rebases) and the shared slot order. Every decision is the reducers'; an
// adapter only feeds events, performs the effects they return through the page's `io`, and feeds each completion back
// bound to the write or order generation that started it, so a late answer never settles a newer write.
import {
  SURFACE_KEY, createPlatformOrder, createPlatformSaves, createPlatformSelection,
  platformOrderReducer, platformSaveReducer, platformSelectionReducer,
  projectSurface as surfaceShown, slotChoice as storedSlotChoice,
} from './platform-state.js';

/**
 * io: storage {get,set}; slot(id): the saved shared slot, or null; mapping(); project(id); facts(project); run(); jobs();
 * render(projectId, animate); preview(project, choice); snapshot(project) -> base; restore(base);
 * present(project, choice): shows a platform without saving it; writeChoice(projectId, surface, choice) and
 * rebaseChoice(projectId, surface, choice) (each resolves after the projects reload);
 * failure(error) -> { status?, needsConfirm?, fields? }; reloadProjects(); fieldErrors(fields); refreshPackageSetup(id);
 * layout() / setLayout(layout); syncOrder(); organizationRevision(revision); toast(toast);
 * writeOrder({ slots, revision }) and readOrder() (promises of the saved order).
 */
export function createPlatformAdapters(io) {
  let selection = createPlatformSelection(), saves = createPlatformSaves(), order = createPlatformOrder(), ids = 0;
  const requests = new Map(), bases = new Map(), idle = new Map(), writeGenerations = new Map();
  let orderGeneration = 0;
  const nextRequest = () => ++ids;

  /** The stored keys the selection decisions read for a project, as a snapshot. */
  const storageOf = (p) => Object.fromEntries([SURFACE_KEY, `panel.surface.${p.id}`].map(key => [key, io.storage.get(key)]));
  /** The slot a press chose while it saves, else the saved one. */
  const pressedSlots = new Map();
  const slotOf = (id) => pressedSlots.has(id) ? pressedSlots.get(id) : io.slot(id);
  const runPin = (id) => selection.pins[id] ?? null;
  const pinContext = () => ({ run: io.run(), jobs: io.jobs(),
    projects: Object.fromEntries(Object.keys(selection.pins).flatMap(id => { const p = io.project(id); return p?.manifest ? [[id, io.facts(p)]] : []; })) });

  /**
   * Feeds a selection event to its reducer and performs the effects: storage writes, renders and platform saves.
   * Resolves once the saves it started have settled; rejects with a failed save's error after its rollback ran.
   */
  async function select(event, context = {}, { animate = false } = {}) {
    const project = event.projectId ? io.project(event.projectId) : null;
    const { state: next, effects } = platformSelectionReducer(selection, event, { storage: project ? storageOf(project) : {}, slot: project ? slotOf(project.id) : null, mapping: io.mapping(), ...context });
    selection = next;
    const started = [];
    let raised = null;
    for (const effect of effects) {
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

  const saving = (id) => !!saves.writes[id];
  /** Resolves once no platform save of the project is pending (a choice just made, and any queued after it). */
  async function settled(id) {
    while (saving(id)) {
      if (!idle.has(id)) { let resolve; const promise = new Promise((done) => { resolve = done; }); idle.set(id, { promise, resolve }); }
      await idle.get(id).promise;
    }
  }
  /** Feeds a save event to its reducer and performs the effects; IO completions come back as generation-bound events. */
  async function save(event, context = {}) {
    const id = event.projectId;
    const { state: next, effects } = platformSaveReducer(saves, event, context);
    saves = next;
    try {
      for (const effect of effects) await saveEffect(effect, effects);
    } finally {
      // Once nothing saves, the slot is whatever is saved, also when another page changes it later.
      if (!saving(id)) pressedSlots.delete(id);
      if (!saving(id) && idle.has(id)) { idle.get(id).resolve(); idle.delete(id); }
    }
  }
  const failureOf = (projectId, error) => ({ projectId, error, ...io.failure(error) });
  /** Starts one IO operation of a write; its answer is fed back only while that write is still the project's current. */
  function perform(projectId, operation, written, failed) {
    const generation = (writeGenerations.get(projectId) ?? 0) + 1;
    writeGenerations.set(projectId, generation);
    const current = () => writeGenerations.get(projectId) === generation;
    void operation().then(
      () => current() ? save(written, { projectExists: !!io.project(projectId) }) : undefined,
      (error) => current() ? save({ ...failureOf(projectId, error), type: failed }) : undefined);
  }
  async function saveEffect(effect, effects) {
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
  function reorder(event) {
    const { state: next, effects } = platformOrderReducer({ ...order, layout: io.layout() }, event, { mapping: io.mapping() });
    order = next; io.setLayout(next.layout);
    for (const effect of effects) {
      if (effect.type === 'sync-order') io.syncOrder();
      else if (effect.type === 'organization-revision') io.organizationRevision(effect.revision);
      else if (effect.type === 'toast') io.toast(effect.toast);
      else if (effect.type === 'write-order') {
        const generation = ++orderGeneration, current = () => orderGeneration === generation;
        void io.writeOrder({ slots: effect.slots, revision: effect.revision }).then(
          saved => current() && reorder({ type: 'order-write-acked', saved }),
          error => current() && reorder({ type: 'order-write-failed', error: { message: error?.message } }));
      } else if (effect.type === 'read-order') {
        // A stale/failed write recovers the actual saved order; offline keeps the last confirmed one.
        const generation = orderGeneration, current = () => orderGeneration === generation;
        void io.readOrder().then(saved => current() && reorder({ type: 'order-read-settled', saved }), () => current() && reorder({ type: 'order-read-settled', saved: null }));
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
    switchSurface: (p, surface) => select({ type: 'surface-switch', projectId: p.id, surface }, { project: io.facts(p) }, { animate: true }),
    /**
     * A Run press: from Build or Publish a pin keeps the tab for the length of the run. `start` runs once every platform
     * save of the app has landed; the pin is then released unless the run holds it, also when a save or the start failed.
     */
    async runPress(p, start) {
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
