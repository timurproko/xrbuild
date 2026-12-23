import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { panelStore } from './panel-store.ts';
import { useStore } from './store.ts';
import { Icon } from './design-system/index.ts';

export type RunDockModel = { running: boolean; hidden: boolean; disabled: boolean; title: string; paused: boolean; pauseEnabled: boolean };

function RunDock({ onRun, onPause }: { onRun: () => void; onPause: () => void }) {
  const { model } = useStore(panelStore.runDock);
  if (!model) return null;
  const label = model.running ? 'Stop' : 'Start';
  const pauseLabel = model.paused ? 'Resume' : 'Pause';
  return <div className="run-project xrb-run-control" data-panel-run-control="">
    <button type="button" className="xrb-run-button" hidden={model.hidden} disabled={model.disabled} title={model.title} data-tooltip={model.title} aria-label={label} onClick={onRun}>
      <Icon name={model.running ? 'stop' : 'play'} /><span className="xrb-visually-hidden">{label}</span>
    </button>
    <button type="button" className="xrb-run-button xrb-run-pause" data-run-pause="" aria-label={pauseLabel} data-tooltip={pauseLabel} aria-pressed={model.paused} disabled={!model.pauseEnabled} onClick={onPause}>
      <Icon name="pause" /><span className="xrb-visually-hidden">Pause</span>
    </button>
    {/* The run-status controller and panel extensions update this retained DOM slot. */}
    <span id="run-state" className="xrb-run-status" role="status">Ready</span>
  </div>;
}

export function mountRunDock(dock: HTMLElement, actions: { onRun: () => void; onPause: () => void }) {
  const root = createRoot(dock);
  return (model: RunDockModel) => flushSync(() => { panelStore.runDock.publish(model); root.render(<RunDock {...actions} />); });
}
