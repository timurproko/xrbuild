import type { Ref } from 'react';
import { Icon } from '../../design-system/components/index.ts';

/**
 * Debug Tests' run control in the page header: Start, or while a test runs Stop then Next, and the test's state. Capture
 * contributions such as the camera go after the last run button, so Next is always in the group, disabled in place between tests and
 * while the step cannot move on, and the camera never moves between Stop and Next.
 */
export function TestRunControl({ running, pending, start, canAdvance, state, onStart, onStop, onNext, controlRef, badgeRef }: {
  running: boolean; pending: boolean; start: { disabled: boolean; tooltip: string }; canAdvance: boolean; state: string;
  onStart(): void; onStop(): void; onNext(): void; controlRef?: Ref<HTMLDivElement>; badgeRef?: Ref<HTMLSpanElement>;
}) {
  // Always drawn, so the bar keeps one width and place from idle through launching, running and stopping.
  const reason = canAdvance && !pending ? null : !running ? 'Next step is available while a test runs' : 'Next step is available while a wait or measurement can be moved on';
  return <div className="ds-run-control" data-panel-run-control="" ref={controlRef}>
    <button type="button" className="ds-run-button" aria-label={running ? 'Stop' : 'Start'} data-tooltip={running ? 'Stop' : start.tooltip} disabled={pending || !running && start.disabled} onClick={running ? onStop : onStart}><Icon name={running ? 'stop' : 'play'} /></button>
    <button type="button" className="ds-run-button" aria-label="Next step" aria-describedby={reason ? 'test-next-reason' : undefined} data-tooltip="Next step" disabled={pending || !canAdvance} onClick={onNext}><Icon name="skip-forward" />{reason && <span id="test-next-reason" className="ds-visually-hidden">{reason}</span>}</button>
    <span ref={badgeRef} className="ds-run-status" role="status"><span className="ds-run-status-text">{state}</span></span>
  </div>;
}
