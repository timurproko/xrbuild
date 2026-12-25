// A publisher's Settings row drawn by the panel's own components, and the Publish tab's result block; nothing is sent anywhere.
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { installDropdowns } from '/design-system/design-system.js';
import { publicationResultHtml } from '/shared/models/publisher-account.js';
import { PublisherAccess } from '/features/plugins/publisher-access.tsx';
import { Badge, Help, Switch } from '/design-system/components/index.ts';

const esc = (value: unknown) => String(value ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const azure = { publisher: 'azure' };
type Status = Record<string, any>;
const SETTINGS: Record<string, Status> = {
  'signed-out': { ...azure, configured: false, problem: 'Sign in to Azure in Settings to publish here.', account: { state: 'signedOut' } },
  'signed-in': { ...azure, configured: true, account: { state: 'signedIn', name: 'you@company.example', detail: 'Contoso' } },
  'signing-in': { ...azure, configured: false, account: { state: 'signedOut' }, busy: 'sign-in' },
  'unavailable': { ...azure, configured: false, account: { state: 'unavailable', problem: 'The Azure command-line tool did not answer. Try again later.' } },
  'prerequisite': { ...azure, configured: false, setup: { state: 'setup-required', reason: 'The Azure command-line tool is not installed on this computer. Install adds it with the system package manager.' } },
  'blocked': { ...azure, configured: false, setup: { state: 'blocked', reason: 'No system package manager was found. Install the Azure command-line tool yourself, then reopen Settings.' } },
};
const RESULTS: Record<string, Array<{ tone: string; title: string; message: string; configureHref?: string }>> = {
  'result-warning': [{ tone: 'warn', title: 'Publisher not configured', message: 'Sign in to Azure in Settings to publish here.', configureHref: '#configure' },
    { tone: 'warn', title: 'Publisher not configured', message: 'Your Azure sign-in has expired. Sign in to Azure again in Settings to publish here.', configureHref: '#configure' }],
  'result-error': [{ tone: 'error', title: 'Not served right now', message: 'Your account cannot write to xrdemoapps. Ask its owner for the "Storage Blob Data Contributor" role, then publish again.' },
    { tone: 'error', title: 'Publisher unavailable', message: 'Someone else published this app a moment ago. The version list was refreshed; check it and publish again.' }],
};

/** The same destination row the Settings page draws for a plugin with an enabling switch. */
function SettingsCard({ status }: { status: Status }) {
  return (
    <div className="card settings-plugin-card"><div className="settings-owner-heading xrb-card-heading"><h2>Azure</h2></div>
      <div className="settings-card-fields"><section className="settings-destination" data-destination="azure">
        <div className="settings-destination-head"><div className="settings-destination-title"><h2 className="settings-section">Azure</h2><Help>Publish WebXR apps to the static website of your own Microsoft Azure Storage account.</Help></div>
          {status.configured ? <Badge tone="ok">Ready</Badge> : <Badge tone="warn">Not configured</Badge>}
          <Switch bare aria-label="Azure" defaultChecked />
        </div>
        <div className="settings-destination-body"><PublisherAccess status={status} busy={status.busy ?? null} /></div>
      </section></div></div>
  );
}

/** The Publish tab's Publisher dropdown with its status marks: live (ok), needs attention (warn), ready (none). */
function publisherDropdown() {
  const labels = { local: '127.0.0.1', production: 'xrbuild.dev', azure: 'Azure (not configured)' };
  return `<div class="card publication-result-list"><div class="settings-card-fields"><label>Publisher<div class="dropdown" data-options="local|production|azure" data-raw="1" data-labels="${esc(JSON.stringify(labels))}" data-marks="${esc(JSON.stringify({ local: 'ok', azure: 'warn' }))}">
    <input type="hidden" name="publisher" value="azure"><button type="button" class="dropdown-btn" aria-haspopup="listbox" aria-expanded="false"><span class="xrb-status-dot warn" aria-hidden="true"></span><span class="xrb-option-label">${esc(labels.azure)}</span></button></div></label></div>
    ${publicationResultHtml(RESULTS['result-warning']![0])}</div>`;
}

try {
  const state = new URLSearchParams(location.search).get('state') ?? 'signed-out';
  const root = document.querySelector<HTMLElement>('#publisher-case')!;
  if (SETTINGS[state]) { root.setAttribute('data-react-root', ''); flushSync(() => createRoot(root).render(<SettingsCard status={SETTINGS[state]!} />)); }
  else root.innerHTML = RESULTS[state] ? `<div class="card publication-result-list">${RESULTS[state].map(publicationResultHtml).join('')}</div>`
    : state === 'dropdown' ? publisherDropdown() : '';
  if (!root.innerHTML) throw new Error('Unknown preview state.');
  installDropdowns(root);
  // The marks show in the open list: green live, amber needs attention, none ready.
  if (state === 'dropdown') root.querySelector<HTMLElement>('.dropdown-btn')!.click();
  // Actions stay inert in the gallery.
  root.addEventListener('click', (event) => { if ((event.target as Element).closest('[data-publisher-action], a')) event.preventDefault(); });
  document.documentElement.dataset.fixtureReady = 'true';
} catch (error) {
  const note = document.querySelector<HTMLElement>('#case-error')!; note.textContent = (error as Error).message; note.hidden = false;
}
