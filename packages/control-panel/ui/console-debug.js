// The console's Debug tab: the running app's live Debug widgets on any page, from the Debug module's card library.
// While an app runs it is the target, whatever page is open or app is selected. With nothing running the Apps page
// offers the selected app's profile and switch (the choice its next run takes); other pages say how to see Debug.
// The profile picks the widgets shown here, which always show for the running app. Whether the app also draws the
// Debug overlay inside itself is an app setting (the Apps page's Settings card, setOverlay): what a run launches with,
// applied live to a running app through /api/debug/overlay.
import { toast } from './toast.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
/** Whether a project is built for a WebXR headset (manifest `target`; unset = the host): it has no host debug channel. */
const isHeadset = (m) => m?.target === 'webxr';
const preferenceId = (p) => p?.preferenceKey ?? p?.id;
const projectUrl = (id) => `/api/projects/${id.split('/').map(encodeURIComponent).join('/')}`;
export const DEBUG_IDLE_TEXT = 'No debug yet.';

// Each app's profile choice lives in this browser: 'none' is off, '' follows the default profile, else a profile id.
const debugPresetKey = (p) => `panel.debugPreset.${preferenceId(p)}`;
const debugLastPresetKey = (p) => `panel.debugLastPreset.${preferenceId(p)}`;
export function debugChoice(p) {
  try {
    const saved = localStorage.getItem(debugPresetKey(p));
    // Older explicit default selections left an empty remembered profile; retain that opt-in.
    return saved ?? (localStorage.getItem(debugLastPresetKey(p)) === '' ? '' : 'none');
  } catch { return 'none'; }
}
function debugProfileChoice(p) {
  const choice = debugChoice(p);
  if (choice !== 'none') return choice;
  try { const last = localStorage.getItem(debugLastPresetKey(p)); return last && last !== 'none' ? last : ''; } catch { return ''; }
}
/** The profile the widgets show while the overlay is off: remembered without turning the overlay on. */
function setProfileOnly(p, value) { try { localStorage.setItem(debugLastPresetKey(p), value); } catch { /* storage unavailable */ } }
function setDebugChoice(p, value) {
  try {
    const previous = debugChoice(p);
    if (value !== 'none') localStorage.setItem(debugLastPresetKey(p), value);
    else if (previous !== 'none') localStorage.setItem(debugLastPresetKey(p), previous);
    localStorage.setItem(debugPresetKey(p), value);
  } catch { /* storage unavailable */ }
}

/**
 * `elements`: the tab's nodes (box, profile, empty, card, none, warn, note). `origin`: the panel. Pages may configure
 * `selected()` (Apps: the selected app, shown while nothing runs) and `project(id)` (a project they already hold).
 */
