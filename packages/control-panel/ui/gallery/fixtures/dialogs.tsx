// Modal fixtures use the product components without starting jobs or writing panel settings.
import './memory-storage.ts';
import { createRoot } from 'react-dom/client';
import { Button } from '/design-system/components/index.ts';
import { RunModal, type RunResult } from '/features/debug/run-modal.tsx';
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
  // A download or install that accepts terms: one sentence with the terms linked in it, the rest in the log block.
  terms: { title: 'Download voice models?', message: 'Download 725.3 MB and accept the Gemma Terms of Use.', link: 'https://ai.google.dev/gemma/terms', linkLabel: 'Gemma Terms of Use',
    details: 'Speech packs 97.5 MB: en-ru-uk (33.4 MB), pl-cs-sk (31.8 MB), fr-de (32.3 MB)\nCommands model and tokenizer (FunctionGemma 270M) 590.8 MB\n\nTinyASR is Apache-2.0. FunctionGemma is provided under the Gemma Terms of Use.\nThe files are shared by voice apps on this PC.', ok: 'Download' },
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

// The Debug Test window, one sample for each kind of screen it shows (docs/pc-checks.md, The test window). Every sample
// draws the real window with a run as the panel reports it: no headset is used and no answer is saved.
type Spec = { title: string; parts: { id: string; name: string }[] };
const steps = (title: string, names: string[]): Spec => ({ title, parts: names.map((name, i) => ({ id: `part-${i}`, name })) });
const CONNECTION = steps('Quest connection by cable and Wi-Fi', ['Cable: idle, sleep, wake, Play and unplug', 'Wi-Fi: Play on a sleeping Quest', 'Recovery: Cable after Wi-Fi, cable left in']);
const PACKAGE = steps('Embedded Headset package', ['Open from library', 'Open with Wi-Fi off', 'Still serving after 10 minutes']);
const LAUNCH = steps('App launch', ['Open app', 'Relaunch app', 'Stop while the app is launching', 'A second press while the app is launching', 'Each connected monitor in turn']);
type Run = Parameters<typeof RunModal>[0]['run'];
const idle = { canAdvance: true, prompt: null } as const;
const question = (text: string, choices = ['Yes', 'No'], other = true, settings?: string) => ({ id: 'observation', question: text, recovery: false, choices, other, settings });

let shown: { root: ReturnType<typeof createRoot>; host: HTMLElement } | undefined;
function mount(spec: Spec, run: Run, result?: RunResult['outcome'], answer?: (value: string) => void) {
  // One sample window at a time: an answer that moves to another sample replaces it.
  if (shown) { shown.root.unmount(); shown.host.remove(); }
  const host = document.body.appendChild(document.createElement('div')), root = createRoot(host);
  shown = { root, host };
  const close = () => root.render(<Button onClick={() => mount(spec, run, result, answer)}>Reopen sample</Button>);
  root.render(<RunModal spec={spec} run={run} pending={false} answer={value => answer ? answer(value) : close()} result={result ? { outcome: result, close } : undefined} />);
}

/** A timed wait of `seconds` that runs its full time, or Quest connection's wait of up to 42 s that can end sooner. */
function debugTestWait(seconds?: number) {
  const wait = seconds ? { until: Date.now() + seconds * 1000, then: 'Reading the Quest idle.' } : { until: Date.now() + 42000, upTo: true as const, then: 'No Cable yet. Reading the PC.' };
  mount(CONNECTION, { part: 'all', current: 'part-0', ...idle, instruction: 'Cable: asleep', displayInstruction: seconds ? 'Cable: settling' : 'Cable: asleep', wait, substeps: { count: 12, current: 1, step: { from: 0, count: 5 } } });
}

// A step name as long as any test's, Headset Render variants' eighth step, while it waits for the app's first frame.
function debugTestLongTitle() {
  const names = ['Defaults', 'Anti-aliasing On', 'Anti-aliasing Off', 'Render scale 150%', 'Foveation 0 at startup, then 1 and 0 while running', 'Foveation 1', 'Foveation 0, then 1 · Anti-aliasing Off', 'Foveation 0, then 1 · Anti-aliasing On, layer without depth', 'Anti-aliasing and Render scale while running'];
  mount(steps('Headset Render variants', names), { part: 'all', current: 'part-7', ...idle, instruction: 'The app is open on the headset but has not drawn an immersive frame yet. Put on the headset and wait for it to track you.' });
}

