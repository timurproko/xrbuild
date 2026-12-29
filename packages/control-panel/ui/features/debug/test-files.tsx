import { useState } from 'react';
import { Badge, Button, CodeBlock, Collapsible, CollapseButton, Flex, IconButton, Input, SelectField, Spacer } from '../../design-system/components/index.ts';
import { Dialog, EmptyState } from '../../design-system/composites/index.ts';
import { copyWithStatus } from '../../design-system/enhancers/job-log.js';
import type { CheckRun, RunFile } from '../../shared/models/debug-tests.ts';

export async function testApi<T>(route = '', body?: Record<string,unknown>): Promise<T> {
  const response = await fetch('/api/debug/tests'+route, { cache:'no-store', ...(body ? {method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)} : {}) });
  const value = await response.json(); if (!response.ok) throw new Error(value.error || `HTTP ${response.status}`); return value;
}
function FileRow({ run, file, warn }: { run: string; file: RunFile; warn(text: string): void }) {
  const [open, expand] = useState(false), [text, setText] = useState<string|null>(null), [fallback, showReference] = useState(false);
  const id = `artifact-${run}-${file.id}`, read = async () => (await testApi<{text:string}>('/file',{run,artifact:file.id})).text;
  return <div><Flex align="center" gap={8}>
    {file.reference && <CollapseButton name={id} controls={id} label={file.name} collapsed={!open} onToggle={() => {
      if (open) expand(false); else void read().then(value => {setText(value); expand(true);}).catch(e => warn(e.message));
    }} />}
    <span>{file.name}</span><Badge tone="neutral">{file.reference ? 'Report' : 'Local only'}</Badge><Spacer />
    {file.reference && <span><IconButton icon="copy" label={`Copy reference to ${file.name}`} onClick={async event => showReference(!await copyWithStatus(event.currentTarget, () => file.reference!))} /></span>}
    <IconButton icon="folder" label={`Reveal ${file.name} in Explorer`} onClick={() => void testApi('/locate',{run,artifact:file.id}).catch(e => warn(e.message))} />
  </Flex>{fallback && <Input readOnly aria-label="File reference" value={file.reference} onFocus={e => e.currentTarget.select()} />}
  {open && text !== null && <CodeBlock id={id} area copy={{label:'Copy full report',onClick:event => void copyWithStatus(event.currentTarget, () => text)}}>{text}</CodeBlock>}</div>;
}
function RunHistoryRow({run,warn}:{run:CheckRun;warn(text:string):void}) {
  const [expanded,setExpanded] = useState(false), id=`test-history-${run.id}`;
  const heading=`${new Date(run.start).toLocaleString()} · ${run.part==='all'?'All steps':run.part} · ${run.outcome}`;
  return <Collapsible name={id} label={heading} heading={heading} headingId={`${id}-heading`} bodyId={id} collapsed={!expanded} onToggle={()=>setExpanded(!expanded)}>
    <div id={id} hidden={!expanded}><p className="muted mono">{run.id}</p>{run.files.map(file=><FileRow key={file.id} run={run.id} file={file} warn={warn}/>)}</div>
  </Collapsible>;
}
export function TestHistory({ runs, warn }: { runs: CheckRun[]; warn(text: string): void }) {
  return runs.length ? <div className="ds-stack">{runs.map(run=><RunHistoryRow key={run.id} run={run} warn={warn}/>)}</div> : <EmptyState as="p">Run this test to see its history.</EmptyState>;
}
export function PathDialog({ runs, close }: { runs: CheckRun[]; close(): void }) {
  const files = runs.flatMap(run => run.files.map(file => ({run:run.id, artifact:file.id, name:`${new Date(run.start).toLocaleString()} · ${file.name}`})));
  const [selected, choose] = useState('0'), [fallback, setFallback] = useState('');
  return <dialog className="ds-dialog ds-dialog-small" aria-labelledby="test-path-title" ref={d => { if (d && !d.open) d.showModal(); }} onCancel={close}>
    <Dialog title="Copy local path" titleId="test-path-title" close={null} actions={<Button onClick={close}>Close</Button>}>
      <SelectField name="test-file" label="Saved file" value={selected} options={files.map((_,i)=>String(i))} labels={Object.fromEntries(files.map((file,i)=>[i,file.name]))} onChange={v=>{choose(v);setFallback('');}} />
      <Flex align="center"><IconButton icon="copy" label="Copy selected file path" onClick={async event=>{const file = files[Number(selected)]; await copyWithStatus(event.currentTarget,async()=>{const {path}=await testApi<{path:string}>('/path',{run:file.run,artifact:file.artifact});setFallback(path);return path;});}} /></Flex>
      {fallback && <Input aria-label="Local file path" value={fallback} readOnly onFocus={e=>e.currentTarget.select()} />}
    </Dialog></dialog>;
}
