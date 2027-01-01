// Modal fixtures use the product components without starting jobs or writing panel settings.
import './memory-storage.ts';
import { createRoot } from 'react-dom/client';
import { Button } from '/design-system/components/index.ts';
import { RunModal } from '/features/debug/run-modal.tsx';
import { installIcons, installTooltips } from '/design-system/design-system.js';
import { askIn } from '/features/apps/ask-dialog-controller.js';
import { mountAskDialog } from '/features/apps/ask-dialog.tsx';
import { openWidgetItemsDialog } from '/features/apps/debug-widget-items-dialog.tsx';
import { mountIconStudioDialog } from '/features/apps/icon-studio-dialog.tsx';
import { confirmPanelAction } from '/features/console/panel-extension-confirm.js';
import { rebuildProgressDialog, reviewPresentation, type IncomingReadRecord, type RebuildJob } from '/features/console/rebuild-dialog.ts';
import { showSessionClosed } from '/features/console/session-closed.js';
import { KeyDialog } from '/features/plugins/agents/key-dialog.tsx';
import { RELAY_PERMISSION_MESSAGE, RelayPermissionPicture } from '/features/plugins/agents/relay-permission-picture.tsx';
import { openSetupView } from '/features/hands/mesh-setup-view.js';
import { mountPresetMenu } from '/features/shell/preset-menu.js';
import { reachSaveHandler, samplePresets } from './sample-presets.ts';
import { preparationCard } from '/design-system/enhancers/preparation-progress.js';
import { showErrorDialog } from '/design-system/enhancers/error-dialog.js';

reachSaveHandler();

const SIMULATED = '[DESIGN SYSTEM — SIMULATED OUTPUT]';
const $ = (selector: string) => document.querySelector<HTMLElement>(selector);
const until = async (ready: () => boolean) => { for (let i = 0; i < 100 && !ready(); i++) await new Promise(r => setTimeout(r, 20)); };

/** The ask dialog's samples, with the words the Apps page asks them in. */
const ASKS = {
  confirmation: { title: 'Rebuild needed', message: 'A plugin changed. Rebuild the host to use it.', ok: 'Rebuild', cancel: 'Close' },
  danger: { title: 'Delete package?', message: 'sketch-1.2.0.zip (version 1.2.0) will be permanently deleted.', ok: 'Delete', danger: true },
  rename: { title: 'Rename project', input: { label: 'Name', value: 'Sketch' }, ok: 'Rename' },
  unpublish: { title: 'Stop publishing Sketch?', message: 'The published app will no longer be available.', ok: 'Stop publishing', danger: true },
  question: { title: 'New section', input: { label: 'Section name', value: '' }, ok: 'Create' },
  address: { title: 'Publish 1.2.0 version?', message: 'Sketch will be built from your current source at', address: 'https://sketch.example.org/', ok: 'Publish' },
  message: { title: 'Already live', message: 'Version 1.2.0 is the live version already.', closeOnly: true },
} as const;

const JOBS: Record<string, RebuildJob> = {
  progress: { state: 'running', lines: [SIMULATED, 'Installing example components…'] },
  success: { state: 'done', lines: [SIMULATED, 'Example components installed.'] },
  failure: { state: 'failed', error: 'Example operation could not complete.', lines: [SIMULATED, 'error: example step failed', 'Command exited with 1'] },
};

const SAMPLE_SHA = (digit: string) => digit.repeat(40);
/** A sample read: what Update lists before it runs. Core has two pull requests, Workspace one and a commit no pull request names. */
const REVIEW_READ: IncomingReadRecord = { checkedMs: Date.now(), repositories: [
  { role: 'core', state: 'ok', error: null, defaultBranch: 'main', tip: SAMPLE_SHA('a'), changes: [
    { sha: SAMPLE_SHA('a'), name: 'fix(example): keep the sample value when a row is removed', at: new Date(Date.now() - 3_600_000).toISOString(), pull: 101,
      body: 'The sample total no longer drops when a row is removed.\n\nThe row list keeps its order.' },
    { sha: SAMPLE_SHA('b'), name: 'feat(example): add a second sample tab that shows the same sample data in a table, sorted by name, with a filter for each column', at: new Date(Date.now() - 86_400_000).toISOString(), pull: 99, body: 'A second tab shows the same sample data in a table.' }] },
  { role: 'workspace', state: 'ok', error: null, defaultBranch: 'main', tip: SAMPLE_SHA('c'), changes: [
    { sha: SAMPLE_SHA('c'), name: 'docs(example): describe the sample plugin', at: new Date(Date.now() - 2 * 86_400_000).toISOString(), pull: 12, body: '' },
    { sha: SAMPLE_SHA('d'), name: 'chore(example): rename the sample folder', at: new Date(Date.now() - 20 * 86_400_000).toISOString(), pull: null, body: '' }] }] };

