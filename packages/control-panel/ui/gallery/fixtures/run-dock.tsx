// The Apps header's run dock with sample state: stopped, and running. Debug Tests' run control while a test runs: Next
// step ready, and disabled while a question waits for its answer. Their buttons press nothing.
import './memory-storage.ts';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { installIcons, installTooltips } from '/design-system/design-system.js';
import { mountRunDock } from '/features/apps/run-dock.tsx';
import { TestRunControl } from '/features/debug/run-control.tsx';

try {
  const state = new URLSearchParams(location.search).get('state');
  installIcons(document); installTooltips(document);
  const dock = document.querySelector<HTMLElement>('#run-dock')!;
  if (state === 'test-next' || state === 'test-question') {
    const press = () => {};
    const root = createRoot(dock);
    flushSync(() => root.render(<TestRunControl running pending={false} start={{ disabled: false, tooltip: 'Start' }} canAdvance={state === 'test-next'} state="Running" onStart={press} onStop={press} onNext={press} />));
  } else {
    const running = state === 'running';
    const publish = mountRunDock(dock, { onRun() {}, onPause() {} });
    publish({ running, hidden: false, disabled: false, title: running ? 'Stop the app' : 'Run the app', paused: false, pauseEnabled: running });
    const status = document.querySelector<HTMLElement>('#run-state')!;
    status.textContent = running ? 'Running' : 'Ready';
    status.dataset.tone = running ? 'live' : 'idle';
  }
  document.documentElement.dataset.fixtureReady = 'true';
} catch (error) {
  const note = document.querySelector<HTMLElement>('#case-error')!; note.textContent = (error as Error).message; note.hidden = false;
}
