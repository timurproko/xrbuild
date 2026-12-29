import { useId, useLayoutEffect, useRef, useState } from 'react';
import { Button, CodeBlock, Item, ItemList, Spinner, Tabs } from '../../design-system/components/index.ts';
import { Dialog, DialogActions } from '../../design-system/composites/index.ts';
import { createRootMount } from '../../shared/mount.tsx';

export type ConflictLine = { kind: 'context' | 'removed' | 'added' | 'hunk' | 'note'; text: string };
export interface ConflictModel {
  files: string[];
  mode: 'held' | 'busy' | 'done';
  description: string;
  log: string;
  backup?: string;
  step?: string;
  notice?: string;
  blocked?: boolean;
  revision?: string;
  incoming?: string;
}
export interface ConflictHandlers {
  cancel(): void;
  update(): void;
  diff(file: string): Promise<ConflictLine[]>;
}

export function UpdateConflictContent({ model, handlers }: { model: ConflictModel; handlers: ConflictHandlers }) {
  const id = useId(), [tab, setTab] = useState('files'), [open, setOpen] = useState<string | null>(null);
  const [lines, setLines] = useState<ConflictLine[]>([]), [pending, setPending] = useState<string | null>(null), [error, setError] = useState('');
  const list = useRef<HTMLDivElement>(null), restore = useRef<string | null>(null);
  const busy = model.mode === 'busy', done = model.mode === 'done';
  useLayoutEffect(() => {
    if (!open && restore.current) {
      [...(list.current?.querySelectorAll<HTMLButtonElement>('button[data-held-file]') ?? [])].find(button => button.dataset.heldFile === restore.current)?.focus();
      restore.current = null;
    }
  }, [open]);
  const view = async (file: string) => {
    if (pending || busy) return;
    setPending(file); setError('');
    try { setLines(await handlers.diff(file)); setOpen(file); }
    catch (failure) { setError((failure as Error).message || 'Could not load changes. Run Update again.'); }
    finally { setPending(null); }
  };
  const hide = () => { restore.current = open; setOpen(null); };
  const copy = (text: string) => { void navigator.clipboard.writeText(text); };
  const prefix = (line: ConflictLine) => line.kind === 'removed' ? '-' : line.kind === 'added' ? '+' : line.kind === 'context' ? ' ' : '';
  const diff = (file: string) => <CodeBlock variant="log" className="ds-diff" aria-label={`Changes in ${file}`} tabIndex={0}
    copy={{ label: `Copy changes of ${file}`, onClick: () => copy(lines.map(line => `${prefix(line)}${line.text}`).join('\n')) }}>
    <span className="ds-diff-legend">{done ? '- your copy (in the backup)   + current file' : `- your copy   + ${model.incoming || 'incoming update'}`}</span>
    {lines.map((line, index) => <span key={index} className={line.kind === 'removed' ? 'ds-diff-del' : line.kind === 'added' ? 'ds-diff-add' : line.kind === 'hunk' ? 'ds-diff-hunk' : undefined}>{prefix(line)}{line.text}</span>)}
  </CodeBlock>;
  const row = (file: string, expanded: boolean) => {
    const slash = file.lastIndexOf('/'), name = file.slice(slash + 1), folder = slash < 0 ? '' : file.slice(0, slash);
    return <Item key={file} tone={done ? 'ok' : 'warn'} title={name} detail={folder}
      value={<Button size="sm" data-held-file={file}
        disabled={busy || !!pending} aria-expanded={expanded} onClick={() => expanded ? hide() : void view(file)}>
        {pending === file ? 'Refreshing' : expanded ? 'Hide changes' : 'View changes'}
      </Button>} body={expanded ? diff(file) : undefined} />;
  };
  return <Dialog title={done ? 'Updated from remote' : busy ? 'Updating from remote' : `${model.files.length} file${model.files.length === 1 ? '' : 's'} clash with the update`}
    titleId={`${id}-title`} close={{ attributes: { onClick: handlers.cancel, disabled: busy } }}
    description={busy ? <span className="ds-update-conflict-busy"><Spinner size="sm" />{model.step || 'Saving your copies…'}</span> : model.description}
    error={error || model.notice || undefined}
    actions={<DialogActions>{done ? <Button variant="primary" onClick={handlers.cancel}>Close</Button> : <>
      <Button disabled={busy} onClick={handlers.cancel} data-tooltip="Leave your copies unchanged.">Cancel</Button>
      <Button variant="primary" disabled={busy || model.blocked} onClick={handlers.update} data-tooltip="Save your copies in Git, then update.">Update</Button>
    </>}</DialogActions>}>
    <Tabs label="Update result" stripClass="ds-tabs ds-tabs-compact" idPrefix={`${id}-tab-`} selected={tab} onSelect={setTab}
      tabs={[{ key: 'files', label: 'Files', count: model.files.length, panelId: `${id}-files`, props: { 'data-ds-tab-pinned': '' } },
        { key: 'log', label: 'Log', panelId: `${id}-log`, props: { 'data-ds-tab-pinned': '' } }]} />
    <div className="ds-update-conflict-panels">
      <div className="ds-update-conflict-files" role="tabpanel" id={`${id}-files`} aria-labelledby={`${id}-tab-files`} hidden={tab !== 'files'}>
        <ItemList ref={list} className="ds-scroll-area" aria-hidden={!!open} inert={!!open || undefined}>{model.files.map(file => row(file, false))}</ItemList>
        <div className="ds-update-conflict-one" hidden={!open}>{open ? row(open, true) : null}</div>
      </div>
      <div className="ds-update-conflict-log" role="tabpanel" id={`${id}-log`} aria-labelledby={`${id}-tab-log`} hidden={tab !== 'log'}>
        <CodeBlock variant="log" tabIndex={0} aria-label="Update log" copy={{ label: 'Copy update log', onClick: () => copy(model.log) }}>{model.log}</CodeBlock>
      </div>
    </div>
    {busy || done ? <p className="ds-dialog-caption muted">{busy ? 'Your copies are saved before any file changes.' : `Your copies are saved in Git as ${model.backup}.`}</p> : null}
  </Dialog>;
}

export function drawUpdateConflict(dialog: HTMLElement, model: ConflictModel, handlers: ConflictHandlers) {
  const mount = createRootMount({ reactRoot: false });
  const render = (next: ConflictModel) => mount.show(dialog, <UpdateConflictContent key={next.revision} model={next} handlers={handlers} />);
  render(model);
  return { render, dispose: () => mount.hide() };
}