async function presetSave(selected = 'custom') {
  const slot = document.createElement('span');
  document.body.append(slot);
  mountPresetMenu(slot, { protectedId: 'default', label: 'Run presets', ...samplePresets(selected) });
  await until(() => !!slot.querySelector('[data-presets-button]'));
  slot.querySelector<HTMLElement>('[data-presets-button]')!.click();
  await until(() => !!document.querySelector('[data-preset-store]'));
  document.querySelector<HTMLElement>('[data-preset-store]')!.click();
  await until(() => !!document.querySelector('dialog[open]'));
}

function iconStudio() {
  const dialog = Object.assign(document.createElement('dialog'), { id: 'studio', className: 'ds-dialog' });
  document.body.append(dialog);
  mountIconStudioDialog(dialog);
  // The upload mode as icon-studio.js opens it for a project without a 3D icon: its message asks for a PNG.
  $('#studio-title')!.textContent = 'Upload image';
  $('#studio-preview-label')!.textContent = 'Image preview';
  ($('#studio-current') as HTMLImageElement).src = '/shared/app-icon-fallback.svg';
  for (const id of ['#studio-frame', '#studio-take', '#studio-reset']) $(id)!.hidden = true;
  const message = $('#studio-msg')!;
  message.hidden = false; message.dataset.kind = 'info';
  message.querySelector('.text')!.textContent = "Choose a PNG for this project's icon.";
  $('#studio-pick')!.hidden = false;
  (dialog as HTMLDialogElement).showModal();
}

function agentsKey(replace: boolean, hasKeyPage: boolean) {
  installTooltips(document);
  const host = document.createElement('div');
  document.body.append(host);
  const keys = replace ? [{ id: 'k3f9a12bc', name: 'SHOWROOM_AI', tokensMonth: 0 }] : [];
  const provider = { id: 'openai', label: 'OpenAI', enabled: true, keys, tokensMonth: 0, models: [], defaultModel: '', imageModel: '', imageModels: [], canImage: true, ready: replace };
  const catalog = { id: 'openai', label: 'OpenAI', group: 'API key', keyUrl: hasKeyPage ? 'https://platform.openai.com/api-keys' : undefined, keyPrefix: 'sk-', canImage: true } as const;
  createRoot(host).render(<KeyDialog provider={provider} catalog={catalog} replacing={replace ? 'SHOWROOM_AI' : undefined} takenNames={keys.map(key => key.name)}
    submit={async () => ({ ok: true })} onClose={() => {}} />);
}

function debugTestWaiting() {
  const root = createRoot(document.body.appendChild(document.createElement('div')));
  const part = { id: 'hands', name: 'Hands only' }, spec = { title: 'Headset Hands and Controllers', parts: [part] };
  const run = { part: part.id, current: part.id, canAdvance: true, prompt: null, instruction: 'Put on the headset' };
  root.render(<RunModal spec={spec} run={run} pending={false} answer={() => {}} />);
}

