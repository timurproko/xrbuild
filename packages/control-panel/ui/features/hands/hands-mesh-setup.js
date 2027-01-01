// Authoring adapter for the shared prerequisite view. The packaged resource closure does not import this module.
import { openSetupView } from './mesh-setup-view.js';
import { stepProgress } from '../../design-system/design-system.js';
import { displayJobLines, failureSummary } from '../../shared/models/job-lines.ts';
import { handMeshDisplayName } from '../../shared/models/hand-mesh-name.ts';
const size = bytes => bytes >= 2 ** 30 ? `${(bytes / 2 ** 30).toFixed(2)} GB` : `${(bytes / 2 ** 20).toFixed(1)} MB`;
function upload(owner, file, onProgress) {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('POST', '/api/hands/postprocessing/setup-input');
    request.setRequestHeader('content-type', 'application/octet-stream');
    request.setRequestHeader('x-ds-setup-owner', owner);
    request.setRequestHeader('x-ds-setup-name', file.name);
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
/** Owner-bound help operation, also used by the explicitly enabled development gallery. */
export const openPanelSetupHelp = owner => post('/api/hands/postprocessing/setup-help', { owner });
export function panelSetupAdapter({ owner, label: name }) {
  const label = handMeshDisplayName(name);
  let plan, cancelling = false;
  return {
    // The title says Installing (shared by every install window); this line names only the item and its step.
    cancelling: `Cancelling ${label}…`, installing: `${label}…`, canCancel: true,
    async plan() {
      plan = await post('/api/hands/postprocessing/setup-plan', { owner });
      const what = plan.label ? `${label} ${plan.label}` : label;
      let message = `${what}: downloads ${size(plan.downloadBytes)} in ${plan.items.length} files, about ${size(plan.installedBytes)} on disk.`;
      let output = [`Destination: ${plan.destination}`, '', ...plan.items.map(i => `${i.publisher} · ${i.name} ${i.version} · ${size(i.bytes)} · ${i.licence}`),
        '', 'Files come from their publishers under the licences listed above.'].join('\n');
      if (plan.input) message = `${what}: choose ${plan.input.label}. It is copied to your user folder only for this install.`;
      if (plan.refresh) { message = `${label} is installed. Install checks it again for this plugin version; nothing is downloaded.`; output = `Destination: ${plan.destination}`; }
      else if (plan.installed) message = `${label} is already installed.`;
      return { message, output, input: plan.input, installText: !plan.refresh && plan.installed ? 'Reinstall' : 'Install' };
    },
    async openHelp() {
      if (!plan?.input?.helpLink) throw new Error('This setup has no help link');
      await openPanelSetupHelp(owner);
    },
    async cancel() {
      cancelling = true;
      try { await post('/api/hands/postprocessing/setup/cancel', {}); } catch (error) { cancelling = false; throw error; }
    },
    async install(chosen, update) {
      cancelling = false;
      // Copying the chosen file comes before the counted install steps: the title shows no counter, time or percentage meanwhile.
      const input = chosen ? await upload(owner, chosen, () => update({ message: `${label}: copy…`, progress: null })) : undefined;
      let job = await post('/api/hands/postprocessing/setup', { owner, consent: plan.consent, ...(input ? { input } : {}) });
      while (job.state === 'running' || job.state === 'queued') {
        await new Promise(r => setTimeout(r, 500));
        // The job itself carries every line; the jobs list sends only the last ones.
        const response = await fetch(`/api/jobs/${job.id}`, { cache: 'no-store' });
        if (response.ok) job = await response.json();
        // Output keeps updating while cancellation drains, like the existing authoring job dialog.
        if (job.lines?.length) update({ output: displayJobLines(job.lines).join('\n') });
        // The title counts the install's declared steps, (2/3), as builds do; the subtitle names the current step.
        const counted = stepProgress(job.lines ?? []), last = job.lines?.at(-1) ?? '';
        const step = /^([a-z][a-z0-9-]*)(?::|…)/.exec(last)?.[1] ?? counted?.step;
        if (!cancelling) update({ message: step ? `${label}: ${step}…` : `${label}…`, progress: counted ? { at: counted.at, total: counted.total } : null });
      }
      const done = job.state === 'done';
      return cancelling && !done ? { done: false, retry: true, cancelled: true, message: 'Install again to continue where it stopped.' }
        : { done, retry: !done, cancelled: job.cancelled === true || job.state === 'cancelled', message: done ? `${label} is ready.` : failureSummary(job.error, 'Review the output and try again.') };
    },
    error(error, phase) {
      if (phase === 'plan') return { message: 'Could not read the setup plan.', output: error.message };
      const rebuild = /choose Rebuild/i.test(error.message);
      return { message: rebuild ? 'Rebuild first, then install.' : 'Install could not start.',
        output: rebuild ? 'Application components changed since the last Rebuild. Choose Rebuild from the XR Build menu, then press Install again.' : error.message };
    },
  };
}
/** Existing public entry and authoring behavior; only the transport is panel-specific. */
export function openMeshSetup({ owner, label, start = false, document: doc = globalThis.document }) {
  return openSetupView({ adapter: panelSetupAdapter({ owner, label }), start, document: doc });
}