export function createConsoleDebug({ origin, elements }) {
  const { box, profile, empty, card, none, warn, note, timeline } = elements;
  const view = { status: null, cards: null, client: null, presetsModule: null, presets: null, mounted: null, key: '', loading: null, loaded: false };
  const projects = new Map(), fetching = new Set();
  let run = null, hooks = {}, overlayWrites = Promise.resolve(), startingTimeline = false;
  const api = async (route, init) => {
    const response = await fetch(new URL(route, origin), { cache: 'no-store', ...init });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) { const error = new Error(data.error ?? `HTTP ${response.status}`); error.status = response.status; throw error; }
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
        view.presets = store.document;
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

  /** The app's Debug profile choice, { id, preset, fallback }, on any platform; null without the Debug module. */
  function profileOf(p) {
    if (!p || !view.status?.available || !view.presets || !view.presetsModule) return null;
    return view.presetsModule.resolveAppPreset(view.presets, debugChoice(p));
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

  /**
   * The profiles as a single-choice chip group (the editor's named list), centred in the console toolbar: exactly one is
   * checked. A deleted saved profile falls back to the default, which then says so to assistive technology.
   */
  function chips(p) {
    if (!profileOf(p)) return '';
    const doc = view.presets;
    const chosen = view.presetsModule.resolveAppPreset(doc, debugProfileChoice(p));
    // With no saved profile, the app uses the Debug page's Custom values, shown as the one checked chip.
    const listed = doc.presets.length ? doc.presets : [{ id: chosen.id, name: 'Custom' }];
    return `<span class="run-debug-controls xrb-filter-group" role="radiogroup" aria-label="Debug profile" data-no-tooltip data-project="${esc(p.id)}">${listed.map((x) => {
      const on = x.id === chosen.id;
      return `<button type="button" class="xrb-filter-chip debug-profile-chip" role="radio" data-profile="${esc(x.id)}" aria-checked="${on}" tabindex="${on ? 0 : -1}"${on && chosen.fallback ? ' aria-description="previous profile deleted"' : ''}><span class="xrb-filter-label">${esc(x.name)}</span></button>`;
    }).join('')}</span>`;
  }
  /** The checked profile id shown (for tests and pages). */
  const shownProfile = () => profile.querySelector('[aria-checked="true"]')?.dataset.profile ?? null;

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
    const launch = canStart ? `<button type="button" class="small" data-hand-timeline-run ${startingTimeline ? 'disabled' : ''}>Run with hand timeline</button>` : '';
    const markup = `<h2>Hand timeline</h2>${status}<div>${launch} ${download}</div>`;
    if (timeline.dataset.markup !== markup) { timeline.innerHTML = markup; timeline.dataset.markup = markup; }
  }
  timeline?.addEventListener('click', async event => {
    const button = event.target.closest('[data-hand-timeline-run]'), p = target();
    if (!button || !p || active() || startingTimeline || !hooks.startTimeline || isHeadset(p.manifest)) return;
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
    const preset = chosen && !browser ? view.presetsModule.resolveAppPreset(view.presets, debugProfileChoice(p)).preset ?? null : null;
    const live = !!preset && running;
    view.client?.connect(live && run.phase === 'running' && run.channelUrl ? run.channelUrl : null);
    view.client?.setPaused?.(!!run?.paused);
    const markup = chosen ? chips(p) : '';
    // Status events arrive frequently: replace the chips only when they change, and keep keyboard focus on its chip.
    if (profile.dataset.markup !== markup) {
      const focused = profile.contains(document.activeElement) ? document.activeElement.dataset.profile : null;
      profile.innerHTML = markup; profile.dataset.markup = markup;
      if (focused) profile.querySelector(`[data-profile="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
    }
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
  function syncOverlay(p) {
    if (run?.phase !== 'running' || run.projectId !== p.id || !run.channelUrl) return;
    // Custom is no preset id: the empty choice resolves to it when no profile is saved.
    const shown = resolved(p)?.id ?? 'none';
    const body = { projectId: p.id, channelUrl: run.channelUrl, startedMs: run.startedMs, preset: shown === view.presetsModule.CUSTOM ? '' : shown };
    overlayWrites = overlayWrites.then(() => api('/api/debug/overlay', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).catch(error => {
      if (error.status !== 409) toast({ id: 'live-debug-overlay', title: 'Debug', message: `Could not update the running Debug overlay: ${error.message}`, tone: 'warn' });
    });
  }
  /** Choosing a profile: the widgets here follow it; with the in-app overlay on, the next launch and a running app too. */
  function choose(id) {
    const p = target();
    if (!p || !view.presets) return;
    const value = id === view.presets.defaultPreset || id === view.presetsModule.CUSTOM ? '' : id;
    // With the overlay off the profile still changes the widgets here, without turning the overlay on.
    if (debugChoice(p) === 'none') setProfileOnly(p, value); else setDebugChoice(p, value);
    render(); syncOverlay(p); hooks.changed?.(p);
  }
  profile.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-profile]');
    if (chip && chip.getAttribute('aria-checked') !== 'true') choose(chip.dataset.profile);
  });
  // Arrow keys move between the chips (roving focus); Enter or Space chooses the focused one.
  profile.addEventListener('keydown', (e) => {
    const all = [...profile.querySelectorAll('[data-profile]')], at = all.indexOf(document.activeElement);
    if (at < 0 || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : (at + (['ArrowRight', 'ArrowDown'].includes(e.key) ? 1 : all.length - 1)) % all.length;
    all.forEach((chip, i) => { chip.tabIndex = i === next ? 0 : -1; });
    all[next].focus();
  });

  return {
    load, ensure, render, profileOf, resolved, shownProfile,
    /** The run state from the page's or the console's own events. */
    setRun(next) { run = next; if (next?.phase === 'idle') projects.clear(); render(); },
    configure(next) { hooks = { ...hooks, ...next }; render(); },
    get available() { return !!view.status?.available; },
    get loaded() { return view.loaded; },
    /** Whether the app's runs draw the Debug overlay inside the app (an app setting; the widgets here show either way). */
    overlayOn: (p) => debugChoice(p) !== 'none',
    /** Turns the app's in-app overlay on or off, with the profile shown here; a running app follows at once. */
    setOverlay(p, on) { setDebugChoice(p, on ? debugProfileChoice(p) : 'none'); render(); syncOverlay(p); hooks.changed?.(p); },
  };
}
