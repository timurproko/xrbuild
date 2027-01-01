import { useEffect, useState } from 'react';
import { Button, Countdown, DragHandle, Flex, Input, Stack, StepDots, useCountdown } from '../../design-system/components/index.ts';
import { DialogHeader, useFloatingDialog } from '../../design-system/composites/index.ts';
import { SidebarStatusDot } from '../../design-system/composites/sidebar-list.tsx';
import type { CheckItem, CheckRun } from '../../shared/models/debug-tests.ts';
import { testDialogMessage } from './test-message.ts';
import { testStatus } from './test-status.ts';

type ModalRun = Pick<CheckRun,'part'|'current'|'appRun'|'stopping'|'instruction'|'prompt'|'canAdvance'|'substeps'|'diagnostic'|'displayInstruction'|'wait'> & Partial<Pick<CheckRun,'id'|'check'>>;

/** `clock` is the panel's clock minus this page's, so a wait counts down to the panel's own deadline. */
export function RunModal({ run, spec, pending, answer, clock = 0 }: { run: ModalRun; spec: Pick<CheckItem,'title'|'parts'>; pending:boolean; answer(text:string):void; clock?: number }) {
  const [custom, setCustom] = useState(false), [text, setText] = useState('');
  useEffect(()=>{setCustom(false);setText('');},[run.prompt?.id]);
  const parts = run.part === 'all' ? spec.parts : spec.parts.filter(p=>p.id === run.part), pos = parts.findIndex(p=>p.id === run.current);
  const blocked = !!run.prompt?.recovery;
  // The step count belongs to the whole test, so it sits in the header under the title; the substep dots belong to the
  // current step, so they sit above its instruction.
  const dots = pos >= 0 && run.substeps && run.substeps.count > 1 ? run.substeps : undefined;
  const status = testStatus(run);
  const failed = blocked || (!!run.diagnostic && run.diagnostic === run.instruction);
  // The window holds only the test: what it needs installed, built or prepared was ready before Play, under the page's
  // Prerequisites, so its first page is the first step.
  // A timed wait counts down beside its line; at zero a step still working says what it does next instead of 0:00.
  const wait = failed ? undefined : run.wait, left = useCountdown(wait?.until, clock);
  const message = wait && left === 0 ? wait.then : !failed && run.displayInstruction ? run.displayInstruction
    : testDialogMessage(run.instruction, failed, !!run.prompt && !blocked);
  // The page is hidden behind the test, but its header, status bar and drawer stay live: Stop and Next sit in the header's
  // run control, so the title has the header's full width, and capture and Recordings work while the test runs.
  const dialog = useFloatingDialog({ scaleKey: 'panel.test-window-scale' });
  return <dialog className="ds-dialog ds-dialog-small" closedby="none" aria-labelledby="test-run-title" onCancel={e=>e.preventDefault()} ref={dialog}>
    <div className="ds-dialog-frame"><DialogHeader close={null}>
      <DragHandle label="Move the test dialog; use arrow keys" />
      <Flex direction="column" align="stretch" gap={8}><h3 id="test-run-title"><span className="ds-help">{spec.title}</span><strong className="ds-dialog-title">{parts[Math.max(pos,0)].name}</strong></h3>
        <span className="muted">{`Step ${Math.max(pos,0)+1} of ${parts.length}`}</span></Flex>
      <span className="pill"><SidebarStatusDot inline phase={blocked ? 'paused' : status.dot} label={blocked ? 'Blocked' : status.dot === 'paused' ? 'Waiting for you' : status.label} /></span>
    </DialogHeader>
      <Stack>
      {dots && <StepDots count={dots.count} current={dots.current} />}
      <Flex gap={12} align="start" justify="between" wrap={false}><p className="ds-dialog-instruction" role="status">{!failed && run.prompt?.settings && <>{run.prompt.settings}<br /></>}{message}</p>
        {wait && !!left && <Countdown seconds={left} upTo={wait.upTo} />}</Flex>
      {blocked && pos < 0 && <p>The selected part has not started.</p>}</Stack>
      {run.prompt && <Stack><Flex gap={8}>{run.prompt.choices.map(option=><Button size="lg" key={option} disabled={pending} onClick={()=>answer(option)}>{option}</Button>)}
      {run.prompt.other && <Button size="lg" disabled={pending} onClick={()=>setCustom(true)}>Other</Button>}</Flex>
      {custom && <form onSubmit={e=>{e.preventDefault();if(text.trim())answer(text.trim());}}><Flex gap={8}><Input aria-label="What did you see?" placeholder="What did you see?" autoFocus value={text} maxLength={40} onChange={e=>setText(e.target.value)} /><Button type="submit" disabled={pending || !text.trim()}>Record</Button></Flex></form>}</Stack>}
    </div>
    <div className="ds-dialog-resize-rail"><button type="button" className="ds-icon-button ds-dialog-resize" data-no-tooltip aria-label="Resize the test window; drag, or use the arrow keys" /></div></dialog>;
}
