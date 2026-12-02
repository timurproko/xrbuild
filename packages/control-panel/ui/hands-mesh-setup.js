// Prerequisite install for a post-processing plugin: show its plan, take explicit consent, run it as a panel job.
import { iconSvg } from './design-system.js';
import { installJobLogCopy } from './job-log.js';

const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const size = bytes => bytes >= 2 ** 30 ? `${(bytes / 2 ** 30).toFixed(2)} GB` : `${(bytes / 2 ** 20).toFixed(1)} MB`;

/** Copies a chosen file to the panel's private setup folder, reporting progress; resolves with its input id. */
function upload(owner, file, onProgress) {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('POST', '/api/hands/postprocessing/setup-input');
    request.setRequestHeader('content-type', 'application/octet-stream');
    request.setRequestHeader('x-xrb-setup-owner', owner);
    request.setRequestHeader('x-xrb-setup-name', file.name);
    request.upload.onprogress = event => { if (event.lengthComputable) onProgress(Math.floor(event.loaded * 100 / event.total)); };
    request.onload = () => {
      let data = {}; try { data = JSON.parse(request.responseText); } catch { /* reported below */ }
      if (request.status === 200 && typeof data.input === 'string') resolve(data.input); else reject(new Error(data.error ?? `Request failed (${request.status})`));
    };
    request.onerror = () => reject(new Error('The file could not be sent to the panel'));
    request.send(file);
  });
}

async function post(route, body) {
  const response = await fetch(route, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? `Request failed (${response.status})`);
  return data;
}

