// The workflow card (the app's Run, Publish and Build tabs) with sample data: each tab, a Headset Run, a publisher that is
// not set up or not served, a Build waiting for a rebuild or a publication, the run lock and a manifest with errors.
// Nothing is saved; the actions only note that they were pressed.
import './memory-storage.ts';
import { installDropdowns, installIcons, installNumberSteppers, installRanges, installTabs, installTooltips } from '/design-system/design-system.js';
import { showBuilds, showWorkflowCard } from '/features/apps/workflow-card.tsx';
import { CONNECTION_KEY, markHeadsetToolsInstalling, refreshHeadsetStatus, type HeadsetStatus } from '../../features/apps/headset-link.ts';
import { HEADSET_ANDROID_TOOLS, HEADSET_ANDROID_TOOLS_SETUP, HEADSET_CABLE_FIRST, HEADSET_MULTIPLE, HEADSET_RUNTIME_INSTALL, HEADSET_RUNTIME_RESTART,
  HEADSET_RUNTIME_UNCHECKED, HEADSET_WIFI_FIRST, headsetDebugging, headsetRuntimeMismatch } from '../../shared/headset-notices.ts';

const state = new URLSearchParams(location.search).get('state') ?? 'run';
const surface = state.startsWith('publish') ? 'publish' : state.startsWith('build') || state.startsWith('locked') ? 'build' : 'display';
localStorage.setItem('panel.buildsCollapsed', '0');
localStorage.setItem('panel.liveCollapsed', '0');
localStorage.removeItem(`xrb.tabOrder.${location.pathname}|Project workflow`);

const pressed: string[] = [];
const note = (name: string) => () => { pressed.push(name); document.documentElement.dataset.pressed = pressed.join(','); };
const actions = {
  selectSurface: note('selectSurface'), choosePlatform: note('choosePlatform'), openTools: note('openTools'), wirePlatform: () => {}, wireForm: () => {},
  embed: note('embed'), build: note('build'), setup: note('setup'), publish: note('publish'), activate: note('activate'),
  unpublish: note('unpublish'), installHeadsetTools: note('installHeadsetTools'), restartPanel: note('restartPanel'), animateHeights: (render: () => void) => render(), animating: () => {},
};
const text = (label: string, name: string, value: string, extra: object = {}) => ({ label, name, value, ...extra });
const dropdown = (label: string, name: string, value: string, options: string[], labels: Record<string, string>, extra: object = {}) => ({ label, name, value, options, labels, raw: true, ...extra });

// The platforms a panel with the Headset plugin offers, as it names them.
const platform = { selected: 'host:', warning: null, options: [{ value: 'host:', label: 'Desktop' }, { value: 'webxr:', label: 'Browser' }, { value: 'webxr:headset', label: 'Headset' }] };
// All headset requests stay in this document; the real card consumes these states through its ordinary poll.
const connected = { tools: true, quest: { name: 'Meta Quest 3', transport: 'usb' as const }, reason: null, problem: false, deviceId: 'fixture-quest' };
const disconnected = { tools: true, quest: null, reason: null, problem: false };
const noTools = { tools: false, quest: null, reason: HEADSET_ANDROID_TOOLS_SETUP, problem: true };
const runtimeMissing = { ...connected, reason: HEADSET_RUNTIME_INSTALL, problem: true,
  setup: { label: 'Immersive headset runtime', detail: 'Installs on the connected headset', deviceRuntime: connected.deviceId } };
