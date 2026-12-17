// The console's Debug tab: the running app's live Debug widgets on any page, from the Debug module's card library.
// While an app runs it is the target, whatever page is open or app is selected. With nothing running the Apps page shows
// the selected app's (other pages say how to see Debug). The app's layouts and its in-app overlay switch are chosen in its
// lower Settings, Debug (setLayouts, setOverlay): what a run launches with, applied live to a running app through
// /api/debug/overlay. Both are the app's saved Run settings (its layouts are Run values, the switch is this computer's);
// while the app runs, a change reaches that run only.
import { createRunSettings, runGroupValues } from './run-settings-state.js';
import { toast } from './toast.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
/** Whether a project is built for a WebXR headset (manifest `target`; unset = the host): it has no host debug channel. */
const isHeadset = (m) => m?.target === 'webxr';
const projectUrl = (id) => `/api/projects/${id.split('/').map(encodeURIComponent).join('/')}`;
export const DEBUG_IDLE_TEXT = 'No debug yet.';

/** Layouts shown together: their cards in library order, each with an id of its own and its layout's camera. */
export function composeLayouts(layouts) {
  if (layouts.length < 2) return layouts[0] ?? null;
  return { cards: layouts.flatMap(layout => layout.cards.map(card => {
    const widget = typeof card === 'string' ? { id: card, topic: card } : card;
    return { ...widget, id: `${layout.id}.${widget.id}`, ...(widget.topic === 'core.cameras' && !widget.camera && layout.camera ? { camera: layout.camera } : {}) };
  })) };
}

/**
 * `elements`: the tab's nodes (box, profile, empty, card, none, warn, note). `origin`: the panel. Pages may configure
 * `selected()` (Apps: the selected app, shown while nothing runs), `project(id)` (a project they already hold) and `settings`
 * (the Run settings they already hold; run-settings-state.js), `startTimeline(p)` (a Run with the hand timeline) and `blocker(p)`
 * (why Start is disabled now, or null; that Run is disabled for the same reason).
 */
