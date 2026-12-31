import { useEffect, useState } from 'react';
import { Badge, Button, DragHandle, Flex, Input, Stack } from '../../design-system/components/index.ts';
import { DialogCornerActions, DialogHeader, useFloatingDialog } from '../../design-system/composites/index.ts';
import type { CheckItem, CheckRun } from '../../shared/models/debug-tests.ts';
import { testDialogMessage } from './test-message.ts';

type DialogRun = Pick<CheckRun,'part'|'current'|'preparation'|'instruction'|'prompt'|'canAdvance'|'diagnostic'|'displayInstruction'> & Partial<Pick<CheckRun,'outcome'>>;
export function RunModal({ run, spec, pending, stop, next, answer }: { run: DialogRun; spec: Pick<CheckItem,'title'|'parts'>; pending:boolean; stop():void; next():void; answer(text:string):void }) {
  const [custom, setCustom] = useState(false), [text, setText] = useState('');
  useEffect(()=>{setCustom(false);setText('');},[run.prompt?.id]);
  const parts = run.part === 'all' ? spec.parts : spec.parts.filter(p=>p.id === run.part), pos = parts.findIndex(p=>p.id === run.current);
  const prep = pos < 0 ? run.preparation : undefined, blocked = !!run.prompt?.recovery;
  const label = run.outcome === 'failed' ? 'Failed' : run.outcome === 'recorded' ? 'Done' : run.prompt ? 'Waiting' : 'Running';
  const tone = label === 'Failed' ? 'err' : label === 'Done' ? 'ok' : label === 'Waiting' ? 'warn' : 'run';
  const selection = run.part === 'all' ? 'All steps' : parts[0]?.name;
  const failed = blocked || run.diagnostic === run.instruction || label === 'Failed';
  const message = !failed && run.displayInstruction ? run.displayInstruction : testDialogMessage(run.instruction, failed, !!run.prompt && !blocked);
  // The page dims behind the test, but its header stays live: its Stop and capture buttons work while the test runs.
  const dialog = useFloatingDialog();
  return <dialog className="ds-dialog ds-dialog-small" closedby="none" aria-labelledby="test-run-title" onCancel={e=>e.preventDefault()} ref={dialog}>
    <div className="ds-dialog-frame"><DialogHeader close={null}>
      <DragHandle label="Move the test dialog; use arrow keys" />
      <h3 id="test-run-title"><span className="ds-help">{spec.title}</span><strong className="ds-dialog-title">{pos < 0 ? 'Prepare test' : parts[pos].name}</strong></h3>
      <DialogCornerActions>{run.canAdvance && !run.prompt && <Button size="sm" disabled={pending} onClick={next}>Next</Button>}<Button size="sm" disabled={pending} onClick={stop}>Stop test</Button></DialogCornerActions>
    </DialogHeader>
      <Stack><div className="ds-setup-step ds-setup-status"><span className="muted">{selection}</span><Badge tone={tone}>{label}</Badge></div>
      {prep && <div><span className="ds-help">Preparation · {prep.current+1} of {prep.steps.length}</span><strong>{prep.steps[prep.current]}</strong></div>}
      <p className="ds-dialog-instruction" role="status">{!failed && run.prompt?.settings && <>{run.prompt.settings}<br /></>}{message}</p>
      {prep && <ol className="ds-setup-checks" aria-label="Preparation progress">{prep.steps.map((name,i)=><li className="ds-setup-step" key={name} aria-current={i===prep.current?'step':undefined}><span>{i+1}. {name}</span>{label === 'Done' || i<prep.current?<Badge>Done</Badge>:i===prep.current?<Badge tone={tone}>{blocked?'Not ready':label}</Badge>:null}</li>)}</ol>}</Stack>
      {run.prompt && <Stack><Flex gap={8}>{run.prompt.choices.map(option=><Button size="lg" key={option} disabled={pending} onClick={()=>answer(option)}>{option}</Button>)}
      {!run.prompt.recovery && <Button size="lg" disabled={pending} onClick={()=>setCustom(true)}>Other</Button>}</Flex>
      {custom && <form onSubmit={e=>{e.preventDefault();if(text.trim())answer(text.trim());}}><Flex gap={8}><Input aria-label="Other observation" autoFocus value={text} maxLength={40} onChange={e=>setText(e.target.value)} /><Button type="submit" disabled={pending || !text.trim()}>Record</Button></Flex></form>}</Stack>}
    </div></dialog>;
}
