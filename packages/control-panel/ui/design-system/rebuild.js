// Rebuild and Rebuild all with the real shared menu and progress dialog; nothing is sent anywhere and nothing builds.
import {renderNavigationMenu} from '/navigation.js';
import {rebuildProgressDialog} from '/rebuild-dialog.js';

const SIMULATED = '[DESIGN SYSTEM — SIMULATED OUTPUT]';
const JOBS = {
  // A Rebuild with nothing stale: every step is named as skipped and nothing compiles or installs.
  current: {state: 'done', title: 'rebuild app-host', lines: [SIMULATED, 'checks: 1.4 s', 'Application components are current: skipped.', 'Host and plugins are current: skipped.', 'Rebuild complete.', 'Rebuild took 1.4 s: checks 1.4 s']},
  // A Rebuild after one plugin file changed: components are prepared again, the native step is skipped.
  components: {state: 'done', title: 'rebuild app-host', lines: [SIMULATED, 'checks: 1.4 s', 'Host and plugins are current: skipped.', 'Rebuild: prepare application components…', 'component install: 0.9 s', 'application components: 16.0 s', 'Application components are ready.', 'Rebuild complete.', 'Rebuild took 17.4 s: checks 1.4 s, application components 16.0 s']},
  // Rebuild all prepares every entry from zero, in the same dialog and job.
  all: {state: 'running', title: 'rebuild all', lines: [SIMULATED, 'checks: 1.4 s', 'Rebuild: prepare application components…', 'application components: 24.1 s', 'Rebuild: compile the host and selected plugins…', 'host configure: 1.2 s', 'host compile: 4.1 s']},
};

try {
  const state = new URLSearchParams(location.search).get('state') ?? 'menu';
  if (state === 'menu') {
    // The panel menu as the Apps page draws it: Rebuild all ends it, after the pages.
    const menu = document.querySelector('#rebuild-menu');
    renderNavigationMenu(menu, {origin: location.origin, current: 'projects', tools: []});
    menu.hidden = false; menu.style.position = 'static'; menu.style.width = 'max-content';
    // Entries stay inert in the gallery.
    menu.addEventListener('click', event => event.preventDefault());
  } else if (JOBS[state]) {
    const job = {id: 1, kind: 'host-rebuild', projectId: null, startedMs: Date.now(), endedMs: null, result: null, error: null, ...JOBS[state]};
    const progress = rebuildProgressDialog({storage: {getItem: () => null, setItem() {}}});
    progress.setRecovery({cancel: async () => {}});
    progress.show(job);
  } else throw new Error('Unknown preview state.');
  document.documentElement.dataset.fixtureReady = 'true';
} catch (error) {
  const note = document.querySelector('#case-error'); note.textContent = error.message; note.hidden = false;
}