function debugTestSample(kind: string) {
  const sleep = 'Unplug the USB cable, take the headset off and set it down. Do not touch it again until asked. Continue when its screen is dark.';
  const hands = steps('Headset Hands and Controllers', ['Hands only', 'Controllers only', 'Hands and controllers']);
  const sync = steps('Sync render with tracking', ['On for 60 s, then off for 40 s']);
  const hold = 'No hand seen yet. Hold one hand in front of the cameras and keep it moving.';
  const failure = 'Headset package did not finish: the app did not draw on the Quest within 90 s.';
  const reached = { completed: ['part-0', 'part-1'], steps: { 'part-0': 'recorded' as const, 'part-1': 'recorded' as const } };
  switch (kind) {
    // The engine's words reach the window through test-message.ts, which turns each into one short status.
    case 'working': return mount(LAUNCH, { part: 'all', current: 'part-4', ...idle, instruction: 'Each connected monitor in turn on desktop. Moving the app to monitor 2 of 2.', substeps: { count: 5, current: 4, step: { from: 4, count: 1 } } });
    case 'waiting': return mount(steps('Headset Hands and Controllers', ['Hands only']), { part: 'part-0', current: 'part-0', ...idle, instruction: 'Put on the headset' });
    case 'question': return mount(hands, { part: 'all', current: 'part-1', canAdvance: true, instruction: 'Point at a button. Is the dot on it?', prompt: question('Point at a button. Is the dot on it?'), substeps: { count: 12, current: 4, step: { from: 3, count: 5 } } });
    case 'observation': {
      const ask = (text: string, current: number, answer?: () => void) => mount(PACKAGE, { part: 'part-0', current: 'part-0', canAdvance: true, instruction: text,
        prompt: question(text, ['Yes', 'No'], false), substeps: { count: 2, current, step: { from: 0, count: 2 } } }, undefined, answer);
      return ask('Can you see the room?', 0, () => ask('Can you see your hands?', 1));
    }
    case 'wifi-instruction': return mount(steps('Quest connection over Wi-Fi', ['Wi-Fi']), { part: 'part-0', current: 'part-0', ...idle, instruction: 'Unplug the USB cable', substeps: { count: 5, current: 0, step: { from: 0, count: 5 } } });
    case 'substeps': return mount(CONNECTION, { part: 'all', current: 'part-1', canAdvance: true, instruction: sleep, prompt: question(sleep), substeps: { count: 13, current: 6, step: { from: 5, count: 5 } } });
    case 'instruction': return mount(sync, { part: 'all', current: 'part-0', ...idle, instruction: 'Sync render with tracking ON (Render 72, Tracking 30, Rate step 2) for 60 seconds. Sit in front of the display and keep one hand moving.', displayInstruction: 'Sync render with tracking: On', wait: { until: Date.now() + 60000, then: 'Switching Sync render with tracking off' } });
    case 'setting': return mount(steps('Live Pointer and Input', ['Live Pointer', 'Controllers only']), { part: 'all', current: 'part-0', canAdvance: true, instruction: 'Did the dot become a ring within a second?', prompt: question('Did the dot become a ring within a second?', ['Yes', 'No'], true, 'Dot Style: Ring') });
    // 33 dots do not fit beside the count at this width, so the step line shows the current step's own 21.
    case 'long-row': return mount(steps('Live Pointer and Input', ['Live Pointer', 'Controllers only']), { part: 'all', current: 'part-0', canAdvance: true, instruction: 'Did the dot become a ring within a second?', prompt: question('Did the dot become a ring within a second?'), substeps: { count: 33, current: 24, step: { from: 12, count: 21 } } });
    case 'confirm': return mount(steps('Play on a sleeping headset', ['Wake on Play and check after a timed wait']), { part: 'part-0', current: 'part-0', canAdvance: true, instruction: 'Take the headset off and let it fall asleep. Continue when its screen is dark.', prompt: { id: 'wait', question: 'Take the headset off and let it fall asleep.', recovery: false, choices: ['Screen is dark'] } });
    case 'broken': {
      const retry = () => mount(PACKAGE, { part: 'all', current: 'part-0', canAdvance: true, instruction: 'First launch: is the app immersive with hands?', prompt: question('First launch: is the app immersive with hands?') });
      return mount(PACKAGE, { part: 'all', current: null, canAdvance: true, instruction: failure, prompt: { id: 'preparation', question: failure, recovery: true, choices: ['Relaunch step', 'Save failure'] } }, undefined, value => value === 'Relaunch step' ? retry() : undefined);
    }
    case 'conflict': return mount(PACKAGE, { part: 'all', current: null, canAdvance: true, instruction: 'POST /api/projects/pc-headset-package/package answered 409: The workspace packages no longer match its lockfile, so plugin packagers may not load. Press Rebuild to install them.', prompt: { id: 'preparation', question: 'Package build failed', recovery: true, choices: ['Retry preparation', 'Save failure'] } });
    case 'unknown': return mount(PACKAGE, { part: 'all', current: null, canAdvance: true, instruction: 'POST /api/projects/sample/package answered 502: Packaging operation ended without a result.', prompt: { id: 'preparation', question: 'Package build failed', recovery: true, choices: ['Retry preparation', 'Save failure'] } });
    case 'problem': return mount(sync, { part: 'all', current: 'part-0', ...idle, instruction: hold, diagnostic: hold });
    case 'done': return mount(PACKAGE, { part: 'all', current: 'part-2', ...idle, instruction: '', completed: ['part-0', 'part-1', 'part-2'], steps: { ...reached.steps, 'part-2': 'recorded' } }, 'recorded');
    case 'recorder-video-failed': return mount(steps('Recorder video', ['Video']), { part: 'part-0', current: 'part-0', ...idle, instruction: 'Video h264 2D: coded 1920×1080, not the display’s 720×810. Video hevc 2D: coded 1920×1080, not the display’s 720×810.', steps: { 'part-0': 'failed' } }, 'failed');
    case 'failed': return mount(LAUNCH, { part: 'all', current: 'part-2', ...idle, instruction: 'App launch on desktop failed: Stop while launching: the app started after Stop.', ...reached, steps: { ...reached.steps, 'part-2': 'failed' }, substeps: { count: 5, current: 2, step: { from: 2, count: 1 } } }, 'failed');
    case 'incomplete': return mount(PACKAGE, { part: 'all', current: 'part-2', ...idle, instruction: 'Required observations are missing: Still serving after 10 minutes.', ...reached, steps: { ...reached.steps, 'part-2': 'incomplete' } }, 'incomplete');
    case 'lost': return mount(steps('Voice microphone in the headset', ['Microphone, speech and Push to talk']), { part: 'part-0', current: 'part-0', ...idle, instruction: 'Android platform-tools (adb) are missing. See Prerequisites, then start again.', steps: { 'part-0': 'failed' } }, 'failed');
    default: throw new Error('Unknown test window sample.');
  }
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
  } else if (state === 'test-wait' || state.startsWith('test-wait-')) {
    debugTestWait(Number(state.slice('test-wait-'.length)) || undefined);
  } else if (state === 'test-package-build') {
    rebuildProgressDialog({ storage: null, idPrefix: 'ds-example' }).show({ id: 1, state: 'failed', kind: 'test-preparation', title: 'Build the test app package',
      error: 'Package build failed: Project settings changed during Build. Review them and try again.', lines: [SIMULATED, 'Package job: Failed.'] });
  } else if (state === 'test-long-title') {
    debugTestLongTitle();
  } else if (state.startsWith('test-')) {
    debugTestSample(state.slice('test-'.length));
  } else if (state === 'widget-items') {
    openWidgetItemsDialog({ title: 'Hands widget', items: [{ key: 'fps', label: 'Frame rate' }, { key: 'latency', label: 'Latency' }, { key: 'joints', label: 'Tracked joints' }], hidden: ['latency'], onChange() {} });
  } else throw new Error('Unknown preview state.');
  document.documentElement.dataset.fixtureReady = 'true';
} catch (error) {
  const note = $('#case-error')!; note.textContent = (error as Error).message; note.hidden = false;
}
