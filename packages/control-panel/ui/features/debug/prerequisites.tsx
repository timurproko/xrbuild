import { useEffect, useRef, useState } from 'react';
import { Badge, Button, Checkbox, Flex } from '../../design-system/components/index.ts';
import type { TestPrerequisite, TestPrerequisites } from '../../shared/models/debug-tests.ts';
import { followStartedJobInPlace, reserveJobProgress, type RebuildJob } from '../console/rebuild-dialog.ts';
import { testApi } from './test-files.tsx';

export type PrerequisiteSelection = { check: string; platform: string; part: string };

// The last rows read for each selection, shown again at once when it is chosen again while the page reads it anew.
const known = new Map<string, TestPrerequisites>();

/**
 * What the selected test needs installed, read again when the selection, a panel event or focus may have changed it, and
 * every few seconds while an item is not ready. `paused` stops reading while a test runs.
 */
export function usePrerequisites(selection: PrerequisiteSelection, paused: boolean) {
  const key = JSON.stringify(selection), asked = useRef(0);
  const [list, setList] = useState<TestPrerequisites | null>(() => known.get(key) ?? null), [error, setError] = useState('');
  const read = async () => {
    const ask = ++asked.current;
    try { const next = await testApi<TestPrerequisites>('/prerequisites', selection); if (ask === asked.current) { known.set(key, next); setList(next); setError(''); } }
    catch (problem) { if (ask === asked.current) setError((problem as Error).message); }
  };
  useEffect(() => { setList(known.get(key) ?? null); }, [key]);
  useEffect(() => {
    if (paused) return;
    const sync = () => void read();
    sync(); window.addEventListener('debug-test-changed', sync); window.addEventListener('focus', sync);
    return () => { asked.current++; window.removeEventListener('debug-test-changed', sync); window.removeEventListener('focus', sync); };
  }, [key, paused]);
  const waiting = !!list && !list.ready;
  useEffect(() => {
    if (paused || !waiting) return;
    const timer = setInterval(() => void read(), 3000);
    return () => clearInterval(timer);
  }, [key, paused, waiting]);
  return { list, error, read };
}

/** One row's action: Ready, the license and Install (Update, Retry), or a disabled Install while it needs something first. */
function Action({ item, accepted, accept, locked, install }: { item: TestPrerequisite; accepted: boolean; accept(on: boolean): void; locked: boolean; install(): void }) {
  if (item.state === 'ready') return <Badge tone="ok">Ready</Badge>;
  if (item.state === 'blocked' || !item.installable) return <Badge tone="warn">Not ready</Badge>;
  return <Flex as="span" gap={12} wrap={false}>
    {item.termsUrl && <Checkbox labelClassName="ds-setup-terms" checked={accepted} disabled={locked} data-prerequisite-accept={item.id} onChange={event => accept(event.currentTarget.checked)}
      label={<span className="ds-setup-label">I accept the <a href={item.termsUrl} target="_blank" rel="noopener">license</a></span>} />}
    <Button size="sm" data-prerequisite-install={item.id} disabled={locked || !!item.termsUrl && !accepted} onClick={install}>{item.failed ? 'Retry' : item.update ? 'Update' : 'Install'}</Button>
  </Flex>;
}

/**
 * The selected test's installs as Prerequisites rows, one line each: what is missing, its license and Install, what it
 * needs first, and why the last install failed. Nothing is accepted for the person; a license is ticked on its own row.
 */
export function PrerequisiteRows({ list, selection, locked, done, warn }: { list: TestPrerequisites; selection: PrerequisiteSelection; locked: boolean; done(): void; warn(text: string): void }) {
  const [accepted, setAccepted] = useState<ReadonlySet<string>>(new Set()), [starting, setStarting] = useState(false);
  const busy = locked || starting || !!list.installing;
  const install = async (item: TestPrerequisite) => {
    if (busy) return;
    setStarting(true);
    try {
      const job = await testApi<RebuildJob>('/install', { ...selection, step: item.id, acceptTerms: accepted.has(item.id) });
      const progress = reserveJobProgress();
      await followStartedJobInPlace(location.origin, job, { progress, onComplete: result => { if (result.state === 'done') progress.close(); } });
      while (progress.open) await new Promise(resolve => setTimeout(resolve, 200));
    } catch (problem) { warn((problem as Error).message); }
    finally { setStarting(false); done(); }
  };
  return <>{list.items.map(item => {
    const note = item.failed ?? (item.state === 'ready' ? undefined : list.installing === item.id ? 'Installing' : item.detail);
    return <li className="ds-setup-step" key={item.id} data-prerequisite={item.id}>
      <Flex as="span" gap={8} wrap={false}><span className="ds-setup-label">{item.label}</span>
        {note && <small className={`ds-setup-note ${item.failed ? 'field-error' : 'muted'}`} title={note}>{note}</small>}</Flex>
      <Action item={item} accepted={accepted.has(item.id)} locked={busy} install={() => void install(item)}
        accept={on => setAccepted(current => { const next = new Set(current); if (on) next.add(item.id); else next.delete(item.id); return next; })} />
    </li>;
  })}</>;
}
