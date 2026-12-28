// Optional desktop setup, entered only by an explicit Rebuild action. No startup installers.
import { createRefreshFeedback } from '../../design-system/enhancers/refresh-feedback.ts';

const controllers = new WeakMap();
const installAction = step => step.state === 'missing' && ['toolchain','native-deps'].includes(step.action) ? step.action : null;
// Fixed workflow positions: status changes must never move the row the user just installed.
const stepPriority = step => step.id === 'native-deps' ? 0 : 1;
const terminal = job => ['done','failed','cancelled'].includes(job?.state);
const rowAction = step => step.id === 'native-deps' ? 'native-deps' : ['cmake','compiler','sdk'].includes(step.id) ? 'toolchain' : null;
const stateOf = step => ['ready','missing','blocked','installing','restart-required'].includes(step.state) ? step.state : 'blocked';
/**
 * The checklist as the Dependencies component draws it: the steps in their fixed order, the compiler and SDK steps merged
 * into one Build tools group whose diagnostics are listed once.
 */
export function desktopChecklistRows(status) {
  const steps = status.steps.filter(step => step.id !== 'runtime').sort((a, b) => stepPriority(a) - stepPriority(b));
  const tools = steps.filter(step => rowAction(step) === 'toolchain');
  const stepRow = step => ({ id: step.id, label: step.label, state: stateOf(step), detail: step.detail, install: installAction(step) ?? undefined });
  return steps.flatMap(step => rowAction(step) !== 'toolchain' ? [stepRow(step)] : step !== tools[0] ? [] : [{
    group: 'toolchain', id: 'toolchain', title: 'Build tools',
    installLabel: tools.some(tool => installAction(tool) === 'toolchain') ? (tools.some(tool => tool.state === 'ready') ? 'Repair' : 'Install') : undefined,
    diagnostics: [...new Set(tools.filter(tool => ['blocked','restart-required'].includes(tool.state)).map(tool => tool.detail))],
    steps: tools.map(stepRow),
  }]);
}

