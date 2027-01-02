// Browser host for published, owner-scoped panel contributions. No feature IDs here.
import { iconSvg, recordingCounter } from '../../design-system/design-system.js';
import { mountNameEditor } from '../shell/name-editor.js';
import { confirmPanelAction } from './panel-extension-confirm.js';
import { toast } from '../../design-system/enhancers/toast.js';
import { runControlTarget, setRunControlTarget } from '../../design-system/run-control-target.ts';
import { isPanelUnavailable } from '../../shared/models/panel-availability.ts';
import { ExtensionGap, extensionAnswered, extensionFailed, extensionResponseError } from '../../shared/extension-availability.js';
import { pollPanel } from '../../services/panel-poll.js';
import { syncRunStatusTooltip } from '../shell/run-status.js';
import { panelRestarting } from '../shell/panel-away.js';

/*
 * What each extension last put on screen: its console tabs, and its run controls as they were drawn. A page that a panel
 * restart reloads draws them from this before the new panel names its extensions, so the status bar and the run control
 * look as they did: a remembered tab stands in disabled, a remembered run control as a disabled copy of its drawing. The
 * extension's own mount takes their place, and an answer that no longer names the extension takes them away.
 */
const MEMORY = 'panel.lastExtensions';

export function mountPanelExtensions(doc, drawer, origin) {
  // Design is a local-only preview: no live owner discovery, activation or requests.
  if (/^\/(?:design|design-system)(?:\/|$)/.test(doc.defaultView?.location?.pathname ?? '')) return { ready: async () => {}, dispose() {} };
  const sheet = doc.createElement('link'); sheet.rel = 'stylesheet'; sheet.href = new URL('/features/console/panel-extensions.css', origin).href; doc.head.append(sheet);
  const win = doc.defaultView, owners = new Map(), standing = new Map();
  let disposed = false, loading = null, unreachable = false, restartFailed = false;
  const sessionClosed = () => !!doc.xrbSessionClosed || !!doc.xrbPanelRestarting;
  const quietNotice = Object.freeze({ close() {} });
  const rootAbort = new AbortController();
  /**
   * What a run contribution asks the status to show. `{ recordingMs }` is a recording's red counter (00:46, and 1:00:00 from
   * an hour on), read out as Recording and the time; `{ saving: true }` is the red Saving that follows a recording or a
   * photo; `{ text, tone }` is any other caption.
   */
  const runStatusOverride = value => {
    if (value === null) return null;
    if (Number.isFinite(value?.recordingMs) && value.recordingMs >= 0) { const text = recordingCounter(value.recordingMs); return { text, label: `Recording ${text}`, tone: 'recording' }; }
    if (value?.saving === true) return { text: 'Saving', tone: 'recording' };
    if (!value || typeof value.text !== 'string' || value.text.length > 100) throw new Error('Invalid run status');
    return { text: value.text, tone: value.tone };
  };
  /** `shown()` says whether the owner's run controls show now; 'ds-console-tab-shown' asks again. `behind`: follow the controls other owners put in the run bar (the camera follows Record), not Pause. */
  function runControl(mount, ownerSignal, shown, behind = false, drawn = null) {
    const slots = new Map();
    let frozen = false;
    const disabled = new WeakMap();
    const applyFrozen = element => {
      element.inert = frozen;
      for (const control of element.querySelectorAll('button, input, select, textarea')) {
        if (frozen) {
          if (!disabled.has(control)) disabled.set(control, { disabled: control.disabled, tooltip: control.getAttribute('data-tooltip') });
          control.disabled = true; control.setAttribute('data-tooltip', 'Refreshing');
        } else if (disabled.has(control)) {
          const previous = disabled.get(control); control.disabled = previous.disabled;
          if (previous.tooltip === null) control.removeAttribute('data-tooltip'); else control.setAttribute('data-tooltip', previous.tooltip);
          disabled.delete(control);
        }
      }
    };
    if (drawn) {
      drawn.drawing = () => [...slots.values()].find(entry => entry.element.isConnected)?.element.innerHTML ?? '';
      drawn.setFrozen = value => { frozen = value; for (const entry of slots.values()) applyFrozen(entry.element); };
    }
    const syncShown = () => { for (const entry of slots.values()) entry.element.hidden = !shown(); };
    const terminal = text => /^(?:ready|stopped|stopping|failed|error|cleanup)\b/i.test(text);
    const scan = () => {
      if (ownerSignal.aborted) return;
      for (const host of doc.querySelectorAll('[data-panel-run-control]')) {
        const target = runControlTarget(host), current = slots.get(host);
        if (current && (!current.element.isConnected || current.target.generation !== target.generation)) { current.stop(); slots.delete(host); }
        if (slots.has(host)) continue;
        const pause = host.querySelector('[data-run-pause],.ds-run-pause'), chip = host.querySelector('.ds-run-status');
        if (!chip) continue;
        const abort = new AbortController();
        const element = doc.createElement('span'); element.className = 'ds-run-extension'; element.hidden = !shown();
        // Contributions follow Pause, or a control's own last run button where it has no Pause (Debug Tests), so their
        // order is the same in every run control.
        const own = pause ?? [...host.children].filter(child => child.matches('.ds-run-button')).at(-1);
        const after = (behind ? [...host.querySelectorAll('.ds-run-extension')].at(-1) : null) ?? own;
        if (after) after.after(element); else chip.before(element);
        let override = null, base = chip.textContent, last = base, stop = null, dead = false;
        const paint = () => {
          const blocked = !target.active || terminal(base) || chip.dataset.tone === 'err';
          if (blocked) override = null;
          const text = (override ? override.text : base).trim() || 'Ready', label = override?.label;
          if (label) {
            // Only the counter is drawn; screen readers and the tooltip get the label, which says what it counts.
            const [drawnPart, saidPart] = chip.childNodes;
            if (chip.childNodes.length !== 2 || !drawnPart.classList?.contains('ds-run-status-value') || !saidPart.classList?.contains('ds-visually-hidden')) {
              const value = doc.createElement('span'), spoken = doc.createElement('span');
              value.className = 'ds-run-status-value'; value.setAttribute('aria-hidden', 'true'); spoken.className = 'ds-visually-hidden';
              chip.replaceChildren(value, spoken);
            }
            if (chip.children[0].textContent !== text) chip.children[0].textContent = text;
            if (chip.children[1].textContent !== label) chip.children[1].textContent = label;
            chip.dataset.runStatusLabel = label;
          } else {
            if (chip.textContent !== text) chip.textContent = text;
            delete chip.dataset.runStatusLabel;
          }
          last = chip.textContent;
          chip.classList.toggle('ds-extension-recording', !!override && override.tone === 'recording');
          chip.hidden = false; syncRunStatusTooltip(chip);
        };
        const observer = new win.MutationObserver(() => {
          if (dead) return;
          if (chip.textContent !== last) base = chip.textContent;
          // A real terminal status also fences callbacks if an older header writer lacks identity metadata.
          if (target.active && (terminal(base) || chip.dataset.tone === 'err')) { setRunControlTarget(host, target.id, false); return; }
          paint();
        });
        observer.observe(chip, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['data-tone', 'data-run-status-detail'] });
        const setStatus = value => {
          if (dead || abort.signal.aborted || ownerSignal.aborted || runControlTarget(host).generation !== target.generation) return;
          const next = runStatusOverride(value);
          // Read synchronous core writes before the observer's microtask; a late callback cannot erase Stop/error.
          if (chip.textContent !== last) base = chip.textContent;
          if (target.active && (terminal(base) || chip.dataset.tone === 'err')) { setRunControlTarget(host, target.id, false); return; }
          override = next; paint();
        };
        const entry = { element, target, stop() {
          if (dead) return;
          dead = true; abort.abort(); observer.disconnect();
          if (chip.textContent !== last) base = chip.textContent;
          stop?.(); element.remove(); override = null; chip.textContent = base.trim() || 'Ready'; delete chip.dataset.runStatusLabel; chip.hidden = false; chip.classList.remove('ds-extension-recording'); syncRunStatusTooltip(chip);
        } };
        slots.set(host, entry); paint();
        Promise.resolve().then(() => dead ? undefined : mount({ element, setStatus, signal: abort.signal, target })).then(cleanup => {
          if (dead) cleanup?.(); else stop = cleanup;
          applyFrozen(element);
        }).catch(error => { if (!abort.signal.aborted) console.warn('Panel run contribution unavailable', error); });
      }
      for (const [host, entry] of slots) if (!host.isConnected) { entry.stop(); slots.delete(host); }
    };
    doc.addEventListener('ds-run-control-mounted', scan); doc.addEventListener('ds-run-target-changed', scan); doc.addEventListener('ds-console-tab-shown', syncShown); scan();
    const dispose = () => {
      doc.removeEventListener('ds-run-control-mounted', scan); doc.removeEventListener('ds-run-target-changed', scan); doc.removeEventListener('ds-console-tab-shown', syncShown); ownerSignal.removeEventListener('abort', dispose);
      for (const entry of slots.values()) entry.stop(); slots.clear();
    };
    ownerSignal.addEventListener('abort', dispose, { once: true });
    return dispose;
  }
  const scoped = value => {
    const url = new URL(value, origin);
    if (url.origin !== new URL(origin).origin) throw new Error('Foreign extension asset');
    return url;
  };
  /**
   * What an extension mounts with. `prefix` names its console tabs; `api` is the route its requests go to. A tab reports
   * whether the person keeps it shown in the bar, so a contribution tied to the tab (a run bar button) can follow it.
   */
  function hostFor(key, api, prefix, abort, cleanups, behind = false, owner) {
    const tabs = [];
    // An owner's run controls belong to its console tabs: while every one of them is unticked in Panels, they hide too.
    const runControlsShown = () => !tabs.length || tabs.some(tab => tab.inBar);
    return Object.freeze({ version: 1, signal: abort.signal,
      session: Object.freeze({
        get closed() { return sessionClosed() || owner.frozen; }, get unreachable() { return unreachable; }, isUnavailable: isPanelUnavailable,
        poll(read, options = {}) {
          const stop = pollPanel(win, { ...options, read, signal: abort.signal, isClosed: () => sessionClosed() || owner.frozen }); cleanups.push(stop); return stop;
        },
      }),
      ui: Object.freeze({ iconSvg, mountNameEditor,
        notify: options => abort.signal.aborted || sessionClosed() || unreachable ? quietNotice : toast(options),
        confirm: options => confirmPanelAction(doc, options, abort.signal) }),
      consoleTabs: Object.freeze({ register(options) {
        const id = prefix + options.id;
        dropStanding(owner.key, { tab: id });
        const owned = drawer.registerTab({ ...options, id, waiting: false }), dispose = owned.dispose, drawn = { id, label: options.label, owned };
        const changed = () => doc.dispatchEvent(new win.CustomEvent('ds-console-tab-shown', { detail: { id, inBar: owned.inBar } }));
        // The owner may dispose its tab itself; its run controls then stop following that tab.
        owned.dispose = () => {
          if (tabs.includes(owned)) tabs.splice(tabs.indexOf(owned), 1);
          if (owner.tabs.includes(drawn)) owner.tabs.splice(owner.tabs.indexOf(drawn), 1);
          dispose(); changed();
        };
        tabs.push(owned); owner.tabs.push(drawn); cleanups.push(() => owned.dispose()); changed();
        return owned;
      } }),
      /** The address of a file this extension's route serves, for an image the page draws. */
      assetUrl: action => scoped(api + action).href,
      runControls: Object.freeze({ register(mount) {
        dropStanding(owner.key, { controls: true });
        const drawn = { behind, drawing: () => '' };
        const stop = runControl(mount, abort.signal, runControlsShown, behind, drawn);
        owner.controls.push(drawn); cleanups.push(stop);
        return stop;
      } }),
      async request(action, { method = 'GET', body } = {}) {
        if (abort.signal.aborted || !/^[a-z][a-z0-9/-]{0,80}$/.test(action)) throw new Error('Extension retired or invalid operation');
        if (sessionClosed() || owner.frozen) throw extensionFailed(key, method, new ExtensionGap(method));
        try {
          const response = await win.fetch(scoped(api + action), { method, cache: 'no-store', signal: abort.signal, headers: body === undefined ? undefined : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
          const result = await response.json().catch(error => { if (response.ok) throw error; return {}; });
          const error = response.ok ? null : extensionResponseError(method, response.status, result);
          if (!(error instanceof ExtensionGap)) extensionAnswered(key);
          if (error) throw error;
          unreachable = false; return result;
        } catch (error) {
          const problem = extensionFailed(key, method, error);
          if (error?.name !== 'AbortError') unreachable = problem instanceof ExtensionGap;
          throw problem;
        }
      },
    });
  }
  async function activate(item) {
    if (item.version !== 1 || typeof item.key !== 'string' || !item.key.match(/^(bundled|workspace):[a-z0-9-]+$/)) throw new Error('Unsupported panel extension descriptor');
    const abort = new AbortController(), cleanups = [], owner = { key: item.key, tabs: [], controls: [], frozen: false };
    const retire = () => { abort.abort(); for (const cleanup of cleanups.splice(0).reverse()) cleanup(); };
    try {
      for (const style of item.styles ?? []) {
        const link = doc.createElement('link'); link.rel = 'stylesheet'; link.href = scoped(style).href; doc.head.append(link); cleanups.push(() => link.remove());
      }
      let stop;
      if (item.key === 'bundled:hand-recorder') {
        // The Recorder's drawer, viewers and capture slot are core's React module, which reads photos and takes through two hosts.
        const { default: recordings } = await import('../recordings/recordings.tsx');
        if (disposed || abort.signal.aborted) { retire(); return; }
        stop = await recordings.mount({ photos: hostFor('core:screenshots', '/api/screenshots/', '', abort, cleanups, true, owner), hands: hostFor(item.key, item.api, 'plugin-' + item.key.replace(':', '-') + '-', abort, cleanups, false, owner) });
      } else {
        const module = await import(scoped(item.entry).href);
        if (disposed || abort.signal.aborted) { retire(); return; }
        const extension = module.default ?? module;
        if (extension.version !== 1 || typeof extension.mount !== 'function') throw new Error('Unsupported panel browser extension');
        stop = await extension.mount(hostFor(item.key, item.api, 'plugin-' + item.key.replace(':', '-') + '-', abort, cleanups, false, owner));
      }
      if (typeof stop === 'function') cleanups.push(stop);
      if (disposed || abort.signal.aborted) { retire(); return; }
      owners.set(item.key, { identity: JSON.stringify(item), retire, drawn: owner });
    } catch (error) { retire(); throw error; }
    finally { dropStanding(item.key); }
  }
  function readMemory() {
    try { const memory = JSON.parse(win.localStorage.getItem(MEMORY) ?? 'null'); return memory && typeof memory === 'object' ? memory : {}; } catch { return {}; }
  }
  let memory = readMemory();
  /** Keeps what the live extensions draw now. A run control this page does not show keeps the drawing another page saw. */
  function remember() {
    const next = {};
    for (const [key, { drawn }] of owners) next[key] = {
      tabs: drawn.tabs.map(({ id, label }) => ({ id, label })),
      controls: drawn.controls.map((control, at) => ({ behind: control.behind, html: control.drawing() || (memory[key]?.controls?.[at]?.html ?? '') })),
    };
    const text = JSON.stringify(next);
    if (text === JSON.stringify(memory)) return;
    memory = next;
    try { win.localStorage.setItem(MEMORY, text); } catch { /* A page that cannot store it draws its extensions when they load. */ }
  }
  /** Draws an extension's remembered contributions until its own mount replaces them (see MEMORY). */
  function drawStanding(key, { tabs = [], controls = [] } = {}) {
    const entry = { tabs: new Map(), controls: new AbortController() };
    standing.set(key, entry);
    for (const { id, label } of Array.isArray(tabs) ? tabs : []) {
      try {
        const owned = drawer.registerTab({ id, label, waiting: true });
        owned.body.textContent = 'Refreshing';
        entry.tabs.set(id, owned);
      }
      catch (error) { console.warn('Remembered console tab unavailable', error); }
    }
    const shown = () => !entry.tabs.size || [...entry.tabs.values()].some(tab => tab.inBar);
    for (const { html, behind } of Array.isArray(controls) ? controls : []) {
      if (typeof html !== 'string' || !html) continue;
      runControl(({ element }) => {
        element.innerHTML = html;
        element.inert = true;
        for (const control of element.querySelectorAll('button, input, select, textarea')) control.disabled = true;
      }, entry.controls.signal, shown, !!behind);
    }
  }
  /** Takes away an extension's remembered contributions: all of them, or the one tab or the run controls its mount replaces. */
  function dropStanding(key, { tab = null, controls = false } = {}) {
    const entry = standing.get(key);
    if (!entry) return;
    if (tab === null && !controls) { standing.delete(key); entry.controls.abort(); for (const owned of entry.tabs.values()) owned.dispose(); return; }
    if (controls) entry.controls.abort();
    if (tab !== null) { const owned = entry.tabs.get(tab); if (owned) { owned.body.replaceChildren(); owned.dispose({ replaced: true }); } entry.tabs.delete(tab); }
  }
  async function readExtensions() {
    try {
      const response = await win.fetch(new URL('/api/panel-extensions', origin), { signal: rootAbort.signal, cache: 'no-store' });
      const value = await response.json().catch(error => { if (response.ok) throw error; return {}; });
      if (!response.ok) { const error = new Error(value.error || 'Panel extensions unavailable'); error.status = response.status; throw error; }
      unreachable = false;
      if (value.version !== 1 || !Array.isArray(value.extensions) || value.extensions.length > 32) throw new Error('Unsupported extension host');
      const updateRestartPending = value.updateRestartPending === true && !restartFailed;
      for (const [key, owner] of owners) {
        const matching = value.extensions.some(item => item.key === key && JSON.stringify(item) === owner.identity);
        const frozen = !matching && updateRestartPending;
        if (!matching && !frozen) { owner.retire(); owners.delete(key); continue; }
        if (owner.drawn.frozen !== frozen) {
          owner.drawn.frozen = frozen;
          for (const tab of owner.drawn.tabs) { tab.owned.setWaiting(frozen); tab.owned.body.inert = frozen; tab.owned.toolbar.inert = frozen; tab.owned.center.inert = frozen; tab.owned.strip.inert = frozen; }
          for (const control of owner.drawn.controls) control.setFrozen(frozen);
        }
      }
      for (const item of value.extensions) if (!owners.has(item.key)) {
        try { await activate(item); }
        catch (error) { if (!disposed) console.warn('Panel extension unavailable', error); }
      }
      // The panel no longer serves these: a restart removed or turned off their plugins.
      for (const key of [...standing.keys()]) if (!updateRestartPending || value.extensions.some(item => item.key === key)) dropStanding(key);
      if (!disposed && ![...owners.values()].some(owner => owner.drawn.frozen) && !(updateRestartPending && standing.size)) remember();
    } catch (error) { if (error?.name !== 'AbortError') unreachable = isPanelUnavailable(error); throw error; }
  }
  const refresh = () => {
    if (disposed || sessionClosed()) return Promise.resolve();
    return loading ??= readExtensions().finally(() => { loading = null; });
  };
  const report = error => { if (!disposed && !isPanelUnavailable(error)) console.warn('Panel extensions unavailable', error); };
  const onPlugins = () => void refresh().catch(report);
  const stream = event => event.detail?.addEventListener?.('plugins-changed', onPlugins, { signal: rootAbort.signal });
  doc.addEventListener('ds-events', stream);
  const onUpdateRestart = event => {
    restartFailed = event.detail?.phase === 'failed';
    if (restartFailed) void refresh().catch(report);
  };
  doc.addEventListener('ds-update-restart', onUpdateRestart);
  const stopJobs = drawer.onJob(job => { if (job.kind === 'update' && job.state === 'running') restartFailed = false; });
  if (panelRestarting(doc)) for (const [key, last] of Object.entries(memory)) drawStanding(key, last);
  const first = refresh();
  const stopRefresh = pollPanel(win, { read: refresh, signal: rootAbort.signal, isClosed: sessionClosed, interval: 3000, onError: report });
  return {
    async ready({ afterRestart = false } = {}) {
      if (afterRestart) {
        // A poll still in flight may have read the departing worker, so don't accept it as the refresh.
        await loading?.catch(report);
        await refresh();
      } else await first.catch(report);
    },
    dispose() {
      disposed = true; sheet.remove(); rootAbort.abort(); stopRefresh(); stopJobs(); doc.removeEventListener('ds-events', stream); doc.removeEventListener('ds-update-restart', onUpdateRestart);
      for (const key of [...standing.keys()]) dropStanding(key);
      for (const owner of owners.values()) owner.retire(); owners.clear();
    },
  };
}
