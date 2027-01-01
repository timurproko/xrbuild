// Packager prerequisites checklist, opened by Build's Setup action. Same layout as Desktop setup: one card listing each
// prerequisite with its state. It only reads status; nothing installs from opening or refreshing it.
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const labels = {ready: 'Ready', missing: 'Missing', blocked: 'Blocked'};

export function packageChecklistHtml(status, accepted = new Set()) {
  const steps = status?.steps ?? [];
  const badge = raw => {
    const state = Object.hasOwn(labels, raw) ? raw : 'blocked';
    return `<span class="state ${state === 'ready' ? 'ok' : state === 'blocked' ? 'err' : 'neutral'}">${labels[state]}</span>`;
  };
  // One card per prerequisite, like Desktop setup: a missing one offers Install, others show their state.
  // A licensed step installs only after its acceptance box is ticked.
  // A step whose installed copy is older than the one pinned offers Update instead.
  const install = step => step.installable
    ? `<button type="button" class="ds-setup-install" data-package-install="${esc(step.id)}" ${step.termsUrl && !accepted.has(step.id) ? 'disabled' : ''}><span>${step.update ? 'Update' : 'Install'}</span></button>`
    : `<button type="button" class="ds-setup-install" disabled data-tooltip="Follow the instructions shown for this prerequisite"><span>Install</span></button>`;
  return `<ol class="ds-setup-list">${steps.map(step => {
    const terms = step.state === 'missing' && step.installable && step.termsUrl
      // The check-row label style of Desktop setup's tool list (CMake 3.21+), with the acceptance box before it.
      ? `<span class="ds-setup-checks"><label class="ds-setup-terms"><input type="checkbox" data-package-accept="${esc(step.id)}" ${accepted.has(step.id) ? 'checked' : ''}><span class="ds-setup-label">I accept the <a href="${esc(step.termsUrl)}" target="_blank" rel="noopener">license</a></span></label></span>` : '';
    const info = step.state !== 'ready' && step.detail ? `<p class="ds-help">${esc(step.detail)}</p>` : '';
    // Detail on the left, license acceptance on the right of the same line (the heading row's layout).
    const detail = terms ? `<div class="ds-setup-heading">${info || '<span></span>'}${terms}</div>` : info;
    return `<li class="ds-setup-step ds-setup-card" data-package-step="${esc(step.id)}"><header class="ds-setup-group-header"><div class="ds-setup-heading"><strong class="ds-setup-label">${esc(step.label)}</strong><div class="ds-setup-state">${step.state === 'missing' ? install(step) : badge(step.state)}</div></div>${detail}</header></li>`;
  }).join('')}</ol>`;
}

export function drawPackageSetupRows(host, status, accepted, locked, install) {
  host.innerHTML = packageChecklistHtml(status, accepted);
  const buttons = [...host.querySelectorAll('[data-package-install]')];
  const refreshButtons = () => {
    for (const button of buttons) {
      const step = status?.steps?.find(item => item.id === button.dataset.packageInstall);
      button.disabled = locked || !step?.installable || !!step.termsUrl && !accepted.has(step.id);
    }
  };
  for (const box of host.querySelectorAll('[data-package-accept]')) {
    box.disabled = locked;
    box.addEventListener('change', () => {
      const id = box.dataset.packageAccept;
      if (box.checked) accepted.add(id); else accepted.delete(id);
      refreshButtons();
    });
  }
  for (const button of buttons) button.addEventListener('click', () => {
    const step = status?.steps?.find(item => item.id === button.dataset.packageInstall);
    if (step && !button.disabled) install(step, accepted.has(step.id));
  });
  refreshButtons();
}

/**
 * Shows the checklist until closed. `refresh()` re-reads status; Build is enabled once status is ready and resolves `true`.
 * Resolves `false` on Close or Escape.
 */
