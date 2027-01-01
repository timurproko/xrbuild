import { useEffect, useState } from 'react';
import { Badge, Button, DragHandle, Flex, Input, Stack, StepDots } from '../../design-system/components/index.ts';
import { DialogCornerActions, DialogHeader, useFloatingDialog } from '../../design-system/composites/index.ts';
import type { CheckItem, CheckRun } from '../../shared/models/debug-tests.ts';
import { testDialogMessage } from './test-message.ts';
import { HeadsetSetup } from './headset-setup.tsx';

type ModalRun = Pick<CheckRun,'part'|'current'|'preparation'|'instruction'|'prompt'|'canAdvance'|'substeps'|'diagnostic'|'displayInstruction'|'headsetSetup'> & Partial<Pick<CheckRun,'id'|'check'>>;

export function RunModal({ run, spec, pending, stop, next, answer }: { run: ModalRun; spec: Pick<CheckItem,'title'|'parts'>; pending:boolean; stop():void; next():void; answer(text:string):void }) {
  const [custom, setCustom] = useState(false), [text, setText] = useState('');
  useEffect(()=>{setCustom(false);setText('');},[run.prompt?.id]);
  const parts = run.part === 'all' ? spec.parts : spec.parts.filter(p=>p.id === run.part), pos = parts.findIndex(p=>p.id === run.current);
  const prep = pos < 0 ? run.preparation : undefined, setup = prep && run.headsetSetup, blocked = !!run.prompt?.recovery;
  // The step count belongs to the whole test, so it sits in the header under the title; the substep dots belong to the
  // current step, so they sit above its instruction.
  const dots = pos >= 0 && run.substeps && run.substeps.count > 1 ? run.substeps : undefined;
  const failed = blocked || (!!run.diagnostic && run.diagnostic === run.instruction);
  const message = setup ? (setup.status.steps?.some(step => step.state === 'missing') ? 'Install missing tools' : 'Headset Setup is blocked') : !failed && run.displayInstruction ? run.displayInstruction
    : testDialogMessage(run.instruction, failed, !!run.prompt && !blocked, run.check === 'headset-package' ? prep?.current : undefined);
  // The page is hidden behind the test, but its header, status bar and drawer stay live: Stop, capture and Recordings work
  // while the test runs.
  const dialog = useFloatingDialog();
  return <dialog className="ds-dialog ds-dialog-small" closedby="none" aria-labelledby="test-run-title" onCancel={e=>e.preventDefault()} ref={dialog}>
    <div className="ds-dialog-frame"><DialogHeader close={null}>
      <DragHandle label="Move the test dialog; use arrow keys" />
      <Flex direction="column" align="start" gap={8}><h3 id="test-run-title"><span className="ds-help">{spec.title}</span><strong className="ds-dialog-title">{pos < 0 ? 'Prepare test' : parts[pos].name}</strong></h3>
        <Flex gap={8} align="center"><Badge tone={blocked?"warn":"run"}>Running</Badge><span className="muted">{pos < 0 ? (run.part === 'all' ? 'All steps' : parts[0].name) : `Step ${pos+1} of ${parts.length}`}</span></Flex></Flex>
      <DialogCornerActions>{run.canAdvance && !run.prompt && <Button size="lg" disabled={pending} onClick={next}>Next</Button>}<Button size="lg" disabled={pending} onClick={stop}>Stop test</Button></DialogCornerActions>
    </DialogHeader>
      <Stack>{prep && <div><span className="ds-help">Preparation · {prep.current+1} of {prep.steps.length}</span><strong>{prep.steps[prep.current]}</strong></div>}
      {dots && <StepDots count={dots.count} current={dots.current} />}
      <p className="ds-dialog-instruction" role="status">{!failed && run.prompt?.settings && <>{run.prompt.settings}<br /></>}{message}</p>
      {prep && <><ol className="ds-setup-checks ds-setup-even" aria-label="Preparation progress">{prep.steps.map((name,i)=><li className="ds-setup-step" key={name} aria-current={i===prep.current?'step':undefined}><span>{i+1}. {name}</span>{i<prep.current?<Badge>Done</Badge>:i===prep.current?<Badge tone={blocked || setup?'warn':'run'}>{blocked || setup?'Not ready':'Running'}</Badge>:null}</li>)}</ol>{blocked && <p>The selected part has not started.</p>}</>}
      {setup && run.id && <HeadsetSetup run={run.id} setup={setup} />}</Stack>
      {run.prompt && <Stack><Flex gap={8}>{run.prompt.choices.map(option=><Button size="lg" key={option} disabled={pending} onClick={()=>answer(option)}>{option}</Button>)}
      {!run.prompt.recovery && <Button size="lg" disabled={pending} onClick={()=>setCustom(true)}>Other</Button>}</Flex>
      {custom && <form onSubmit={e=>{e.preventDefault();if(text.trim())answer(text.trim());}}><Flex gap={8}><Input aria-label="Other observation" autoFocus value={text} maxLength={40} onChange={e=>setText(e.target.value)} /><Button type="submit" disabled={pending || !text.trim()}>Record</Button></Flex></form>}</Stack>}
    </div></dialog>;
}