// Quest connection's Cable step while it waits up to 42 s for the Quest to read asleep, or a wait of `seconds` that runs
// its full time, to watch it reach zero and say what the step does next.
function debugTestWait(seconds?: number) {
  const root = createRoot(document.body.appendChild(document.createElement('div')));
  const spec = { title: 'Quest connection by cable and Wi-Fi', parts: [{ id: 'cable', name: 'Cable: idle, sleep, wake, Play and unplug' }, { id: 'wifi', name: 'Wi-Fi: Play on a sleeping Quest' }, { id: 'recovery', name: 'Recovery: Cable after Wi-Fi, cable left in' }] };
  const wait = seconds ? { until: Date.now() + seconds * 1000, then: 'Reading the Quest idle.' } : { until: Date.now() + 42000, upTo: true as const, then: 'No Cable yet. Reading the PC.' };
  const run = { part: 'all', current: 'cable', canAdvance: true, prompt: null, instruction: 'Cable: asleep', displayInstruction: seconds ? 'Cable: settling' : 'Cable: asleep', wait };
  root.render(<RunModal spec={spec} run={run} pending={false} answer={() => {}} />);
}

// Quest connection's Wi-Fi step on its sleep question, after the setup question it asks when this PC remembers no Quest
// over Wi-Fi: the second of the step's four substeps.
function debugTestSubsteps() {
  const root = createRoot(document.body.appendChild(document.createElement('div')));
  const spec = { title: 'Quest connection by cable and Wi-Fi', parts: [{ id: 'cable', name: 'Cable: idle, sleep, wake, Play and unplug' }, { id: 'wifi', name: 'Wi-Fi: Play on a sleeping Quest' }, { id: 'recovery', name: 'Recovery: Cable after Wi-Fi, cable left in' }] };
  const close = () => root.render(<Button onClick={debugTestSubsteps}>Reopen sample</Button>);
  const instruction = 'Unplug the USB cable, take the headset off and set it down. Do not touch it again until asked. Continue when its screen is dark.';
  const run = { part: 'all', current: 'wifi', canAdvance: true, instruction, prompt: { id: 'observation', question: instruction, recovery: false, choices: ['Screen is dark'] }, substeps: { count: 4, current: 1 } };
  root.render(<RunModal spec={spec} run={run} pending={false} answer={close} />);
}

// The longest step name of every test, Headset Render variants' eighth step, while it waits for the app's first frame.
function debugTestLongTitle() {
  const root = createRoot(document.body.appendChild(document.createElement('div')));
  const names = ['Defaults', 'Anti-aliasing On', 'Anti-aliasing Off', 'Render scale 150%', 'Foveation 0 at startup, then 1 and 0 while running', 'Foveation 1', 'Foveation 0, then 1 · Anti-aliasing Off', 'Foveation 0, then 1 · Anti-aliasing On, layer without depth', 'Anti-aliasing and Render scale while running'];
  const spec = { title: 'Headset Render variants', parts: names.map((name, i) => ({ id: `part-${i}`, name })) };
  const run = { part: 'all', current: 'part-7', canAdvance: true, prompt: null, instruction: 'The app is open on the headset but has not drawn an immersive frame yet. Put on the headset and wait for it to track you.' };
  root.render(<RunModal spec={spec} run={run} pending={false} answer={() => {}} />);
}

// App launch's last step on Browser while it moves the app from monitor to monitor.
function debugTestAppLaunch() {
  const root = createRoot(document.body.appendChild(document.createElement('div')));
  const names = ['Open app', 'Relaunch app', 'Stop while the app is launching', 'A second press while the app is launching', 'Each connected monitor in turn'];
  const spec = { title: 'App launch', parts: names.map((name, i) => ({ id: `part-${i}`, name })) };
  const run = { part: 'all', current: 'part-4', canAdvance: true, prompt: null, instruction: 'Moving the app to monitor 2 of 2.' };
  root.render(<RunModal spec={spec} run={run} pending={false} answer={() => {}} />);
}