const headsetAnswers: Record<string, HeadsetStatus> = {
  'run-headset': connected,
  'run-headset-cable': { ...disconnected, reason: HEADSET_CABLE_FIRST },
  'run-headset-wifi': { ...disconnected, reason: HEADSET_WIFI_FIRST },
  'run-headset-adb': { ...noTools, reason: HEADSET_ANDROID_TOOLS, setup: { label: 'Android platform-tools (adb)', termsUrl: 'https://developer.android.com/studio/terms' } },
  'run-headset-adb-unavailable': noTools,
  'run-headset-debugging': { ...disconnected, reason: headsetDebugging('unauthorized'), problem: true },
  'run-headset-multiple': { ...disconnected, reason: HEADSET_MULTIPLE, problem: true },
  'run-headset-runtime': runtimeMissing,
  'run-headset-terms': { ...connected, termsPendingFor: 'com.igalia.wolvic' },
  'run-headset-version': { ...connected, reason: headsetRuntimeMismatch('1.10.0', '1.11.1'), problem: true },
  'run-headset-checking': { ...connected, reason: HEADSET_RUNTIME_UNCHECKED, problem: true, servicesAbsent: true, servicesRecovery: null },
  'run-headset-away': { ...connected, reason: HEADSET_RUNTIME_RESTART, problem: true, servicesAbsent: true, servicesRecovery: 'restart' },
  'run-headset-installing': runtimeMissing,
};
localStorage.setItem(CONNECTION_KEY, state === 'run-headset-wifi' ? 'wifi' : 'cable');
const realFetch = window.fetch.bind(window);
window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(input instanceof Request ? input.url : input, location.href);
  if (url.pathname === '/api/headset/device') return Response.json(headsetAnswers[state] ?? connected);
  if (url.pathname.startsWith('/api/headset/') || url.pathname === '/api/restart') throw new Error('Design examples do not run device or maintenance operations');
  return realFetch(input, init);
};
const buildForm = {
  package: {
    title: [text('Package title', 'plugins.desktop.title', 'Sample')],
    version: { name: 'plugins.desktop.version', value: '0.1.0', busy: false, error: state === 'build-error' ? 'version must be a number like 1.2.3' : null },
    extra: [text('Id', 'plugins.desktop.id', 'com.example.sample', { readOnly: true, title: 'Id is fixed after the first package' })],
    details: { errors: [] },
    hint: { text: 'App settings take effect after re-publishing; rebuilding this package alone does not apply them.', headset: false, appSettings: true },
  },
  publication: null,
};
const publishForm = {
  package: null,
  publication: {
    publisher: dropdown('Publisher', 'publication.publisher', 'alpha', ['alpha', 'beta'], { alpha: 'alpha.example.com', beta: 'beta.example.com' }, { marks: { alpha: 'ok' }, defaultLabel: 'Choose a publisher' }),
    slug: text('App slug', 'publication.slug', 'sample', { readOnly: true }),
    versions: {
      live: { select: dropdown('Live version', 'publication.live', 'r2', ['r2', 'r1'], { r1: '0.1.4', r2: '0.1.5' }, { marks: { r2: 'ok' }, details: { r1: '3 days ago', r2: 'now' } }) },
      next: text('Next version', 'publication.version', '0.1.6', { className: 'version', autoComplete: 'off', busy: false }),
    },
    result: state === 'publish-warning' ? { tone: 'warn', title: 'Publisher not configured', message: 'Sign in to the publisher in Settings.', configureHref: '/settings/?module=publishers' } : null,
    historyError: null,
  },
};
const base = {
  projectId: 'sample/app', manifest: true, surface, tabs: { display: { disabled: false }, publish: true, build: { disabled: false } },
  notices: { tags: [], errors: [] }, platform: null, toggles: [] as object[], scope: 'sample/app:desktop', generalError: state === 'publish-warning' ? 'The server refused a field this page does not draw.' : '', settingsForm: false,
  build: null, action: null, buildPublicationText: null, showBuilds: false, live: null, lock: null, heightFrom: null, actions,
};
const run = { ...base, platform, settingsForm: true, toggles: [{ id: 'dev-server', label: 'Dev server', checked: true, runParam: 'dev', tooltip: 'Run the app from its dev server.' }] };
const runHeadset = { ...run, platform: { ...platform, selected: 'webxr:headset' }, scope: 'sample/app:webxr:headset', toggles: [{ ...run.toggles[0], id: 'act-dev' }] };
const build = {
  ...base, platform, settingsForm: true, build: buildForm, showBuilds: true,
  toggles: [{ id: 'act-embed', label: 'Embedded', checked: true, tooltip: 'Include the built app for offline use. Uncheck to open its published address.' }],
  action: { button: { id: 'act-package', label: 'Build', disabled: false } },
};
const publish = {
  ...base, build: publishForm, action: { button: { id: 'act-update', label: 'Update', disabled: false } },
  live: [{ publisher: 'alpha', label: 'alpha.example.com', url: 'https://alpha.example.com/sample/', host: 'alpha.example.com/sample/', tone: 'ok', tooltip: '', linkTooltip: 'https://alpha.example.com/sample/', tail: '0.1.5 · now', busy: false, locked: false }],
};
// Three destinations as the Publisher field names and marks them: one live (ok), one ready (no mark), Azure not set up (warn).
const destinations = (azure: string, marks: Record<string, string>) => dropdown('Publisher', 'publication.publisher', 'azure', ['local', 'production', 'azure'],
  { local: '127.0.0.1', production: 'xrbuild.dev', azure }, { marks, defaultLabel: 'No publishers installed' });