export async function openPackageSetupChecklist({label, status, refresh, install, refreshOnOpen = false, untilAborted, document: doc = globalThis.document}) {
  const { drawSetupHeader } = await import('./status-dialogs.tsx');
  if (untilAborted?.aborted) return false;
  return new Promise(resolve => {
    const dialog = doc.createElement('dialog');
    dialog.className = 'ds-dialog ds-progress-dialog ds-rebuild-dialog';
    dialog.dataset.packageSetup = '';
    dialog.setAttribute('aria-labelledby', 'package-setup-title');
    dialog.setAttribute('aria-describedby', 'package-setup-message');
    dialog.innerHTML = `<div class="ds-stack"><div data-setup-header></div><div data-package-steps></div><p class="ds-help field-error" data-package-error role="alert" hidden></p><div class="row ds-dialog-actions"><span class="spacer"></span><button type="button" class="action-button" data-package-close data-away-safe>Close</button><button type="button" class="action-button primary" data-package-build>Build</button></div></div>`;
    const header = dialog.querySelector('[data-setup-header]');
    // The header is a React root of its own inside the checklist's stack; it takes no box of its own in the layout.
    header.style.display = 'contents';
    drawSetupHeader(header, { title: `${label} setup`, titleId: 'package-setup-title', message: untilAborted ? 'Install missing tools to resume the test.' : 'Install missing prerequisites, then build the package.', messageId: 'package-setup-message',
      refresh: { 'data-package-refresh': '' }, close: { 'data-dialog-x': '' } });
    doc.body.append(dialog);
    let latest = status, checking = false, ended = false;
    const steps = dialog.querySelector('[data-package-steps]'), error = dialog.querySelector('[data-package-error]');
    const build = dialog.querySelector('[data-package-build]'), refreshButton = dialog.querySelector('[data-package-refresh]');
    let working = false;
    const accepted = new Set();
    // An answer without a checklist (plugin services reloading, an unavailable packager) keeps the last known rows:
    // its reason shows as the error line, Build stays off, and the dialog checks again shortly.
    let retry = null;
    const accept = next => {
      if (!next) return;
      if (next.steps?.length) { latest = next; error.hidden = true; return; }
      latest = {...latest, state: next.state === 'ready' ? 'ready' : 'setup-required'};
      error.textContent = next.reason ?? 'Checking the package tools again…'; error.hidden = false;
      clearTimeout(retry);
      if (!ended && next.state !== 'ready') retry = setTimeout(() => { if (!ended && !checking && !working) refreshButton.click(); }, 3000);
    };
    const render = () => {
      drawPackageSetupRows(steps, latest, accepted, checking || working, step => void installStep(step.id));
      build.disabled = checking || latest?.state !== 'ready';
      refreshButton.disabled = checking;
      const label = checking ? 'Checking...' : 'Refresh';
      refreshButton.setAttribute('aria-label', label); refreshButton.dataset.tooltip = label; refreshButton.setAttribute('aria-busy', String(checking)); refreshButton.toggleAttribute('data-spin', checking);
    };
    const finish = value => { if (ended) return; ended = true; clearTimeout(retry); untilAborted?.removeEventListener('abort', abort); if (dialog.open) dialog.close(); dialog.remove(); resolve(value); };
    const abort = () => finish(false);
    untilAborted?.addEventListener('abort', abort, { once: true });
    build.hidden = !!untilAborted;
    dialog.querySelector('[data-package-close]').addEventListener('click', () => finish(false));
    dialog.querySelector('[data-dialog-x]').addEventListener('click', () => finish(false));
    dialog.addEventListener('cancel', () => finish(false));
    build.addEventListener('click', () => { if (!build.disabled) finish(true); });
    refreshButton.addEventListener('click', async () => {
      if (checking) return;
      checking = true; error.hidden = true; render();
      try { accept(await refresh()); }
      catch (problem) { error.textContent = problem.message; error.hidden = false; }
      finally { checking = false; render(); }
    });
    // Install runs in the shared progress dialog; the checklist steps aside and returns with fresh status.
    const installStep = async id => {
      const step = latest?.steps?.find(item => item.id === id);
      if (!step || working || checking || !install) return;
      working = true; error.hidden = true; dialog.close();
      try { accept(await install(step, accepted.has(step.id))); }
      catch (problem) { error.textContent = problem.message; error.hidden = false; }
      finally { working = false; if (!ended) { render(); dialog.showModal(); } }
    };
    dialog.addEventListener('close', () => { if (!working && !ended) finish(false); });
    render();
    dialog.showModal();
    // Opened from the last known status: re-check straight away, with the corner Refresh showing it.
    if (refreshOnOpen) refreshButton.click();
  });
}
