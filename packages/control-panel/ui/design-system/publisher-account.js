// The real shared markup of a publisher's Settings row and the Publish tab's result block; nothing is sent anywhere.
import { installDropdowns } from '/design-system.js';
import { publicationResultHtml, publisherAccessHtml } from '/publisher-account.js';

const esc = (value) => String(value ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const azure = { publisher: 'azure' };
const SETTINGS = {
  'signed-out': { ...azure, configured: false, problem: 'Sign in to Azure in Settings to publish here.', account: { state: 'signedOut' } },
  'signed-in': { ...azure, configured: true, account: { state: 'signedIn', name: 'you@company.example', detail: 'Contoso' } },
  'signing-in': { ...azure, configured: false, account: { state: 'signedOut' }, busy: 'sign-in' },
  'unavailable': { ...azure, configured: false, account: { state: 'unavailable', problem: 'The Azure command-line tool did not answer. Try again later.' } },
  'prerequisite': { ...azure, configured: false, setup: { state: 'setup-required', reason: 'The Azure command-line tool is not installed on this computer. Install adds it with the system package manager.' } },
  'blocked': { ...azure, configured: false, setup: { state: 'blocked', reason: 'No system package manager was found. Install the Azure command-line tool yourself, then reopen Settings.' } },
};
const RESULTS = {
  'result-warning': [{ tone: 'warn', title: 'Publisher not configured', message: 'Sign in to Azure in Settings to publish here.', configureHref: '#configure' },
    { tone: 'warn', title: 'Publisher not configured', message: 'Your Azure sign-in has expired. Sign in to Azure again in Settings to publish here.', configureHref: '#configure' }],
  'result-error': [{ tone: 'error', title: 'Not served right now', message: 'Your account cannot write to xrdemoapps. Ask its owner for the "Storage Blob Data Contributor" role, then publish again.' },
    { tone: 'error', title: 'Publisher unavailable', message: 'Someone else published this app a moment ago. The version list was refreshed; check it and publish again.' }],
};

function settingsCard(status) {
  // The same destination row the Settings page draws for a plugin with an enabling switch.
  return `<div class="card settings-plugin-card"><div class="settings-owner-heading xrb-card-heading"><h2>Azure</h2></div>
    <div class="settings-card-fields"><section class="settings-destination" data-destination="azure">
      <div class="settings-destination-head"><div class="settings-destination-title"><h2 class="settings-section">Azure</h2><span class="xrb-help">Publish WebXR apps to your Microsoft Azure account. Everything published is public.</span></div>
        ${status.configured ? '<span class="state ok">ready</span>' : `<span class="state busy">not configured</span>`}
        <label class="xrb-switch"><input type="checkbox" role="switch" aria-label="Azure" checked></label></div>
      <div class="settings-destination-body">${publisherAccessHtml(status, { busy: status.busy ?? null })}</div>
    </section></div></div>`;
}
function publisherDropdown() {
  // The Publish tab's Publisher dropdown with its status marks: live (ok), needs attention (warn), ready (none).
  const labels = { local: '127.0.0.1', production: 'xrbuild.dev', azure: 'Azure (not configured)' };
  return `<div class="card publication-result-list"><div class="settings-card-fields"><label>Publisher<div class="dropdown" data-options="local|production|azure" data-raw="1" data-labels="${esc(JSON.stringify(labels))}" data-marks="${esc(JSON.stringify({ local: 'ok', azure: 'warn' }))}">
    <input type="hidden" name="publisher" value="azure"><button type="button" class="dropdown-btn" aria-haspopup="listbox" aria-expanded="false"><span class="xrb-status-dot warn" aria-hidden="true"></span><span class="xrb-option-label">${esc(labels.azure)}</span></button></div></label></div>
    ${publicationResultHtml(RESULTS['result-warning'][0])}</div>`;
}

try {
  const state = new URLSearchParams(location.search).get('state') ?? 'signed-out';
  const root = document.querySelector('#publisher-case');
  root.innerHTML = SETTINGS[state] ? settingsCard(SETTINGS[state])
    : RESULTS[state] ? `<div class="card publication-result-list">${RESULTS[state].map(publicationResultHtml).join('')}</div>`
      : state === 'dropdown' ? publisherDropdown() : '';
  if (!root.innerHTML) throw new Error('Unknown preview state.');
  installDropdowns(root);
  // The marks show in the open list: green live, amber needs attention, none ready.
  if (state === 'dropdown') root.querySelector('.dropdown-btn').click();
  // Actions stay inert in the gallery.
  root.addEventListener('click', (event) => { if (event.target.closest('[data-publisher-action], a')) event.preventDefault(); });
  document.documentElement.dataset.fixtureReady = 'true';
} catch (error) {
  const note = document.querySelector('#case-error'); note.textContent = error.message; note.hidden = false;
}