export function createConsoleDebug({ origin, elements }) {
  const { box, profile, empty, card, none, warn, note, timeline } = elements;
  const view = { status: null, cards: null, client: null, presetsModule: null, presets: null, library: null, mounted: null, key: '', loading: null, loaded: false };
  const projects = new Map(), fetching = new Set();
  /** What was chosen for the current run: its layouts and switch, gone with it. */
  let runChoice = null;
  let run = null, hooks = {}, overlayWrites = Promise.resolve(), startingTimeline = false;
  const api = async (route, init) => {
    const response = await fetch(new URL(route, origin), { cache: 'no-store', ...init });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) { const error = new Error(data.error ?? `HTTP ${response.status}`); error.status = response.status; error.reason = data.details?.reason; throw error; }
    return data;
  };

  /** Loads (or reloads after a plugin change) the Debug module's status, cards, client and profiles. */
  async function load() {
    view.loading ??= (async () => {
      const status = await api('/api/debug').catch(() => ({ available: false }));
      if (status.available) {
        const [cards, client, presets, store] = await Promise.all([import(status.cards), import(status.client), import(status.presets), api('/api/debug/presets')]);
        view.cards ??= await cards.loadCards(status.charts);
        view.client ??= client.createDebugClient();
        view.client.setPlugins((await api('/api/debug/topics')).plugins);
        view.presetsModule = presets;
        view.presets = store.document; view.library = store;
      } else {
        view.mounted?.dispose(); view.mounted = null; view.key = '';
        view.client?.close(); view.client = null; view.presets = null;
      }
      view.status = status; view.loaded = true;
    })().finally(() => { view.loading = null; });
    await view.loading;
    render();
  }
  /** Loads once, when Debug is first needed on this page. */
  const ensure = () => view.loaded || view.loading ? view.loading ?? Promise.resolve() : load().catch(() => {});

  const own = createRunSettings({ request: (method, route, body) => api(route, { method, ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) }),
    route: projectUrl, changed: () => render() });
  const settings = () => hooks.settings ?? own;
  /** The app's Debug choice: its layout ids (undefined: never chosen) and whether the overlay shows in the app. */
  function choiceOf(p) {
    if (runChoice && runChoice.projectId === p.id && runChoice.startedMs === run?.startedMs) return runChoice;
    const saved = settings().view(p.id);
    if (!saved && !settings().problem(p.id)) void settings().ensure(p.id).catch(() => {});
    // A running app shows what it was started with, whatever is saved meanwhile; without the overlay only the widgets here follow.
    if (active() && run.projectId === p.id && Array.isArray(run.debugLayoutIds)) return { layoutIds: run.debugLayoutIds.length ? run.debugLayoutIds : saved?.values?.debug?.layoutIds, on: !!run.debugLayoutIds.length };
    return { layoutIds: saved?.values?.debug?.layoutIds, on: !!saved?.debugOverlayEnabled };
  }
  /** The layouts an app's Debug tab shows, in library order: the chosen ones that still exist, else the library's first. */
  function layoutsOf(p) {
    const { layoutIds } = choiceOf(p), doc = view.presets, chosen = doc.presets.filter(x => layoutIds?.includes(x.id));
    const first = chosen.length || layoutIds && !layoutIds.length ? null : view.presetsModule.resolveAppPreset(doc, '').preset;
    return { shown: first ? [first] : chosen, missing: !!layoutIds?.length && chosen.length < layoutIds.length };
  }
  /** The app's Debug on any platform, { id, preset } of what its overlay draws ('none': nothing); null without the module. */
  function profileOf(p) {
    if (!p || !view.status?.available || !view.presets || !view.presetsModule) return null;
    const { on, layoutIds } = choiceOf(p), chosen = on ? view.presets.presets.filter(x => layoutIds?.includes(x.id)) : [];
    return chosen.length ? { id: chosen[0].id, preset: composeLayouts(chosen) } : { id: 'none', preset: null };
  }
  /** The Debug a run or package carries: none on Browser (WebXR), which has no host debug channel. */
  const resolved = (p) => (p && !isHeadset(p.manifest) ? profileOf(p) : null);
  const active = () => !!run && run.phase !== 'idle' && !!run.projectId;
  /** The running app's project, from the page or fetched once; null until it arrives. */
  function runningProject() {
    const id = run.projectId, known = hooks.project?.(id) ?? projects.get(id);
    if (known) return known;
    if (!fetching.has(id)) {
      fetching.add(id);
      void api(projectUrl(id)).then(p => { projects.set(id, p); render(); }).catch(() => {}).finally(() => fetching.delete(id));
    }
    return null;
  }
  /** What the tab shows: the running app, else (Apps) the selected app. */
  const target = () => (active() ? runningProject() : hooks.selected?.() ?? null);

  function renderTimeline(p) {
    if (!timeline) return;
    const capture = p && run?.handTimeline?.projectId === p.id ? run.handTimeline : null;
    const canStart = !!hooks.startTimeline && !active() && !!p?.manifest && !isHeadset(p.manifest);
    timeline.hidden = !view.status?.available || (!canStart && !capture);
    if (timeline.hidden) return;
    const number = n => Number.isFinite(n) ? n.toFixed(1) : '–';
    const pair = stat => `${number(stat?.p50)} / ${number(stat?.p95)} ms`;
    const summary = capture?.summary;
    const phaseText = { capturing: 'Capturing for up to 60 seconds. Stop the app to finish sooner.', unavailable: 'No completed trace. The capture was interrupted or export was unavailable.' };
    const status = summary ? `<p>Raw ${number(summary.rates.raw.hz)} · admitted ${number(summary.rates.admit.hz)} · draw ${number(summary.rates.draw.hz)} · Present ${number(summary.rates.present.hz)} Hz</p><p>P50 / p95 gaps: raw ${pair(summary.rates.raw.gapMs)} · draw ${pair(summary.rates.draw.gapMs)} · Present ${pair(summary.rates.present.gapMs)}.</p><p>Observation age at draw return: ${pair(summary.agesMs.observationAtDrawReturn)} (${summary.agesMs.observationAtDrawReturn.count} joins). Dropped records: ${Object.values(summary.drops).reduce((a, b) => a + b, 0)}${summary.pageTailUnknown ? ' plus an unknown page tail' : ''}. Draw-to-paint correlation unavailable.</p>`
      : capture ? `<p>${phaseText[capture.phase] ?? ''}</p>` : '';
    const download = capture?.phase === 'ready' ? `<a class="small" href="${esc(projectUrl(p.id))}/hand-timeline/${encodeURIComponent(capture.id)}" download>Download timeline</a>` : '';
    // The same reason that keeps Start disabled (an unavailable screen, for one) keeps this Run disabled too.
    const blocker = canStart ? hooks.blocker?.(p) ?? null : null;
    const launch = canStart ? `<button type="button" class="small" data-hand-timeline-run ${startingTimeline || blocker ? 'disabled' : ''}${blocker ? ` data-tooltip="${esc(blocker)}" title="${esc(blocker)}"` : ''}>Run with hand timeline</button>` : '';
    const markup = `<h2>Hand timeline</h2>${status}<div>${launch} ${download}</div>`;
    if (timeline.dataset.markup !== markup) { timeline.innerHTML = markup; timeline.dataset.markup = markup; }
  }
  timeline?.addEventListener('click', async event => {
    const button = event.target.closest('[data-hand-timeline-run]'), p = target();
    if (!button || !p || active() || startingTimeline || !hooks.startTimeline || isHeadset(p.manifest) || hooks.blocker?.(p)) return;
    startingTimeline = true;
    renderTimeline(p);
    try { await hooks.startTimeline(p); }
    catch (error) { toast({ title: 'Hand timeline', message: error.message, tone: 'warn' }); }
    finally { startingTimeline = false; render(); }
  });

  /** Paints the tab. Returns whether a target app's Debug is shown (profile, widgets or a reason). */
  function render() {
    const p = target(), running = !!p && active() && run.projectId === p.id;
    // Every app shows its Debug profile; the live widgets need a running Desktop app (Browser has no channel). They
    // follow the profile whether the in-app overlay is on or off.
    const chosen = profileOf(p), browser = !!chosen && isHeadset(p.manifest);
    const preset = chosen && !browser ? composeLayouts(layoutsOf(p).shown) : null;
    const live = !!preset && running;
    view.client?.connect(live && run.phase === 'running' && run.channelUrl ? run.channelUrl : null);
    view.client?.setPaused?.(!!run?.paused);
    // Layouts are chosen in the app's Settings > Debug; the console shows their widgets only.
    if (profile.dataset.markup !== '') { profile.replaceChildren(); profile.dataset.markup = ''; }
    const key = live ? JSON.stringify([p.id, preset.cards, preset.camera]) : '';
    if (key !== view.key || live !== !!view.mounted) {
      view.mounted?.dispose(); view.mounted = null; box.replaceChildren(); view.key = key;
      if (live) view.mounted = view.cards.mountCards(box, preset.cards, { client: view.client, cameraSettings: preset.camera });
    }
    empty.hidden = !chosen || (live && !!preset.cards.length);
    empty.textContent = !chosen ? '' : !running ? DEBUG_IDLE_TEXT : browser ? 'Debug widgets show while the app runs on Desktop.'
      : !preset?.cards.length ? 'No widgets added.' : '';
    const shown = !!chosen;
    card.hidden = !shown && (!warn || warn.hidden) && (!note || note.hidden);
    renderTimeline(p);
    none.hidden = !card.hidden || (!!timeline && !timeline.hidden);
    none.textContent = view.loaded && !view.status?.available ? 'Debug is not available.' : DEBUG_IDLE_TEXT;
    return shown;
  }

  /** A profile change for the running app updates its live overlay too (the run keeps the profile it started with). */
  function syncOverlay(p, refused = () => {}) {
    if (run?.phase !== 'running' || run.projectId !== p.id || !run.channelUrl) return;
    const { on, layoutIds } = choiceOf(p), body = { projectId: p.id, channelUrl: run.channelUrl, startedMs: run.startedMs, layoutIds: on && !isHeadset(p.manifest) ? [...layoutIds ?? []] : [] };
    overlayWrites = overlayWrites.then(() => api('/api/debug/overlay', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).catch(error => {
      // The run ended meanwhile: nothing to say. Too many cards is a reason to show; the run keeps its last overlay.
      refused();
      if (error.status !== 409 || error.reason) toast({ id: 'live-debug-overlay', title: 'Debug', message: `Could not update the running Debug overlay: ${error.message}`, tone: 'warn' });
    });
  }
  /** Saves a Debug choice of an app that does not run; while it runs the choice is that run's alone. */
  function change(p, next) {
    if (active() && run.projectId === p.id) {
      const before = runChoice;
      runChoice = { ...choiceOf(p), ...next, projectId: p.id, startedMs: run.startedMs };
      const chosen = runChoice;
      render(); syncOverlay(p, () => { if (runChoice === chosen) { runChoice = before; render(); hooks.changed?.(p); } }); hooks.changed?.(p);
      return;
    }
    const failed = (error) => toast({ id: 'debug-choice', title: 'Not saved', message: error.message, tone: 'err' });
    if (next.layoutIds) void settings().edit(p.id, (saved) => runGroupValues(saved.values, 'debug', { layoutIds: next.layoutIds })).catch(failed);
    if (next.on !== undefined) void settings().overlay(p.id, next.on).catch(failed);
    render(); hooks.changed?.(p);
  }
  /**
   * The built-in layouts shown before anything was saved in Debug have no lasting ids: the first app choice stores them, and
   * the choice names the stored ones.
   */
  function withStored(ids, then) {
    if (view.library?.stored !== false) { then(ids); return; }
    const { revision } = view.library;
    return api('/api/debug/presets/initialize', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ revision }) }).then(store => {
      view.presets = store.document; view.library = store; then(ids.map(id => store.ids?.[id] ?? id));
    }).catch(async error => {
      if (error.status === 409) await load().catch(() => {});
      toast({ id: 'debug-choice', title: 'Not saved', message: error.message, tone: 'err' });
    });
  }
  /** The app's chosen layouts that still exist, in library order: a deleted one is silently not there. */
  function selectionOf(p) {
    const { layoutIds } = choiceOf(p);
    return (view.presets?.presets ?? []).filter(x => layoutIds?.includes(x.id)).map(x => x.id);
  }

  return {
    load, ensure, render, profileOf, resolved,
    /** The Debug library's layouts, in its order, once loaded. */
    layouts: () => (view.presets?.presets ?? []).map(x => ({ id: x.id, name: x.name })),
    /** The app's chosen layouts that exist, in library order. */
    selection: selectionOf,
    /** Chooses the app's layouts (in a run: that run's only). Emptying them turns the saved overlay Off (the panel does). */
    setLayouts(p, ids) {
      const known = new Set((view.presets?.presets ?? []).map(x => x.id)), next = [...new Set(ids)].filter(id => known.has(id));
      return withStored(next, stored => change(p, { layoutIds: stored, ...(stored.length ? {} : { on: undefined }) }));
    },
    /** The run state from the page's or the console's own events. */
    setRun(next) { run = next; if (next?.phase === 'idle' || runChoice && runChoice.startedMs !== next?.startedMs) runChoice = null; if (next?.phase === 'idle') projects.clear(); render(); },
    /** The Run settings of an app (or of every app) changed; a page that holds them itself reads them itself. */
    settingsChanged(projectId) { if (hooks.settings) return; if (!projectId) void own.reloadAll(); else if (own.view(projectId)) void own.reload(projectId).catch(() => {}); },
    configure(next) { hooks = { ...hooks, ...next }; render(); },
    get available() { return !!view.status?.available; },
    get loaded() { return view.loaded; },
    /** Whether the app's runs draw the Debug overlay inside the app: on, with layouts chosen (the widgets here show either way). */
    overlayOn: (p) => !!choiceOf(p).on && selectionOf(p).length > 0,
    /** Turns the app's in-app overlay on or off. With no layout chosen it stays Off: nothing is chosen for it. */
    setOverlay(p, on) {
      if (on && !selectionOf(p).length) { render(); hooks.changed?.(p); return; }
      change(p, { on });
    },
  };
}
