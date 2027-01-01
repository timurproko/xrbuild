import { useRef, useState } from 'react';
import { Badge, Button, CodeBlock, Flex, IconButton, Input, Item, ItemList, Notice, SelectField, Stack } from '../../design-system/components/index.ts';
import { Dialog, DialogActions, EmptyState } from '../../design-system/composites/index.ts';
import { copyWithStatus, showCopyStatus } from '../../design-system/enhancers/job-log.js';
import { duration } from '../../shared/duration.ts';
import { resultFiles, type CheckItem, type CheckRun, type RunFile } from '../../shared/models/debug-tests.ts';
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
async function downloadFile(run: string, file: RunFile) {
  const response = await testRequest('/download-file', { run, artifact: file.id });
  const url = URL.createObjectURL(await response.blob()), link = document.createElement('a');
  link.href = url; link.download = file.name; document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
type CopyFallback = { file: RunFile; reason: string } | null;
/** Puts one saved file of a run on the Windows clipboard with the Copied pill on its button, or keeps why it could not. */
function useFileCopy(run: CheckRun) {
  const [fallback, setFallback] = useState<CopyFallback>(null);
  const copying = useRef(false);
  const copy = async (button: HTMLButtonElement, file: RunFile) => {
    if (copying.current) return;
    copying.current = true;
    button.parentElement?.querySelector(':scope > .ds-copy-pill')?.remove();
    setFallback(null);
    try {
      if (!['localhost', '127.0.0.1'].includes(location.hostname)) throw new Error('Copy file is available only on the computer running the panel.');
      const answer = await testApi<{ copied: boolean }>('/copy-file', { run: run.id, artifact: file.id });
      if (!answer.copied) throw new Error('Could not copy the file to the Windows clipboard.');
      showCopyStatus(button);
    } catch (error) {
      setFallback({ file, reason: (error as Error).message });
    } finally { copying.current = false; }
  };
  return { fallback, copy };
}
// A run's ZIP holds every file the run saved, so it is the one row; a run saved without a ZIP offers its files one by one.
function SavedFiles({ run, copy, warn }: { run: CheckRun; copy(button: HTMLButtonElement, file: RunFile): Promise<void>; warn(text: string): void }) {
  // The ZIP is copied with the result's own copy button; a run saved without one copies each of its files here.
  const zip = run.files.filter(file => file.id === 'archive');
  return <ul className="ds-setup-checks ds-setup-even" aria-label="Saved files">{(zip.length ? zip : resultFiles(run.files)).map(file =>
    <li className="ds-setup-step" key={file.id}><span className="ds-setup-label mono">{file.name}</span>
      <Flex align="center" gap={4} wrap={false}>
        {!zip.length && <IconButton icon="copy" label={`Copy file ${file.name}`} tooltip="Copy file" onClick={event => void copy(event.currentTarget, file)} />}
        <IconButton icon="folder" label={`Show ${file.name} in Explorer`} tooltip="Show in Explorer" onClick={() => void testApi('/locate',{run:run.id,artifact:file.id}).catch(e => warn(e.message))} />
      </Flex></li>)}</ul>;
}
function ConfirmDelete({ name, close, confirm }: { name: string; close(): void; confirm(): void }) {
  return <dialog className="ds-dialog ds-dialog-small" aria-labelledby="test-delete-title" ref={d => { if (d && !d.open) d.showModal(); }} onClose={close}>
    <Dialog title="Delete result?" titleId="test-delete-title" close={null} description={`${name}: its report and local logs will be permanently deleted.`}
      actions={<DialogActions><Button action onClick={close}>Cancel</Button><Button action variant="danger" onClick={confirm}>Delete</Button></DialogActions>} />
  </dialog>;
}
function ResultRow({ run, scope, app, platform, remove, warn }: { run: CheckRun; scope: string; app: string; platform: string; remove(id: string): void; warn(text: string): void }) {
  const [open, setOpen] = useState(false), [text, setText] = useState<string | null>(null), [asking, ask] = useState(false);
  const { fallback, copy } = useFileCopy(run), zip = run.files.find(file => file.id === 'archive');
  // A run's outcome draws its row as Jobs draws a job's: the stripe and badge tone, and a word; a stopped run is grey.
  const look = OUTCOME[run.outcome], when = new Date(run.start).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const name = `${scope} · ${app} · ${platform} · ${when}`;
  const toggle = (now: boolean) => {
    setOpen(now);
    if (now && text === null) void testApi<{ text: string }>('/file', { run: run.id, artifact: 'report' }).then(value => setText(value.text)).catch(e => warn(e.message));
  };
  // The confirmation is the row's sibling: inside the row's value it would take that slot's right-aligned, bold text.
  return <><Item tone={look.tone} title={scope} detail={`${app} · ${platform} · ${when}`} data-run={run.id}
    value={<><IconButton icon="copy" className="ds-item-reveal" label={`Copy ZIP of result ${name}`} tooltip={zip ? 'Copy file' : 'No ZIP for this run'} disabled={!zip} onClick={event => zip && void copy(event.currentTarget, zip)} />
      <IconButton icon="trash" tone="danger" className="ds-item-reveal" label={`Delete result ${name}`} tooltip="Delete" onClick={() => ask(true)} /><Badge tone={look.tone}>{look.word}</Badge></>}
    body={<><details open={open} onToggle={event => toggle(event.currentTarget.open)}><summary>Report{run.finalized ? <span className="job-time">{duration(run.finalized - run.start)}</span> : null}</summary>
      {open && text !== null && <Stack>
        <CodeBlock variant="log" copy={{ label: 'Copy full report', onClick: event => void copyWithStatus(event.currentTarget, () => text) }}>{text}</CodeBlock>
        <SavedFiles run={run} copy={copy} warn={warn} />
      </Stack>}
    </details>
    {fallback && <Notice message={<Flex direction="column" align="start" gap={4}><span>{fallback.reason}</span><Button size="sm" onClick={() => void downloadFile(run.id, fallback.file).catch(e => warn(e.message))}>Download {fallback.file.name}</Button></Flex>} />}</>} />
    {asking && <ConfirmDelete name={name} close={() => ask(false)} confirm={() => { ask(false); remove(run.id); }} />}</>;
}
/** The confirmation for deleting every result this tab lists: how many, of which test, and that it cannot be undone. */
export function ConfirmDeleteAll({ count, test, close, confirm }: { count: number; test: string; close(): void; confirm(): void }) {
  return <dialog className="ds-dialog ds-dialog-small" aria-labelledby="test-delete-all-title" ref={d => { if (d && !d.open) d.showModal(); }} onClose={close}>
    <Dialog title="Delete all results?" titleId="test-delete-all-title" close={null} description={`${count === 1 ? '1 result' : `${count} results`} of ${test} will be permanently deleted with their reports, logs and ZIPs. This cannot be undone.`}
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
