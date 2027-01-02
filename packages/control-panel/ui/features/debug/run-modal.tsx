import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Badge, Button, Countdown, DragHandle, Flex, Input, Notice, Spinner, Stack, StepDots, useCountdown } from '../../design-system/components/index.ts';
import { DialogHeader, useFloatingDialog } from '../../design-system/composites/index.ts';
import { SidebarStatusDot } from '../../design-system/composites/sidebar-list.tsx';
import type { CheckItem, CheckRun } from '../../shared/models/debug-tests.ts';
import { asksToAct, testDialogMessage, testProblem } from './test-message.ts';
import { testStatus } from './test-status.ts';

type ModalRun = Pick<CheckRun,'part'|'current'|'appRun'|'stopping'|'instruction'|'prompt'|'canAdvance'|'substeps'|'diagnostic'|'displayInstruction'|'wait'> & Partial<Pick<CheckRun,'id'|'check'|'steps'|'completed'>>;

/** A test that ended by itself: the window stays on what it found until Close. */
export interface RunResult { outcome: 'recorded' | 'failed' | 'incomplete' | 'interrupted'; close(): void }

const BADGE = { recorded: { text: 'Done', tone: 'ok' }, failed: { text: 'Failed', tone: 'err' }, incomplete: { text: 'Incomplete', tone: 'warn' }, interrupted: { text: 'Interrupted', tone: 'err' } } as const;
/** A dot and the gap after it, as the step dots draw them (design-system.css), to tell whether the whole row fits. */
const DOT = 8, GAP = 6;
/** A button that keeps the person's attention on what the run needs: the engine's two retry words are one. */
const RETRY = /^(?:Retry preparation|Relaunch step|Try again)$/;
const long = (text: string) => text.length > 280 ? `${text.slice(0, 277)}…` : text;

/** The step line's room for dots: the whole test's row when it fits beside the count, else the current step's own. */
function useRowFits(count: number) {
  const line = useRef<HTMLDivElement>(null), label = useRef<HTMLSpanElement>(null), [fits, setFits] = useState(true);
  useLayoutEffect(() => {
    const box = line.current;
    if (!box) return;
    const measure = () => setFits(count * DOT + (count - 1) * GAP <= box.clientWidth - (label.current?.offsetWidth ?? 0) - 12);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(box);
    return () => watch.disconnect();
  }, [count]);
  return { line, label, fits };
}

