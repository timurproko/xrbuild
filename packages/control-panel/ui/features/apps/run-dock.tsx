import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { panelStore } from '../../state/panel-store.ts';
import { useStore } from '../../state/store.ts';
import { Icon } from '../../design-system/components/index.ts';
import type { RunDockModel } from '../../state/models/page-view-models.ts';


function RunDock({ onRun, onPause }: { onRun: () => void; onPause: () => void }) {
  const { model } = useStore(panelStore.runDock);
  if (!model) return null;
  const label = model.running ? 'Stop' : 'Start';
  const pauseLabel = model.paused ? 'Resume' : 'Pause';
  return <div className="run-project ds-run-control" data-panel-run-control="">
    <button type="button" className="ds-run-button" hidden={model.hidden} disabled={model.disabled} title={model.title} data-tooltip={model.title} aria-label={label} onClick={onRun}>
      <Icon name={model.running ? 'stop' : 'play'} /><span className="ds-visually-hidden">{label}</span>
    </button>
    <button type="button" className="ds-run-button ds-run-pause" data-run-pause="" aria-label={pauseLabel} data-tooltip={pauseLabel} aria-pressed={model.paused} disabled={!model.pauseEnabled} onClick={onPause}>
      <Icon name="pause" /><span className="ds-visually-hidden">Pause</span>
    </button>
    {/* The run-status controller and panel extensions update this retained DOM slot. */}
    <span id="run-state" className="ds-run-status" role="status"><span className="ds-run-status-text">Ready</span></span>
  </div>;
}

export function mountRunDock(dock: HTMLElement, actions: { onRun: () => void; onPause: () => void }) {
  const root = createRoot(dock);
  return (model: RunDockModel) => flushSync(() => { panelStore.runDock.publish(model); root.render(<RunDock {...actions} />); });
}
