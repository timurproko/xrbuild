// The panel's modals, each opened by the code the app runs for it: the ask dialog, the error dialog, the job and
// preparation progress, Session closed, the Agents key dialog, the preset save dialog, the icon studio and the widget
// items dialog. Every state is local: nothing is sent anywhere and no job runs.
import './memory-storage.ts';
import { createRoot } from 'react-dom/client';
import { installIcons } from '/design-system/design-system.js';
import { askIn } from '/features/apps/ask-dialog-controller.js';
import { mountAskDialog } from '/features/apps/ask-dialog.tsx';
import { openWidgetItemsDialog } from '/features/apps/debug-widget-items-dialog.tsx';
import { mountIconStudioDialog } from '/features/apps/icon-studio-dialog.tsx';
import { confirmPanelAction } from '/features/console/panel-extension-confirm.js';
import { rebuildProgressDialog, type RebuildJob } from '/features/console/rebuild-dialog.js';
import { showSessionClosed } from '/features/console/session-closed.js';
import { KeyDialog } from '/features/plugins/agents/key-dialog.tsx';
import { mountPresetMenu, type PresetView } from '/features/shell/preset-menu.js';
import { preparationCard } from '/design-system/enhancers/preparation-progress.js';
import { showErrorDialog } from '/design-system/enhancers/error-dialog.js';

const SIMULATED = '[DESIGN SYSTEM — SIMULATED OUTPUT]';
const $ = (selector: string) => document.querySelector<HTMLElement>(selector);
const until = async (ready: () => boolean) => { for (let i = 0; i < 100 && !ready(); i++) await new Promise(r => setTimeout(r, 20)); };

/** The ask dialog's samples, with the words the Apps page asks them in. */
const ASKS = {
  confirmation: { title: 'Rebuild needed', message: 'A plugin changed. Rebuild the host to use it.', ok: 'Rebuild', cancel: 'Close' },
  danger: { title: 'Delete package?', message: 'sketch-1.2.0.zip (version 1.2.0) will be permanently deleted.', ok: 'Delete', danger: true },
  question: { title: 'New section', input: { label: 'Section name', value: '' }, ok: 'Create' },
  address: { title: 'Publish 1.2.0 version?', message: 'Sketch will be built from your current source at', address: 'https://sketch.example.org/', ok: 'Publish' },
  message: { title: 'Already live', message: 'Version 1.2.0 is the live version already.', closeOnly: true },
} as const;

const JOBS: Record<string, RebuildJob> = {
  progress: { state: 'running', lines: [SIMULATED, 'Installing example components…'] },
  success: { state: 'done', lines: [SIMULATED, 'Example components installed.'] },
  failure: { state: 'failed', error: 'Example operation could not complete.', lines: [SIMULATED, 'error: example step failed', 'Command exited with 1'] },
};

async function presetSave(selected = 'custom') {
  const slot = document.createElement('span');
  document.body.append(slot);
  const view: PresetView = { presets: [{ id: 'default', name: 'Default' }, { id: 'studio', name: 'Studio' }], selected };
  mountPresetMenu(slot, { protectedId: 'default', label: 'Run presets', load: async () => view, mutate: async () => view, reset: async () => {} });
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

function agentsKey(replace: boolean) {
  const host = document.createElement('div');
  document.body.append(host);
  const provider = { id: 'openai', label: 'OpenAI', enabled: true, key: { state: replace ? 'saved' : 'none' }, tokensMonth: 0, models: [], defaultModel: '', imageModel: '', imageModels: [], canImage: true, ready: replace } as const;
  const catalog = { id: 'openai', label: 'OpenAI', group: 'API key', keyUrl: 'platform.openai.com/api-keys', keyPrefix: 'sk-', canImage: true } as const;
  createRoot(host).render(<KeyDialog provider={{ ...provider, key: { ...provider.key }, models: [], imageModels: [] }} catalog={catalog} replace={replace}
    storage={{ label: 'Windows Credential Manager', note: 'Only this Windows account can read it.' }} submit={async () => ({ ok: true })} onClose={() => {}} />);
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
  } else if (state in JOBS) {
    const progress = rebuildProgressDialog({ storage: null, idPrefix: 'ds-example' });
    progress.show({ id: 1, kind: 'desktop-setup', title: 'install example components', error: null, ...JOBS[state] });
  } else if (state === 'session-closed') {
    showSessionClosed(document, 'http://127.0.0.1:5173');
  } else if (state === 'agents-key' || state === 'agents-key-replace') {
    agentsKey(state === 'agents-key-replace');
  } else if (state === 'preset-save' || state === 'preset-save-overwrite') {
    await presetSave(state === 'preset-save' ? 'custom' : 'studio');
  } else if (state === 'icon-studio') {
    iconStudio();
  } else if (state === 'widget-items') {
    openWidgetItemsDialog({ title: 'Hands widget', items: [{ key: 'fps', label: 'Frame rate' }, { key: 'latency', label: 'Latency' }, { key: 'joints', label: 'Tracked joints' }], hidden: ['latency'], onChange() {} });
  } else throw new Error('Unknown preview state.');
  document.documentElement.dataset.fixtureReady = 'true';
} catch (error) {
  const note = $('#case-error')!; note.textContent = (error as Error).message; note.hidden = false;
}
