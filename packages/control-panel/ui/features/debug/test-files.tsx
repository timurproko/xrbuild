import { useState } from 'react';
import { Badge, Button, CodeBlock, Flex, IconButton, Input, Item, ItemList, SelectField, Stack, Text, type Tone } from '../../design-system/components/index.ts';
import { Dialog, DialogActions, EmptyState } from '../../design-system/composites/index.ts';
import { copyWithStatus } from '../../design-system/enhancers/job-log.js';
import { duration } from '../../shared/duration.ts';
import type { CheckItem, CheckRun, RunFile } from '../../shared/models/debug-tests.ts';

export async function testApi<T>(route = '', body?: Record<string,unknown>): Promise<T> {
  const response = await fetch('/api/debug/tests'+route, { cache:'no-store', ...(body ? {method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)} : {}) });
  const value = await response.json(); if (!response.ok) throw Object.assign(new Error(value.error || `HTTP ${response.status}`), { status: response.status }); return value;
}
// A run's outcome draws its row as Jobs draws a job's: the stripe and pill tone, and a word. A run the person stopped is
// grey, as a cancelled job is.
const OUTCOME: Record<CheckRun['outcome'], { tone: Tone; word: string }> = {
  recorded: { tone: 'ok', word: 'done' }, failed: { tone: 'err', word: 'failed' }, interrupted: { tone: 'err', word: 'interrupted' },
  stopped: { tone: 'neutral', word: 'stopped' }, incomplete: { tone: 'warn', word: 'incomplete' }, running: { tone: 'run', word: 'running' },
};
const ENDED_STEP: Partial<Record<CheckRun['outcome'], string>> = { stopped: 'Stopped', failed: 'Failed', interrupted: 'Interrupted' };
type Report = { observations?: { part?: string; question?: string; answer?: string }[] };

function FileRow({ run, file, warn }: { run: string; file: RunFile; warn(text: string): void }) {
  const [fallback, showReference] = useState(false);
  return <li className="ds-setup-step"><span><span className="ds-setup-label mono">{file.name}</span>
      {fallback && <Input readOnly aria-label="File reference" value={file.reference} onFocus={e => e.currentTarget.select()} />}</span>
    <Flex align="center" gap={4}><Badge tone="neutral">{file.reference ? 'Report' : 'Local only'}</Badge>
      {file.reference && <IconButton icon="copy" label={`Copy reference to ${file.name}`} tooltip="Copy reference" onClick={async event => showReference(!await copyWithStatus(event.currentTarget, () => file.reference!))} />}
      <IconButton icon="folder" label={`Show ${file.name} in Explorer`} tooltip="Show in Explorer" onClick={() => void testApi('/locate',{run,artifact:file.id}).catch(e => warn(e.message))} /></Flex></li>;
}
function ConfirmDelete({ name, close, confirm }: { name: string; close(): void; confirm(): void }) {
  return <dialog className="ds-dialog ds-dialog-small" aria-labelledby="test-delete-title" ref={d => { if (d && !d.open) d.showModal(); }} onClose={close}>
    <Dialog title="Delete result?" titleId="test-delete-title" close={null} description={`${name}: its report and local logs will be permanently deleted.`}
      actions={<DialogActions><Button action onClick={close}>Cancel</Button><Button action variant="danger" onClick={confirm}>Delete</Button></DialogActions>} />
  </dialog>;
}
function ResultRow({ run, spec, scope, app, platform, remove, warn }: { run: CheckRun; spec: CheckItem; scope: string; app: string; platform: string; remove(id: string): void; warn(text: string): void }) {
  const [open, setOpen] = useState(false), [text, setText] = useState<string | null>(null), [asking, ask] = useState(false);
  const look = OUTCOME[run.outcome], when = new Date(run.start).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const name = `${scope} · ${app} · ${platform} · ${when}`, partName = (id: string) => spec.parts.find(p => p.id === id)?.name ?? id;
  const where = run.current ? partName(run.current) : 'preparation';
  const ended = run.outcome === 'stopped' ? `Stopped during ${where}.` : run.outcome === 'failed' ? `Failed during ${where}: ${run.instruction}` : run.outcome === 'recorded' ? null : run.instruction;
  const parts = run.part === 'all' ? spec.parts : spec.parts.filter(p => p.id === run.part);
  let report: Report | null = null;
  try { report = text === null ? null : JSON.parse(text) as Report; } catch { /* The report box still shows the text as saved. */ }
  const answers = (part: string) => (report?.observations ?? []).filter(o => o.part === part && o.question && o.answer);
  const result = (part: string) => run.completed.includes(part) ? 'Recorded' : part === run.current ? ENDED_STEP[run.outcome] ?? 'Not run' : 'Not run';
  // The report is read when the row first opens; the steps' answers come from it.
  const toggle = (now: boolean) => {
    setOpen(now);
    if (now && text === null) void testApi<{ text: string }>('/file', { run: run.id, artifact: 'report' }).then(value => setText(value.text)).catch(e => warn(e.message));
  };
  // The confirmation is the row's sibling: inside the row's value it would take that slot's right-aligned, bold text.
  return <><Item tone={look.tone} title={scope} detail={`${app} · ${platform} · ${when}`} data-run={run.id}
    value={<><IconButton icon="trash" tone="danger" className="ds-item-reveal" label={`Delete result ${name}`} tooltip="Delete" onClick={() => ask(true)} /><Badge tone={look.tone}>{look.word}</Badge></>}
    body={<details open={open} onToggle={event => toggle(event.currentTarget.open)}><summary>report{run.finalized ? <span className="job-time">{duration(run.finalized - run.start)}</span> : null}</summary>
      {open && text !== null && <Stack>
        {ended && <Text as="p">{ended}</Text>}
        {(parts.length > 1 || parts.some(p => answers(p.id).length)) && <ol className="ds-setup-checks" aria-label="Steps">{parts.map((p, i) => <li className="ds-setup-step" key={p.id}>
          <span><span className="ds-setup-label">{parts.length > 1 ? `${i + 1}. ` : ''}{p.name}</span>{answers(p.id).map((o, n) => <Text as="p" variant="help" key={n}>{o.question} <strong>{o.answer}</strong></Text>)}</span>
          <Badge tone={result(p.id) === 'Failed' ? 'err' : 'neutral'}>{result(p.id)}</Badge></li>)}</ol>}
        <CodeBlock variant="log" copy={{ label: 'Copy full report', onClick: event => void copyWithStatus(event.currentTarget, () => text) }}>{text}</CodeBlock>
        <ul className="ds-setup-checks" aria-label="Saved files">{run.files.map(file => <FileRow key={file.id} run={run.id} file={file} warn={warn} />)}</ul>
      </Stack>}
    </details>} />
    {asking && <ConfirmDelete name={name} close={() => ask(false)} confirm={() => { ask(false); remove(run.id); }} />}</>;
}
export function TestHistory({ runs, spec, appName, targets, remove, warn }: { runs: CheckRun[]; spec: CheckItem; appName(id: string): string; targets: Record<string,string>; remove(id: string): void; warn(text: string): void }) {
  return runs.length ? <ItemList output aria-label="Results">{runs.map(run => <ResultRow key={run.id} run={run} spec={spec} scope={run.part === 'all' ? 'All steps' : spec.parts.find(p => p.id === run.part)?.name ?? run.part}
    app={run.app ? appName(run.app) : run.appLabel ?? spec.title} platform={targets[run.platform] ?? run.platform} remove={remove} warn={warn} />)}</ItemList> : <EmptyState as="p">Run this test to see its results.</EmptyState>;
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
