import { useState } from 'react';
import { Badge, Button, CodeBlock, Flex, IconButton, Input, Item, ItemList, SelectField, Stack } from '../../design-system/components/index.ts';
import { Dialog, DialogActions, EmptyState } from '../../design-system/composites/index.ts';
import { copyWithStatus, showCopyStatus } from '../../design-system/enhancers/job-log.js';
import { duration } from '../../shared/duration.ts';
import { type CheckItem, type CheckRun } from '../../shared/models/debug-tests.ts';
import { OUTCOME } from './step-labels.ts';

async function testRequest(route: string, body?: Record<string,unknown>) {
  const response = await fetch('/api/debug/tests'+route, { cache:'no-store', ...(body ? {method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)} : {}) });
  if (!response.ok) {
    const value = await response.json().catch(() => null);
    throw Object.assign(new Error(value?.error || `HTTP ${response.status}`), { status: response.status });
  }
  return response;
}
export async function testApi<T>(route = '', body?: Record<string,unknown>): Promise<T> {
  return (await testRequest(route, body)).json();
}
type Output = { text: string; folder: string };
// The run's folder is the last line of its Output: its name and the icon that opens it, so the files behind the text can be reached.
function RunFolder({ run, folder, warn }: { run: string; folder: string; warn(text: string): void }) {
  return <ul className="ds-setup-checks ds-setup-even" aria-label="Run folder"><li className="ds-setup-step"><span className="ds-setup-label mono">{folder}</span>
    <IconButton icon="folder" label={`Open folder ${folder}`} tooltip="Open folder" onClick={() => void testApi('/open-folder',{run}).catch(e => warn(e.message))} /></li></ul>;
}
function ConfirmDelete({ name, close, confirm }: { name: string; close(): void; confirm(): void }) {
  return <dialog className="ds-dialog ds-dialog-small" aria-labelledby="test-delete-title" ref={d => { if (d && !d.open) d.showModal(); }} onClose={close}>
    <Dialog title="Delete result?" titleId="test-delete-title" close={null} description={`${name}: its report and local logs will be permanently deleted.`}
      actions={<DialogActions><Button action onClick={close}>Cancel</Button><Button action variant="danger" onClick={confirm}>Delete</Button></DialogActions>} />
  </dialog>;
}
function ResultRow({ run, scope, app, platform, remove, warn }: { run: CheckRun; scope: string; app: string; platform: string; remove(id: string): void; warn(text: string): void }) {
  const [open, setOpen] = useState(false), [output, setOutput] = useState<Output | null>(null), [asking, ask] = useState(false);
  // A run's outcome draws its row as Jobs draws a job's: the stripe and badge tone, and a word; a stopped run is grey.
  const look = OUTCOME[run.outcome], when = new Date(run.start).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const name = `${scope} · ${app} · ${platform} · ${when}`;
  // Both copy buttons put the whole Output on the clipboard as text; the row's own reads it when the row is folded.
  const read = () => testApi<Output>('/output', { run: run.id });
  const toggle = (now: boolean) => {
    setOpen(now);
    if (now && output === null) void read().then(setOutput).catch(e => warn(e.message));
  };
  // The confirmation is the row's sibling: inside the row's value it would take that slot's right-aligned, bold text.
  return <><Item tone={look.tone} title={scope} detail={`${app} · ${platform} · ${when}`} data-run={run.id}
    value={<>{!open && <IconButton icon="copy" className="ds-item-reveal" label={`Copy output of result ${name}`} tooltip="Copy output" onClick={event => void copyWithStatus(event.currentTarget, async () => (output ?? await read()).text).catch(e => warn(e.message))} />}
      <IconButton icon="trash" tone="danger" className="ds-item-reveal" label={`Delete result ${name}`} tooltip="Delete" onClick={() => ask(true)} /><Badge tone={look.tone}>{look.word}</Badge></>}
    body={<details open={open} onToggle={event => toggle(event.currentTarget.open)}><summary>Output{run.finalized ? <span className="job-time">{duration(run.finalized - run.start)}</span> : null}</summary>
      {open && output !== null && <Stack>
        <CodeBlock variant="log" copy={{ label: 'Copy output', onClick: event => void copyWithStatus(event.currentTarget, () => output.text) }}>{output.text}</CodeBlock>
        <RunFolder run={run.id} folder={output.folder} warn={warn} />
      </Stack>}
    </details>} />
    {asking && <ConfirmDelete name={name} close={() => ask(false)} confirm={() => { ask(false); remove(run.id); }} />}</>;
}
/** The confirmation for deleting every result this tab lists: how many, of which test, and that it cannot be undone. */
export function ConfirmDeleteAll({ count, test, close, confirm }: { count: number; test: string; close(): void; confirm(): void }) {
  return <dialog className="ds-dialog ds-dialog-small" aria-labelledby="test-delete-all-title" ref={d => { if (d && !d.open) d.showModal(); }} onClose={close}>
    <Dialog title="Delete all results?" titleId="test-delete-all-title" close={null} description={`${count === 1 ? '1 result' : `${count} results`} of ${test} will be permanently deleted with their reports and logs. This cannot be undone.`}
      actions={<DialogActions><Button action onClick={close}>Cancel</Button><Button action variant="danger" onClick={confirm}>Delete all</Button></DialogActions>} />
  </dialog>;
}
export function TestHistory({ runs, spec, appName, targets, remove, warn }: { runs: CheckRun[]; spec: CheckItem; appName(id: string): string; targets: Record<string,string>; remove(id: string): void; warn(text: string): void }) {
  return runs.length ? <ItemList output aria-label="Results">{runs.map(run => <ResultRow key={run.id} run={run} scope={run.part === 'all' ? 'All steps' : spec.parts.find(p => p.id === run.part)?.name ?? run.part}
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