const publishAzure = (publication: object, extra: object = {}) => ({ ...publish, build: { package: null, publication: { ...publishForm.publication, ...publication } }, ...extra });
const notConfigured = publishAzure({
  publisher: destinations('Azure (not configured)', { local: 'ok', azure: 'warn' }), versions: null,
  result: { tone: 'warn', title: 'Publisher not configured', message: 'Sign in to Azure in Settings to publish here.', configureHref: '/settings/?module=bundled%3Apublisher-azure' },
}, { action: { button: { id: 'act-publish', label: 'Publish', disabled: true } }, live: null });
const notServed = publishAzure({
  publisher: destinations('xrdemoapps.z6.web.core.windows.net', { local: 'ok', azure: 'warn' }),
  result: { tone: 'error', title: 'Not served right now', message: 'Your account cannot write to xrdemoapps. Ask its owner for the "Storage Blob Data Contributor" role, then publish again.', status: true },
}, { live: [{ publisher: 'azure', label: 'xrdemoapps.z6.web.core.windows.net', url: 'https://xrdemoapps.z6.web.core.windows.net/apps/sample/', host: 'xrdemoapps.z6.web.core.windows.net/apps/sample/',
  tone: 'warn', tooltip: 'Not served right now', linkTooltip: 'https://xrdemoapps.z6.web.core.windows.net/apps/sample/', tail: '0.1.5 · now', busy: false, locked: false }] });
const models: Record<string, object> = {
  run, build, 'build-error': build, publish, 'publish-warning': publish,
  'publish-not-configured': notConfigured, 'publish-not-served': notServed, 'publish-marks': notConfigured,
  'locked-run': { ...build, lock: 'run' },
  // A Build started over out-of-date components prepares in its own job: no dialog, the step shows after the button.
  'build-preparing': { ...build, action: { button: { id: 'act-package', label: 'Build', disabled: true, busy: true }, spinner: 'Building' } },
  'build-unpublished': { ...build, platform: { ...platform, selected: 'webxr:headset' }, toggles: [], build: null, action: null,
    buildPublicationText: 'Publish this app before building for Headset.' },
  'manifest-errors': { ...base, manifest: false, tabs: null, notices: { tags: [], errors: [{ field: 'name', message: 'is required' }] } },
};

try {
  if (state === 'run-headset-installing') { await refreshHeadsetStatus(); void markHeadsetToolsInstalling(true); }
  const host = Object.assign(document.createElement('div'), { className: 'workflow-host' });
  document.querySelector('#workflow-case')!.append(host);
  installIcons(document); installDropdowns(document); installNumberSteppers(document); installRanges(document); installTooltips(document); installTabs(document);
  showBuilds({ count: 1, rows: [{ key: '/Sample.zip', file: 'Sample.zip', folder: '', title: 'Sample.zip · 0.1.5 · 1.85 GB', detail: '', tone: 'accent', className: '', animationElapsed: null }], onDelete: note('deletePackage') });
  showWorkflowCard(host, (state in headsetAnswers ? runHeadset : models[state] ?? run) as never);
  // The marks show in the open list: green live, amber needs attention, none ready.
  if (state === 'publish-marks') {
    const openList = () => {
      const button = document.querySelector<HTMLElement>('[name="publication.publisher"]')!.closest('.dropdown')!.querySelector<HTMLElement>('.dropdown-btn')!;
      if (button.getAttribute('aria-expanded') !== 'true') button.click();
    };
    openList();
    // The library grows this frame to its content, and any resize closes an open list, so open it again after each one.
    addEventListener('resize', () => requestAnimationFrame(openList));
  }
  document.documentElement.dataset.fixtureReady = 'true';
} catch (error) {
  const output = document.querySelector<HTMLElement>('#case-error')!; output.textContent = (error as Error).message; output.hidden = false;
}
