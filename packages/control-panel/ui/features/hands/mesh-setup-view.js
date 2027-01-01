// One authored setup view. Adapters own transport/jobs; removing this DOM never owns or stops a job.
import { iconSvg, setProgressTitle } from '../../design-system/design-system.js';
import { followLog, installJobLogCopy } from '../../design-system/enhancers/job-log.js';
import { setupHelpLink } from '../../shared/models/setup-help.ts';
import { INSTALL_TITLES } from '../../shared/models/install-window.ts';
const size = bytes => bytes >= 2 ** 30 ? `${(bytes / 2 ** 30).toFixed(2)} GB` : `${(bytes / 2 ** 20).toFixed(1)} MB`;

/**
 * `start`: the person already pressed Install, so a plan that needs no file starts at once; its plan lines (what is
 * downloaded, from whom, under which licence) stay at the top of the log.
 */
export function openSetupView({ adapter, start = false, document: doc = globalThis.document }) {
  return new Promise(resolve => {
    const dialog = doc.createElement('dialog');
    dialog.className = 'ds-dialog ds-progress-dialog ds-rebuild-dialog hands-mesh-setup';
    dialog.setAttribute('aria-labelledby', 'hands-mesh-setup-title');
    dialog.innerHTML = `<div class="ds-progress-status"><span class="ds-progress-status-icon" data-state="idle" aria-hidden="true">
      <span class="ds-progress-idle">${iconSvg('settings')}</span>
      <span class="ds-spinner ds-spinner-accent ds-progress-running"></span>
      <span class="ds-progress-check">${iconSvg('check-circle')}</span>
      <span class="ds-progress-error">${iconSvg('error-circle')}</span>
    </span><div><h3 id="hands-mesh-setup-title">Install prerequisites</h3><p class="muted" data-setup-message role="status">Reading the setup plan…</p></div>
      <button type="button" data-setup-x class="ds-dialog-close ds-dialog-close-corner" aria-label="Close" data-tooltip="Close (the job keeps running)">${iconSvg('close')}</button></div>
    <div class="ds-copy-block"><button type="button" class="ds-icon-button ds-copy-action" data-setup-copy aria-label="Copy setup log">${iconSvg('copy')}</button><pre class="log" data-setup-output aria-label="Setup details">Reading the setup plan…</pre></div>
    <div class="hands-mesh-setup-file ds-stack" data-setup-file hidden><div class="row hands-mesh-setup-label-line ds-dialog-caption"><span class="muted" data-setup-file-label></span><span class="muted" data-setup-help-separator aria-hidden="true" hidden>·</span><a role="link" tabindex="0" data-setup-help hidden></a></div>
      <div class="row hands-mesh-setup-file-row"><button type="button" class="action-button" data-setup-choose>${iconSvg('folder')}<span>Choose file…</span></button>
      <span class="muted hands-mesh-setup-file-name" data-setup-file-name>No file chosen</span></div>
      <input type="file" data-setup-file-input hidden></div>
    <div class="ds-dialog-actions" data-setup-actions>
      <button type="button" class="action-button" data-setup-cancel hidden>Cancel</button>
      <button type="button" class="action-button primary" data-setup-install disabled>Install</button></div>`;
    doc.body.append(dialog);
    const status = dialog.querySelector('.ds-progress-status-icon'), message = dialog.querySelector('[data-setup-message]');
    const output = dialog.querySelector('[data-setup-output]'), cancel = dialog.querySelector('[data-setup-cancel]'), install = dialog.querySelector('[data-setup-install]');
    const fileRow = dialog.querySelector('[data-setup-file]'), fileInput = dialog.querySelector('[data-setup-file-input]');
    const choose = dialog.querySelector('[data-setup-choose]'), fileName = dialog.querySelector('[data-setup-file-name]');
    const heading = dialog.querySelector('#hands-mesh-setup-title'), title = adapter.title ?? 'Install prerequisites';
    const help = dialog.querySelector('[data-setup-help]');
    const openHelp = async event => {
      event.preventDefault();
      try { await adapter.openHelp?.(); } catch { help.title = 'Could not open help.'; }
    };
    help.addEventListener('click', openHelp);
    help.addEventListener('keydown', event => { if (event.key === 'Enter') void openHelp(event); });
    let plan = null, selected = null, running = false, done = false, hidden = false, cancelling = false, lead = '';
    // The window's own title until Install runs, then every install window's: Installing (with its step count),
    // Installed, Install failed or Install cancelled. `words` keeps the own title for a failure before any install.
    let shown = title;
    const progress = value => setProgressTitle(heading, shown, value);
    const state = (value, words = { running: INSTALL_TITLES.running, done: INSTALL_TITLES.done, failed: INSTALL_TITLES.failed }[value] ?? title) => {
      status.dataset.state = value; shown = words; progress(null);
    };
    const update = value => {
      if (hidden) return;
      if (value.message !== undefined) message.textContent = value.message;
      // The shared log component keeps every line, follows only at the end and offers the arrow back when scrolled up.
      if (value.output !== undefined) followLog(output).show(value.output);
      if (value.progress !== undefined) progress(value.progress);
    };
    const fileReady = (newAttempt = false) => {
      const file = selected;
      if (newAttempt && file && status.dataset.state === 'failed') state('idle');
      fileName.textContent = file ? `${file.name} · ${size(file.size)}` : 'No file chosen'; fileName.title = file?.name ?? '';
      install.disabled = running || !plan || !!plan.input && !file;
    };
    choose.addEventListener('click', async () => {
      if (!adapter.choose) { fileInput.click(); return; }
      try { const file = await adapter.choose(); if (!hidden && !running && file) { selected = file; fileReady(true); } }
      catch (error) { if (!hidden) { state('failed', title); update(adapter.error(error, 'choose')); } }
    });
    fileInput.addEventListener('change', () => { selected = fileInput.files?.[0] ?? null; fileReady(true); });
    const removeCopy = installJobLogCopy(dialog.querySelector('[data-setup-copy]'), async () => output.textContent);
    const observer = new doc.defaultView.MutationObserver(() => { message.title = message.textContent; });
    observer.observe(message, { childList: true, characterData: true, subtree: true });
    const hide = () => {
      if (hidden) return;
      hidden = true; observer.disconnect(); removeCopy();
      if (dialog.open) dialog.close(); dialog.remove();
      adapter.hide?.({ running, done }); resolve(done);
    };
    cancel.addEventListener('click', async () => {
      if (!running) { hide(); return; }
      if (cancelling) return;
      cancelling = true; cancel.disabled = true; update({ message: adapter.cancelling ?? 'Cancelling…' });
      try { await adapter.cancel(); } catch { cancelling = false; if (!hidden) cancel.disabled = false; }
    });
    dialog.querySelector('[data-setup-x]').addEventListener('click', hide);
    dialog.addEventListener('cancel', event => { event.preventDefault(); hide(); });
    state('idle'); update({ message: adapter.initialMessage ?? 'Reading the setup plan…', output: adapter.initialOutput ?? 'Reading the setup plan…' });
    // Install was already pressed: reading the plan is part of installing, so it shows progress and Cancel, never a
    // second Install. Cancel before the job starts just closes the dialog.
    if (start) { state('running'); install.hidden = true; cancel.hidden = false; update({ message: adapter.installing ?? 'Installing…', output: 'Starting…' }); }
    (async () => {
      try {
        const value = await adapter.plan();
        if (hidden) return;
        plan = value; update(value);
        // A plan that needs a file waits for the person after all: back to Choose file and Install.
        if (start && plan.input) { state('idle'); install.hidden = false; cancel.hidden = true; }
        if (plan.input) {
          const link = setupHelpLink(plan.input.helpLink);
          fileRow.hidden = false; fileInput.accept = plan.input.accept;
          dialog.querySelector('[data-setup-file-label]').textContent = plan.input.label;
          if (link) {
            help.textContent = link.text; help.title = link.url; help.hidden = false;
            dialog.querySelector('[data-setup-help-separator]').hidden = false;
          }
          fileRow.querySelector('.hands-mesh-setup-file-row').append(cancel, install);
          dialog.querySelector('[data-setup-actions]').hidden = true;
        }
        if (adapter.chooseLabel) choose.querySelector('span').textContent = adapter.chooseLabel;
        if (plan.installText) install.textContent = plan.installText;
        fileReady();
        if (start && !plan.input && !hidden) { lead = value.output ? `${value.output}\n\n` : ''; void run(); }
      } catch (error) { if (!hidden) { state('failed', start ? undefined : title); update(adapter.error(error, 'plan')); } }
    })();
    const run = async () => {
      if (!plan || running || hidden) return;
      const canCancel = adapter.canCancel !== false && typeof adapter.cancel === 'function';
      running = true; install.hidden = canCancel; install.disabled = true; fileInput.disabled = choose.disabled = true; state('running');
      cancel.hidden = !canCancel; cancel.classList.remove('primary');
      if (!canCancel) dialog.querySelector('[data-setup-x]').focus();
      const show = value => update(value.output === undefined ? value : { ...value, output: lead + value.output });
      show({ message: adapter.installing ?? 'Installing…', output: 'Starting…' });
      try {
        const result = await adapter.install(plan.input ? selected : null, value => show(cancelling ? value.output === undefined ? {} : { output: value.output } : value));
        done = result.done === true;
        if (!hidden) {
          if (result.cancelled && !done) state('idle', INSTALL_TITLES.cancelled); else state(done ? 'done' : 'failed');
          update(result);
          if (done && adapter.hideFileOnDone) fileRow.hidden = true;
          if (result.retry) { install.hidden = false; install.textContent = 'Install'; fileInput.disabled = choose.disabled = false; }
        }
      } catch (error) {
        if (!hidden) {
          state('failed'); const failure = adapter.error(error, 'install'); update(failure);
          if (failure.retry) { install.hidden = false; fileInput.disabled = choose.disabled = false; }
        }
      }
      running = false; cancelling = false;
      if (!hidden) { cancel.disabled = false; cancel.hidden = true; if (!done) fileReady(); }
      // Success ends with one clear action: a primary Close in the bottom row.
      if (!hidden && done) {
        const row = dialog.querySelector('[data-setup-actions]');
        row.hidden = false; row.append(cancel); install.hidden = true;
        cancel.textContent = 'Close'; cancel.classList.add('primary'); cancel.hidden = false; cancel.focus();
      }
    };
    install.addEventListener('click', run);
    dialog.showModal();
  });
}