/** `clock` is the panel's clock minus this page's, so a wait counts down to the panel's own deadline. */
export function RunModal({ run, spec, pending, answer, clock = 0, result }: { run: ModalRun; spec: Pick<CheckItem,'title'|'parts'>; pending:boolean; answer(text:string):void; clock?: number; result?: RunResult }) {
  const [custom, setCustom] = useState(false), [text, setText] = useState('');
  useEffect(()=>{setCustom(false);setText('');},[run.prompt?.id]);
  const parts = run.part === 'all' ? spec.parts : spec.parts.filter(p=>p.id === run.part);
  // A window that ended shows the step the run ended on: the one that failed, else the last it reached.
  const reached = (p: { id: string }) => !!run.completed?.includes(p.id) || !!run.steps?.[p.id] || p.id === run.current;
  const ended = parts.findIndex(p => run.steps?.[p.id] === 'failed');
  const at = result ? (ended >= 0 ? ended : parts.reduce((last, p, i) => reached(p) ? i : last, 0)) : parts.findIndex(p=>p.id === run.current);
  const blocked = !!run.prompt?.recovery && !result;
  const status = testStatus(run);
  const failed = blocked || (!result && !!run.diagnostic && run.diagnostic === run.instruction);
  // The window holds only the test: what it needs installed, built or prepared was ready before Play, under the page's
  // Prerequisites, so its first page is the first step.
  // A timed wait counts down beside its line; at zero a step still working says what it does next instead of 0:00.
  const wait = failed || result ? undefined : run.wait, left = useCountdown(wait?.until, clock);
  const cue = testDialogMessage(run.instruction, false, false);
  // Settings the step sets ("Sync render with tracking: On") are shown as name and value under the line, never in its place.
  const settings = result || failed ? undefined : run.prompt?.settings ?? (run.displayInstruction && run.displayInstruction !== run.instruction && cue !== 'Running' ? run.displayInstruction : undefined);
  const problem = testProblem(run.instruction);
  const steps = parts.length;
  const message = result ? (result.outcome === 'recorded' ? (steps > 1 ? `All ${steps} steps done` : 'The step is done') : result.outcome === 'interrupted' ? 'The test was interrupted' : testDialogMessage(run.instruction, result.outcome === 'failed', false))
    : wait && left === 0 ? wait.then : failed ? (!blocked && cue !== 'Running' ? cue : testDialogMessage(run.instruction, true, false)) : run.displayInstruction && !settings ? run.displayInstruction
    : testDialogMessage(run.instruction, false, !!run.prompt && !blocked);
  const dots = run.substeps && run.substeps.count > steps ? run.substeps : undefined;
  const { line, label, fits } = useRowFits(dots?.count ?? 0);
  const dotState = !dots ? null : !result ? { current: dots.current }
    : result.outcome === 'recorded' || result.outcome === 'incomplete' ? { current: dots.count } : { current: dots.current, failed: dots.current };
  const detail = result && result.outcome !== 'recorded' ? long(run.instruction) : undefined;
  const people = !result && !failed && !run.prompt && !asksToAct(message) && message !== 'Stopped';
  // The page is hidden behind the test, but its header, status bar and drawer stay live: Stop and Next sit in the header's
  // run control, so the title has the header's full width, and capture and Recordings work while the test runs.
  const dialog = useFloatingDialog({ scaleKey: 'panel.test-window-scale' });
  const choices = run.prompt?.choices ?? [], sole = choices.length === 1 && !run.prompt?.other;
  return <dialog className="ds-dialog ds-dialog-small" closedby="none" aria-labelledby="test-run-title" onCancel={e=>e.preventDefault()} ref={dialog}>
    <div className="ds-dialog-frame"><DialogHeader close={null}>
      <DragHandle label="Move the test dialog; use arrow keys" />
      <Flex direction="column" align="stretch" gap={8}><h3 id="test-run-title"><span className="ds-help">{spec.title}</span><strong className="ds-dialog-title">{parts[Math.max(at,0)].name}</strong></h3>
        <div className="ds-test-line" ref={line}><span className="muted" ref={label}>{`${Math.max(at,0)+1} of ${steps}`}</span>
          {dots && dotState && <StepDots count={dots.count} {...dotState} only={fits ? undefined : dots.step} />}</div></Flex>
      {!result && <span className="pill"><SidebarStatusDot inline phase={blocked ? 'paused' : status.dot} label={blocked ? 'Blocked' : status.dot === 'paused' ? 'Waiting for you' : status.label} /></span>}
    </DialogHeader>
      <Stack>
      <Flex className="ds-test-status" gap={12} align="start" justify="between" wrap={false}><p className="ds-dialog-instruction" role="status">{message}</p>
        {result ? <Badge tone={BADGE[result.outcome].tone}>{BADGE[result.outcome].text}</Badge> : wait && !!left && <Countdown large seconds={left} />}</Flex>
      {people && <Flex className="ds-test-wait" gap={8} align="center" wrap={false}><Spinner size="sm" /><span>Nothing to do</span></Flex>}
      {failed && <Notice tone="warn" message={problem.fix} />}
      {detail && <Notice tone={result!.outcome === 'incomplete' ? 'warn' : 'err'} message={detail} />}
      {settings && <dl className="ds-test-settings">{settings.split(' · ').map(setting => { const [name, ...value] = setting.split(': '); return <div key={setting}><dt>{name}</dt><dd>{value.join(': ')}</dd></div>; })}</dl>}</Stack>
      {result && <Flex gap={8}><Button size="lg" variant="primary" onClick={result.close}>Close</Button></Flex>}
      {run.prompt && !result && <Stack><Flex gap={8}>{choices.map(option=><Button size="lg" key={option} variant={RETRY.test(option) || sole ? 'primary' : 'default'} disabled={pending} onClick={()=>answer(option)}>{RETRY.test(option) ? 'Retry' : option}</Button>)}
      {run.prompt.other && <Button size="lg" aria-pressed={custom} disabled={pending} onClick={()=>setCustom(true)}>Other</Button>}</Flex>
      {custom && <form onSubmit={e=>{e.preventDefault();if(text.trim())answer(text.trim());}}><Flex gap={8}><Input size="lg" aria-label="What did you see?" placeholder="What did you see?" autoFocus value={text} maxLength={40} onChange={e=>setText(e.target.value)} /><Button size="lg" type="submit" disabled={pending || !text.trim()}>Save</Button></Flex></form>}</Stack>}
    </div>
    <div className="ds-dialog-resize-rail"><button type="button" className="ds-icon-button ds-dialog-resize" data-no-tooltip aria-label="Resize the test window; drag, or use the arrow keys" /></div></dialog>;
}
