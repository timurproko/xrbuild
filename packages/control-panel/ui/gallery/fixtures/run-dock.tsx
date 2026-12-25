// The Apps header's run dock with sample state: stopped, and running. Its buttons press nothing.
import './memory-storage.ts';
import { installIcons, installTooltips } from '/design-system/design-system.js';
import { mountRunDock } from '/features/apps/run-dock.tsx';

try {
  const running = new URLSearchParams(location.search).get('state') === 'running';
  installIcons(document); installTooltips(document);
  const publish = mountRunDock(document.querySelector<HTMLElement>('#run-dock')!, { onRun() {}, onPause() {} });
  publish({ running, hidden: false, disabled: false, title: running ? 'Stop the app' : 'Run the app', paused: false, pauseEnabled: running });
  const status = document.querySelector<HTMLElement>('#run-state')!;
  status.textContent = running ? 'Running' : 'Ready';
  status.dataset.tone = running ? 'live' : 'idle';
  document.documentElement.dataset.fixtureReady = 'true';
} catch (error) {
  const note = document.querySelector<HTMLElement>('#case-error')!; note.textContent = (error as Error).message; note.hidden = false;
}
