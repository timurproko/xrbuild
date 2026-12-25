// The shared dialog templates, one per scenario: message dialogs, the loading card and the progress dialog.
// Every state is local: nothing is sent anywhere and no job runs.
import './memory-storage.ts';
import {iconSvg} from '/design-system/design-system.js';
import {rebuildProgressDialog} from '/features/console/rebuild-dialog.js';
import {preparationCard} from '/design-system/enhancers/preparation-progress.js';
import {showErrorDialog} from '/design-system/enhancers/error-dialog.js';

const SIMULATED = '[DESIGN SYSTEM — SIMULATED OUTPUT]';
const MESSAGES = {
  confirmation: ['Confirmation', 'Confirm this local example?'],
  question: ['Question', 'Enter an example value.'],
  message: ['Message', 'This is a message dialog.'],
};
const JOBS = {
  progress: {state: 'running', lines: [SIMULATED, 'Installing example components…']},
  success: {state: 'done', lines: [SIMULATED, 'Example components installed.']},
  failure: {state: 'failed', error: 'Example operation could not complete.', lines: [SIMULATED, 'error: example step failed', 'Command exited with 1']},
};

try {
  const state = new URLSearchParams(location.search).get('state') ?? 'confirmation';
  if (MESSAGES[state]) {
    const dialog = document.querySelector('#example-dialog'), [title, text] = MESSAGES[state];
    document.querySelector('#example-dialog-title').textContent = title;
    document.querySelector('#example-dialog-description').textContent = text;
    document.querySelector('#example-dialog-field').hidden = state !== 'question';
    for (const button of dialog.querySelectorAll('[data-close-dialog]')) button.addEventListener('click', () => dialog.close());
    dialog.querySelector('.xrb-dialog-close').innerHTML = iconSvg('close');
    dialog.showModal();
  } else if (state === 'error') {
    const notice = { title: 'Update needs attention', message: 'Local changes in the core would be overwritten. Reconcile them, then retry.',
      details: `${SIMULATED}\nCore: local changes would be overwritten\n  "src/panel.ts"\n  "ui/app.js"\nWorkspace: already up to date\nPending: Rebuild host` };
    const retry = () => showErrorDialog({ ...notice, retry });
    retry();
  } else if (state === 'loading') {
    // The standard loading progress, as the development command shows while it prepares a workspace.
    const card = preparationCard(document);
    document.body.append(card.element);
    card.render({at: 3, step: 'Compile the host and selected plugins.'});
  } else if (JOBS[state]) {
    const progress = rebuildProgressDialog({storage: null, idPrefix: 'xrb-example'});
    progress.show({id: 1, kind: 'desktop-setup', title: 'install example components', startedMs: Date.now(), endedMs: null, result: null, error: null, ...JOBS[state]});
  } else throw new Error('Unknown preview state.');
  document.documentElement.dataset.fixtureReady = 'true';
} catch (error) {
  const note = document.querySelector('#case-error'); note.textContent = error.message; note.hidden = false;
}
