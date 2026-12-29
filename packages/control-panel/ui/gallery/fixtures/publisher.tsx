// The Azure publisher's Settings card as the Settings page draws it with that plugin's filter: the page's own view
// (mountSettingsPage and showSettingsContent) with the plugin's manifest fields, one account or setup state per tile, and
// the choices the plugin answers in that state. Nothing is sent anywhere.
import './memory-storage.ts';
import { installDropdowns, installIcons, installNumberSteppers, installTooltips } from '/design-system/design-system.js';
import { mountSettingsPage, showSettingsContent } from '/features/settings/settings-page.tsx';
import { notifyPluginUi } from '/features/plugins/plugin-ui.ts';

// The fields of embedded/plugins/publisher-azure/ds-plugin.json.
const config = [
  { key: 'subscription', label: 'Subscription', type: 'choice', default: '', hint: 'The subscription of the storage account apps are published to.' },
  { key: 'storageAccount', label: 'Storage account', type: 'choice', default: '', dependsOn: ['subscription'], hint: 'An existing storage account; XR Build creates no Azure resources.' },
  { key: 'publicOrigin', label: 'Public address', type: 'text', default: '', advanced: true, hint: 'Optional: your own HTTPS address in front of the storage website, for example https://apps.example.' },
  { key: 'routePrefix', label: 'App route prefix', type: 'text', default: 'apps', advanced: true, hint: 'Apps are published at <site>/<prefix>/<slug>/.' },
  { key: 'verifyTimeoutMs', label: 'Verification timeout (ms)', type: 'number', default: 120000, min: 1000, max: 600000, step: 1, advanced: true, hint: 'How long to wait for a published app to be served at its public address.' },
];
const SUBSCRIPTION = '00000000-0000-4000-8000-000000000001';
const ACCOUNT = `/subscriptions/${SUBSCRIPTION}/resourceGroups/apps/providers/Microsoft.Storage/storageAccounts/xrdemoapps`;
const empty = { subscription: '', storageAccount: '', publicOrigin: '', routePrefix: 'apps', verifyTimeoutMs: 120000 };
const signIn = 'Sign in to Azure above to list your subscriptions.';
const install = 'Install the Azure command-line tool above first.';

type State = { status: Record<string, unknown>; values?: Record<string, unknown>; problem?: string; busy?: string };
const azure = { publisher: 'azure' };
const STATES: Record<string, State> = {
  'signed-out': { status: { ...azure, configured: false, problem: 'Sign in to Azure in Settings to publish here.', account: { state: 'signedOut' } }, problem: signIn },
  'signing-in': { status: { ...azure, configured: false, account: { state: 'signedOut' } }, problem: signIn, busy: 'sign-in' },
  'signed-in': { status: { ...azure, configured: true, account: { state: 'signedIn', name: 'you@company.example', detail: 'Contoso' } }, values: { subscription: SUBSCRIPTION, storageAccount: ACCOUNT } },
  'unavailable': { status: { ...azure, configured: false, account: { state: 'unavailable', problem: 'The Azure command-line tool did not answer. Try again later.' } }, problem: 'The Azure command-line tool did not answer. Try again later.' },
  'prerequisite': { status: { ...azure, configured: false, setup: { state: 'setup-required', reason: 'The Azure command-line tool is not installed on this computer. Install adds it with the system package manager.' } }, problem: install },
  'blocked': { status: { ...azure, configured: false, setup: { state: 'blocked', reason: 'No system package manager was found. Install the Azure command-line tool yourself, then reopen Settings.' } }, problem: install },
};
// What the plugin lists for a signed-in account (service.mjs answers subscriptions, then that subscription's accounts).
const OPTIONS: Record<string, Array<{ value: string; label: string; detail: string }>> = {
  subscription: [{ value: SUBSCRIPTION, label: 'Contoso Production', detail: SUBSCRIPTION }],
  storageAccount: [{ value: ACCOUNT, label: 'xrdemoapps', detail: 'westeurope · apps' }],
};

try {
  const state = STATES[new URLSearchParams(location.search).get('state') ?? 'signed-out'];
  if (!state) throw new Error('Unknown preview state.');
  const plugin = {
    id: 'bundled:publisher-azure', key: 'publisher-azure', name: 'publisher-azure', title: 'Azure', type: 'publisher', enabled: true, built: true, providers: [],
    description: 'Publish WebXR apps to the static website of your own Microsoft Azure Storage account.', settingsDescription: '',
    settings: [], values: {}, config, configValues: { ...empty, ...state.values }, destinationStatus: { '': state.status },
  };
  notifyPluginUi();
  mountSettingsPage({ nav: document.createElement('nav'), content: document.querySelector<HTMLElement>('#settings-content')! });
  showSettingsContent({
    filter: plugin.id, plugins: [plugin as never], theme: window.xrbTheme.get(), appDataFolder: 'Apps', onConfigSubmit: event => event.preventDefault(),
    ctx: {
      choice: (_plugin, setting) => ({ loading: false, options: state.problem ? [] : OPTIONS[setting.key] ?? [], problem: state.problem ?? '' }),
      busy: () => state.busy ?? null,
    },
  });
  installIcons(document); installDropdowns(document); installNumberSteppers(document); installTooltips(document);
  // Sign in, Install and Configure stay inert in the gallery.
  document.addEventListener('click', (event) => { if ((event.target as Element).closest('[data-publisher-action], a')) event.preventDefault(); }, true);
  document.documentElement.dataset.fixtureReady = 'true';
} catch (error) {
  const note = document.querySelector<HTMLElement>('#case-error')!; note.textContent = (error as Error).message; note.hidden = false;
}