function debugTest(initiallyBlocked: boolean) {
  const root = createRoot(document.body.appendChild(document.createElement('div')));
  const part = { id: 'library', name: 'Open from library' }, spec = { title: 'Embedded Headset package', parts: [part] };
  const close = () => root.render(<Button onClick={() => open(initiallyBlocked)}>Reopen sample</Button>);
  const open = (blocked: boolean) => {
    const instruction = blocked ? 'Connect one Quest by USB and allow debugging.' : 'First launch: is the app immersive with hands?';
    const prompt = { id: blocked ? 'preparation' : 'observation', question: instruction, recovery: blocked, choices: blocked ? ['Retry preparation','Save failure'] : ['Yes','No','Could not tell'] };
    // The observation is this step's one substep, so it shows no dots.
    const run = { part: part.id, current: blocked ? null : part.id, instruction, prompt, ...(blocked ? {} : { substeps: { count: 1, current: 0 } }),
      preparation: { steps: ['Prepare UI Kit and check USB','Build the headset package','Transfer and install','Verify the installed package'], current: 0 } };
    root.render(<RunModal spec={spec} run={run} pending={false} answer={value => blocked && value === 'Retry preparation' ? open(false) : close()} />);
  };
  open(initiallyBlocked);
}

function debugTestLayout(status: string) {
  const root = createRoot(document.body.appendChild(document.createElement('div')));
  const render = status === 'render-scale', pointer = status === 'pointer';
  const part = render ? { id:'live', name:'Anti-aliasing and Render scale while running' } : pointer ? {id:'pointer',name:'Live Pointer'} : { id:'offline', name:'Open the installed headset app and check that it still draws with Wi-Fi off' };
  const spec = { title:render?'Headset Render variants':pointer?'Live Pointer and Input':'Embedded Headset package', parts:status === 'all' ? [part,{id:'library',name:'Open from library'}] : [part] };
  const buildFailure = 'POST /api/projects/pc-headset-package-43a8e41f-e45a-4da0-8c8d-a5a2cac4daf1/package answered 409: The workspace packages no longer match its lockfile, so plugin packagers may not load. Press Rebuild to install them.';
  const unexpected = 'POST /api/projects/sample/package answered 502: Packaging operation ended without a result.';
  const instruction = status === 'conflict' ? buildFailure : status === 'failed' ? unexpected : status === 'done' ? 'Measurements recorded.' : render ? 'changing Render scale to 150% while the app runs.' : pointer ? 'Controller Off: the controller models should go, leaving their rays. When did it change?' : 'Building the embedded test package.';
  const displayInstruction = render ? 'Render scale: 150%' : pointer ? 'When do the models disappear?' : undefined;
  const prompt = pointer ? {id:'observe',question:displayInstruction!,choices:['Within a second','Took longer','Did not change','Could not tell'],settings:'Controller: Off'} : status === 'conflict' ? { id:'prepare',question:instruction,choices:['Retry preparation','Save failure'],recovery:true } : null;
  const preparation = { steps:['Prepare UI Kit and check USB','Build the headset package','Transfer and install','Verify the installed package'],current:status === 'done' ? 3 : 1 };
  const close = () => root.unmount();
  const answer = (value: string) => {
    if (status !== 'conflict' || value !== 'Retry preparation') return close();
    const question = 'First launch: is the app immersive with hands?';
    root.render(<RunModal spec={spec} run={{part:part.id,current:part.id,instruction:question,prompt:{id:'observation',question,choices:['Yes','No','Could not tell']}}} pending={false} answer={close} />);
  };
  root.render(<RunModal spec={spec} run={{ check:render||pointer ? undefined : 'headset-package', part:status === 'all' ? 'all' : part.id, current:render||pointer?part.id:null, preparation, instruction, displayInstruction, prompt, diagnostic:status === 'failed' ? instruction : undefined, canAdvance:render }} pending={false} answer={answer} />);
}