/** Opens the install dialog for one plugin. Resolves true when its prerequisites were installed. */
export function openMeshSetup({ owner, label, document: doc = globalThis.document }) {
  return new Promise(resolve => {
    const dialog = doc.createElement('dialog');
    dialog.className = 'xrb-dialog xrb-progress-dialog xrb-rebuild-dialog xrb-progress-dialog-compact-details hands-mesh-setup';
    dialog.setAttribute('aria-labelledby', 'hands-mesh-setup-title');
    dialog.innerHTML = `<div class="xrb-progress-status"><span class="xrb-progress-status-icon" data-state="idle" aria-hidden="true">
      <span class="xrb-progress-idle">${iconSvg('settings')}</span>
      <span class="xrb-spinner xrb-spinner-accent xrb-progress-running"></span>
      <span class="xrb-progress-check">${iconSvg('check-circle')}</span>
      <span class="xrb-progress-error">${iconSvg('error-circle')}</span>
    </span><div><h3 id="hands-mesh-setup-title">Install prerequisites</h3><p class="muted" data-setup-message role="status">Reading the setup plan…</p></div>
      <button type="button" data-setup-x class="xrb-dialog-close xrb-dialog-close-corner" aria-label="Close" data-tooltip="Close (the job keeps running)">${iconSvg('close')}</button></div>
    <div class="xrb-copy-block"><button type="button" class="xrb-icon-button xrb-copy-action" data-setup-copy aria-label="Copy setup log">${iconSvg('copy')}</button><pre class="log" data-setup-output aria-label="Setup details">Reading the setup plan…</pre></div>
    <div class="hands-mesh-setup-file" data-setup-controls><span class="xrb-field-label" data-setup-file-label hidden></span>
      <div class="row hands-mesh-setup-file-row"><button type="button" class="action-button" data-setup-choose hidden>${iconSvg('folder')}<span>Choose file…</span></button>
      <span class="muted hands-mesh-setup-file-name" data-setup-file-name hidden>No file chosen</span>
      <button type="button" class="action-button xrb-progress-action" data-setup-cancel hidden>Cancel</button>
      <button type="button" class="action-button primary xrb-progress-action" data-setup-install disabled>Install</button></div>
      <input type="file" data-setup-file-input hidden></div>`;
    doc.body.append(dialog);
    const status = dialog.querySelector('.xrb-progress-status-icon'), message = dialog.querySelector('[data-setup-message]');
    const output = dialog.querySelector('[data-setup-output]'), cancel = dialog.querySelector('[data-setup-cancel]'), install = dialog.querySelector('[data-setup-install]');
    const controls = dialog.querySelector('[data-setup-controls]'), fileInput = dialog.querySelector('[data-setup-file-input]');
    const fileLabel = dialog.querySelector('[data-setup-file-label]'), close = dialog.querySelector('[data-setup-x]');
    // Install waits for the file a setup asks for (for example a licensed archive that cannot be downloaded).
    const choose = dialog.querySelector('[data-setup-choose]'), fileName = dialog.querySelector('[data-setup-file-name]');
    const fileReady = () => {
      const file = fileInput.files?.[0];
      fileName.textContent = file ? `${file.name} · ${size(file.size)}` : 'No file chosen'; fileName.title = file?.name ?? '';
      install.disabled = !plan || !!plan.input && !file;
    };
    // The native picker stays hidden; a design-system button opens it and the chosen name shows beside it.
    choose.addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', fileReady);
    let plan = null, running = false, done = false;
    installJobLogCopy(dialog.querySelector('[data-setup-copy]'), async () => output.textContent);
    new MutationObserver(() => { message.title = message.textContent; }).observe(message, { childList: true, characterData: true, subtree: true });
    // Same template as Rebuild: a gear while reviewing, then spinner, check or error in the same place.
    const state = value => { status.dataset.state = value; };
    const finish = () => { if (running) return; if (dialog.open) dialog.close(); dialog.remove(); resolve(done); };
    // While installing, Cancel stops the install (its downloads are kept); afterwards it closes the dialog.
    let cancelling = false, focusAfterCancel = false;
    cancel.addEventListener('click', async () => {
      if (!running) { finish(); return; }
      if (cancelling) return;
      focusAfterCancel = doc.activeElement === cancel;
      cancelling = true; cancel.disabled = true; message.textContent = `Cancelling ${label}…`;
      try { await post('/api/hands/postprocessing/setup/cancel', {}); } catch {
        cancelling = false; cancel.disabled = false;
        if (focusAfterCancel && dialog.open && doc.activeElement === doc.body) cancel.focus();
      }
    });
    // Same rule as every job dialog: the corner X and Escape only hide it (a running install keeps going and stays in
    // Jobs); the bottom button reads Cancel only while a job runs, and stops it.
    const hide = () => { if (dialog.open) dialog.close(); dialog.remove(); resolve(done); };
    close.addEventListener('click', hide);
    dialog.addEventListener('cancel', event => { event.preventDefault(); hide(); });
    state('idle');
    (async () => {
      try {
        plan = await post('/api/hands/postprocessing/setup-plan', { owner });
        const what = plan.label ? `${label} ${plan.label}` : label;
        message.textContent = `${what}: downloads ${size(plan.downloadBytes)} in ${plan.items.length} files, about ${size(plan.installedBytes)} on disk.`;
        output.textContent = [`Destination: ${plan.destination}`, '', ...plan.items.map(i => `${i.publisher} · ${i.name} ${i.version} · ${size(i.bytes)} · ${i.licence}`),
          '', 'Files come from their publishers under the licences listed above.'].join('\n');
        if (plan.input) {
          fileLabel.hidden = choose.hidden = fileName.hidden = false; fileInput.accept = plan.input.accept;
          fileLabel.textContent = plan.input.label;
          message.textContent = `${what}: choose ${plan.input.label}. It is copied to your user folder only for this install.`;
        }
        fileReady();
        // Installed but bound to an older plugin version: Install re-checks it without downloading.
        if (plan.refresh) { message.textContent = `${label} is installed. Install checks it again for this plugin version; nothing is downloaded.`; output.textContent = `Destination: ${plan.destination}`; }
        else if (plan.installed) { message.textContent = `${label} is already installed.`; install.textContent = 'Reinstall'; }
      } catch (error) { state('failed'); message.textContent = 'Could not read the setup plan.'; output.textContent = error.message; }
    })();
    install.addEventListener('click', async () => {
      if (!plan || running) return;
      const focusAction = doc.activeElement === install;
      running = true; install.hidden = true; fileInput.disabled = choose.disabled = true; state('running');
      cancel.hidden = false;
      if (focusAction) cancel.focus();
      let stepLine = '', stepStarted = Date.now();
      message.textContent = `Installing ${label}…`; output.textContent = 'Starting…';
      try {
        const chosen = plan.input ? fileInput.files[0] : null;
        const input = chosen ? await upload(owner, chosen, percent => { message.textContent = `Installing ${label} · copy ${percent}%`; }) : undefined;
        let job = await post('/api/hands/postprocessing/setup', { owner, consent: plan.consent, ...(input ? { input } : {}) });
        while (job.state === 'running' || job.state === 'queued') {
          await new Promise(r => setTimeout(r, 500));
          const jobs = (await (await fetch('/api/jobs', { cache: 'no-store' })).json()).jobs ?? [];
          job = jobs.find(candidate => candidate.id === job.id) ?? job;
          if (job.lines?.length) { output.textContent = job.lines.slice(-20).join('\n'); output.scrollTop = output.scrollHeight; }
          // The status line names the current step: its percent when the setup reports one, otherwise how long it has run,
          // so a long step such as the self-check visibly keeps going.
          const last = job.lines?.at(-1) ?? '';
          if (last !== stepLine) { stepLine = last; stepStarted = Date.now(); }
          const percent = /\((\d+)%\)/.exec(last)?.[1], step = /^([a-z-]+)(?::|…)/i.exec(last)?.[1];
          const seconds = Math.floor((Date.now() - stepStarted) / 1000), elapsed = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
          if (!cancelling) message.textContent = step ? `Installing ${label} · ${step} ${percent ? `${percent}%` : elapsed}` : `Installing ${label}…`;
        }
        done = job.state === 'done';
        if (cancelling && !done) {
          // A cancel is not a failure: back to the plan, ready to continue from the kept downloads.
          state('idle'); message.textContent = `Install cancelled. Install again to continue where it stopped.`;
          install.hidden = false; install.textContent = 'Install'; fileInput.disabled = choose.disabled = false;
        } else {
          state(done ? 'done' : 'failed');
          message.textContent = done ? `${label} is ready.` : job.error || 'Install failed; review the output and try again.';
        }
      } catch (error) {
        state('failed');
        const rebuild = /choose Rebuild/i.test(error.message);
        message.textContent = rebuild ? 'Rebuild first, then install.' : 'Install could not start.';
        output.textContent = rebuild ? 'Application components changed since the last Rebuild. Choose Rebuild from the XR Build menu, then press Install again.' : error.message;
      }
      const focusControls = controls.contains(doc.activeElement) || focusAfterCancel && (doc.activeElement === doc.body || doc.activeElement === dialog);
      running = false; cancelling = false; focusAfterCancel = false; cancel.disabled = false;
      cancel.hidden = true;
      if (done) controls.hidden = true;
      // A completed or resumed install must not leave keyboard focus on an action that just disappeared.
      if (focusControls && dialog.open) (done || install.hidden ? close : install).focus();
    });
    dialog.showModal();
  });
}