export async function desktopSetupBeforeRebuild(origin, {progress, onJob, onChecklistConfirmed, document: doc = globalThis.document, action = 'Rebuild'} = {}) {
  const url = new URL(origin);
  if (url.protocol !== 'http:' || !['127.0.0.1','localhost'].includes(url.hostname) || !url.port || url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw new Error('Invalid local desktop setup origin');
  const request = async (route, body) => {
    const readOnly = body === undefined;
    for (let attempt = 0; ; attempt++) {
      let response, data;
      try {
        response = await fetch(new URL(route, url.origin), readOnly ? {cache:'no-store'} : {method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
        data = await response.json();
      } catch (problem) {
        if (!(problem instanceof TypeError)) throw problem;
        if (readOnly && attempt < 2) { await new Promise(resolve => setTimeout(resolve, 300 * (attempt + 1))); continue; }
        throw new Error(readOnly
          ? 'Connection lost. Refresh to reconnect.'
          : 'Setup may have started. Check Jobs before retrying.');
      }
      if (!response.ok) throw new Error(data.error || `Desktop setup failed (${response.status})`);
      return data;
    }
  };
  const status = await request('/api/host/setup');
  if (status.canBuild) return true;
  const confirmed = accepted => {
    if (accepted) onChecklistConfirmed?.();
    return accepted;
  };
  const { drawSetupHeader, drawDependencies } = await import('./status-dialogs.tsx');
  const current = controllers.get(doc);
  if (current) return current.then(confirmed);

  const work = new Promise(resolve => {
    const dialog = doc.createElement('dialog');
    dialog.className = 'ds-dialog ds-progress-dialog ds-rebuild-dialog';
    dialog.dataset.desktopSetup = '';
    dialog.setAttribute('aria-labelledby', 'desktop-setup-title');
    dialog.setAttribute('aria-describedby', 'desktop-setup-message');
    dialog.innerHTML = `<div class="ds-stack"><div data-setup-header></div><div data-desktop-steps></div><p class="ds-help field-error" data-desktop-error role="alert" hidden></p><div class="row ds-dialog-actions"><span class="spacer"></span><button type="button" class="action-button" data-desktop-close data-away-safe>Close</button><button type="button" class="action-button primary" data-desktop-build>${action === 'Update' ? 'Update' : 'Rebuild'}</button></div></div>`;
    const header = dialog.querySelector('[data-setup-header]');
    // The header is a React root of its own inside the checklist's stack; it takes no box of its own in the layout.
    header.style.display = 'contents';
    drawSetupHeader(header, { title: 'Desktop setup', titleId: 'desktop-setup-title', message: action === 'Update' ? 'Install missing prerequisites, then update core and workspace and rebuild.' : 'Install missing prerequisites, then rebuild the desktop host.',
      messageId: 'desktop-setup-message', refresh: { 'data-desktop-refresh': '' }, close: { 'data-dialog-x': '' } });
    doc.body.append(dialog);
    let latest = status, working = false, checking = false, ended = false, lastJob = null;
    const steps = dialog.querySelector('[data-desktop-steps]'), error = dialog.querySelector('[data-desktop-error]');
    const build = dialog.querySelector('[data-desktop-build]'), refresh = dialog.querySelector('[data-desktop-refresh]');
    const readJobs = async () => { const data = await request('/api/jobs'); return data.jobs ?? []; };
    const fail = message => { error.textContent = message; error.hidden = !message; };
    const outcome = job => {
      if (job?.state === 'failed') fail(job.error || 'Setup failed; review its output, then retry explicitly.');
      else {
        const blocked = latest.steps.find(step => step.state === 'blocked');
        fail(blocked ? blocked.detail || 'Setup is blocked. Refresh to recheck.' : '');
      }
    };
    const drawChecklist = drawDependencies(steps);
    let refreshLoading = false;
    const renderRefresh = () => {
      refresh.disabled = working || refreshLoading;
      const label = refreshLoading ? 'Checking...' : 'Refresh';
      refresh.setAttribute('aria-label', label); refresh.dataset.tooltip = label; refresh.setAttribute('aria-busy', String(refreshLoading)); refresh.toggleAttribute('data-spin', refreshLoading);
    };
    const onManualRefresh = createRefreshFeedback(loading => { refreshLoading = loading; renderRefresh(); });
    const render = () => {
      drawChecklist({ rows: desktopChecklistRows(latest), disabled: latest.busy || working || checking, onInstall: action => void install(action) });
      build.disabled = !latest.canBuild || working || checking;
      renderRefresh();
    };
    const show = () => { render(); if (!dialog.open && !ended) dialog.showModal(); };
    const finish = value => { if (ended) return; ended = true; if (dialog.open) dialog.close(); dialog.remove(); resolve(value); };
    dialog.querySelector('[data-desktop-close]').addEventListener('click', () => finish(false));
    dialog.querySelector('[data-dialog-x]').addEventListener('click', () => finish(false));
    dialog.addEventListener('cancel', () => finish(false));
    dialog.addEventListener('close', () => { if (!dialog.open && !working && !ended) finish(false); });
    build.addEventListener('click', () => { if (!build.disabled) finish(true); });
    refresh.addEventListener('click', () => {
      if (working || ended) return;
      void onManualRefresh(async () => {
        checking = true;
        render();
        try {
          latest = await request('/api/host/setup');
          const jobs = await readJobs();
          lastJob = [...jobs].reverse().find(job => job.kind === 'desktop-setup') ?? null;
          outcome(lastJob);
        }
        catch (problem) { fail(problem.message); }
        finally { checking = false; if (!ended) render(); }
      });
    });
    const observe = async started => {
      lastJob = started;
      progress.show(started); onJob?.(started);
      const deadline = Date.now() + 60 * 60_000;
      let job = started;
      while (job.state === 'running' || job.state === 'queued') {
        if (Date.now() > deadline) throw new Error('Setup is taking longer than expected. It may still be running; inspect Jobs and refresh checks before retrying.');
        await new Promise(resolve => setTimeout(resolve, 500));
        const jobs = await readJobs();
        job = jobs.find(candidate => candidate.id === started.id) ?? job;
        lastJob = job;
        progress.render(job); onJob?.(job);
      }
      outcome(job);
    };
    const install = async action => {
      if (working || checking || latest.busy) return;
      working = true; lastJob = null; dialog.close();
      try {
        const job = await request('/api/host/setup', {action,revision:latest.revision,confirm:true});
        await observe(job);
        latest = await request('/api/host/setup');
        outcome(lastJob);
      } catch (problem) {
        fail(problem.message);
        // Never re-enable installer actions from stale pre-install state after a lost response.
        try {
          latest = await request('/api/host/setup');
          const jobs = await readJobs();
          const recovered = jobs.find(job => job.id === lastJob?.id);
          if (terminal(recovered)) { lastJob = recovered; outcome(recovered); }
        } catch { latest = {...latest,busy:true,canBuild:false}; }
      } finally {
        progress.close(); working = false; show();
      }
    };
    outcome(null);
    show();
    void (async () => {
      let resumed = false;
      try {
        const jobs = await readJobs();
        if (ended || working) return;
        const active = jobs.find(job => job.kind === 'desktop-setup' && ['queued','running'].includes(job.state));
        if (status.busy && active) {
          resumed = true; working = true; dialog.close(); await observe(active); latest = await request('/api/host/setup'); outcome(lastJob);
        } else {
          lastJob = [...jobs].reverse().find(job => job.kind === 'desktop-setup') ?? null;
          outcome(lastJob);
          render();
        }
      } catch (problem) { fail(problem.message); }
      finally { if (resumed) { progress.close(); working = false; show(); } }
    })();
  });
  controllers.set(doc, work);
  try { return confirmed(await work); } finally { controllers.delete(doc); }
}