try {
  installIcons(document);
  const state = new URLSearchParams(location.search).get('state') ?? 'confirmation';
  if (state in ASKS) {
    const dialog = Object.assign(document.createElement('dialog'), { id: 'ask', className: 'ds-dialog ask' });
    document.body.append(dialog);
    mountAskDialog(dialog);
    void askIn($, ASKS[state as keyof typeof ASKS]);
  } else if (state === 'extension') {
    void confirmPanelAction(document, { title: 'Stop the running app?', message: 'Sketch is running on the headset. Stop it to rebuild.', ok: 'Stop', danger: true });
  } else if (state === 'relay-permissions' || state === 'relay-permissions-long') {
    const message = RELAY_PERMISSION_MESSAGE;
    void confirmPanelAction(document, { title: 'Allow relay permissions?', message: state.endsWith('-long')
      ? `${message}\n\n${'https://example.test/permission/'.padEnd(210, 'x')}` : message, extraContent: <RelayPermissionPicture />, ok: 'Allow', cancel: 'Cancel' });
  } else if (state === 'sign-out') {
    void confirmPanelAction(document, { title: 'Sign out of Cloudflare?', message: 'Your keys stay in your Cloudflare account. Apps on this PC that use them stop working until you sign in again.', ok: 'Sign out', danger: true });
  } else if (state === 'mesh-setup') {
    void openSetupView({ adapter: { title: 'Install hand mesh', plan: async () => ({ message: 'Ready to install the sample mesh.', output: SIMULATED }),
      install: async () => ({ done: true }), error: () => ({ message: 'Sample setup failed.' }) } });
  } else if (state === 'error' || state === 'error-plain' || state === 'error-restart') {
    const notice = { title: 'Update needs attention', message: 'Local changes in the core would be overwritten. Reconcile them, then retry.',
      details: `${SIMULATED}\nCore: local changes would be overwritten\n  "src/panel.ts"\n  "ui/app.js"\nWorkspace: already up to date\nPending: Rebuild host` };
    if (state === 'error-plain') showErrorDialog({ title: notice.title, message: notice.message });
    else if (state === 'error-restart') showErrorDialog({ ...notice, restart: () => {} });
    else { const retry = () => showErrorDialog({ ...notice, retry }); retry(); }
  } else if (state === 'loading') {
    // The progress the development command shows while it prepares a workspace.
    const card = preparationCard(document);
    document.body.append(card.element);
    card.render({ at: 3, step: 'Compile the host and selected plugins.' });
  } else if (state === 'update-checking' || state === 'update-review') {
    rebuildProgressDialog({ storage: null, idPrefix: 'ds-example' }).showReview(reviewPresentation(state === 'update-checking' ? { phase: 'checking' } : { phase: 'result', read: REVIEW_READ }), {});
  } else if (state in JOBS) {
    const progress = rebuildProgressDialog({ storage: null, idPrefix: 'ds-example' });
    progress.show({ id: 1, kind: 'desktop-setup', title: 'install example components', error: null, ...JOBS[state] });
  } else if (state === 'session-closed') {
    showSessionClosed(document, 'http://127.0.0.1:5173');
  } else if (['agents-key', 'agents-key-replace', 'agents-key-no-page', 'agents-key-replace-no-page'].includes(state)) {
    agentsKey(state.includes('-replace'), !state.endsWith('-no-page'));
  } else if (state === 'preset-save' || state === 'preset-save-overwrite') {
    await presetSave(state === 'preset-save' ? 'custom' : 'studio');
  } else if (state === 'icon-studio') {
    iconStudio();
  } else if (state === 'test-waiting') {
    debugTestWaiting();
  } else if (state === 'test-wait' || state.startsWith('test-wait-')) {
    debugTestWait(Number(state.slice('test-wait-'.length)) || undefined);
  } else if (state === 'test-substeps') {
    debugTestSubsteps();
  } else if (state === 'test-long-title') {
    debugTestLongTitle();
  } else if (state === 'test-app-launch') {
    debugTestAppLaunch();
  } else if (state === 'test-preparation' || state === 'test-observation') {
    debugTest(state === 'test-preparation');
  } else if (state.startsWith('test-layout-')) {
    debugTestLayout(state.slice('test-layout-'.length));
  } else if (state === 'widget-items') {
    openWidgetItemsDialog({ title: 'Hands widget', items: [{ key: 'fps', label: 'Frame rate' }, { key: 'latency', label: 'Latency' }, { key: 'joints', label: 'Tracked joints' }], hidden: ['latency'], onChange() {} });
  } else throw new Error('Unknown preview state.');
  document.documentElement.dataset.fixtureReady = 'true';
} catch (error) {
  const note = $('#case-error')!; note.textContent = (error as Error).message; note.hidden = false;
}
