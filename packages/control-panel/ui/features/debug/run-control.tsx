import type { Ref } from 'react';
import { Icon } from '../../design-system/components/index.ts';

/**
 * Debug Tests' run control in the page header: Start, or while a test runs Stop then Next, and the test's state. Capture
 * contributions such as the camera go after the last run button, so Next is always in the group, hidden between tests and
 * disabled in place while the step cannot move on, and the camera never moves between Stop and Next.
 */
export function TestRunControl({ running, pending, start, canAdvance, state, onStart, onStop, onNext, controlRef, badgeRef }: {
  running: boolean; pending: boolean; start: { disabled: boolean; tooltip: string }; canAdvance: boolean; state: string;
  onStart(): void; onStop(): void; onNext(): void; controlRef?: Ref<HTMLDivElement>; badgeRef?: Ref<HTMLSpanElement>;
}) {
  return <div className="ds-run-control" data-panel-run-control="" ref={controlRef}>
    <button type="button" className="ds-run-button" aria-label={running ? 'Stop' : 'Start'} data-tooltip={running ? 'Stop' : start.tooltip} disabled={pending || !running && start.disabled} onClick={running ? onStop : onStart}><Icon name={running ? 'stop' : 'play'} /></button>
    <button type="button" className="ds-run-button" hidden={!running} aria-label="Next step" data-tooltip="Next step" disabled={pending || !canAdvance} onClick={onNext}><Icon name="skip-forward" /></button>
    <span ref={badgeRef} className="ds-run-status" role="status"><span className="ds-run-status-text">{state}</span></span>
  </div>;
}
