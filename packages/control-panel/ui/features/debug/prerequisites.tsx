import { useEffect, useRef, useState } from 'react';
import { Badge, Button, Checkbox, Flex } from '../../design-system/components/index.ts';
import type { TestPrerequisite, TestPrerequisites } from '../../shared/models/debug-tests.ts';
import { followStartedJobInPlace, rebuildHostInPlace, reserveJobProgress, updateInPlace, type RebuildJob } from '../console/rebuild-dialog.ts';
import { headsetBlocker } from '../apps/headset-link.ts';
import { useQuest } from '../apps/headset-status.tsx';
import { testApi } from './test-files.tsx';

export type PrerequisiteSelection = { check: string; platform: string; part: string };

// The last rows read for each selection, shown again at once when it is chosen again while the page reads it anew.
const known = new Map<string, TestPrerequisites>();

/**
 * What the selected test needs installed or built, read again when the selection, a panel event or focus may have changed
 * it, and every few seconds while an item is not ready. `paused` stops reading while a test runs. `read(true)` has the
 * panel read every build again, as after a Rebuild or Update.
 */
export function usePrerequisites(selection: PrerequisiteSelection, paused: boolean) {
  const key = JSON.stringify(selection), asked = useRef(0);
  const [list, setList] = useState<TestPrerequisites | null>(() => known.get(key) ?? null), [error, setError] = useState('');
  const read = async (fresh = false) => {
    const ask = ++asked.current;
    try { const next = await testApi<TestPrerequisites>('/prerequisites', { ...selection, ...fresh ? { fresh: true } : {} }); if (ask === asked.current) { known.set(key, next); setList(next); setError(''); } }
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

export type QuestState = { label: string; blocker: string | null };

/**
 * Reports the Quest's connection as its row words it, and why Play cannot start on it now as Apps decides: not while no
 * Quest answers over the cable, never for an asleep Quest, which Play wakes. Drawn only for a test that needs the Quest,
 * so other tests never read it.
 */
export function QuestReader({ onChange }: { onChange(state: QuestState): void }) {
  const { label } = useQuest(), blocker = headsetBlocker();
  useEffect(() => onChange({ label, blocker }), [label, blocker]);
  return null;
}

/** A row's button: the setup button MANO's Install uses, as high as the Ready badges of the other rows. */
const RowButton = ({ children, ...rest }: Parameters<typeof Button>[0]) => <Button className="ds-setup-install" {...rest}><span>{children}</span></Button>;

/**
 * One row's action: Ready, the license and Install (Update, Retry), Rebuild or Update for a build, or Not ready while it
 * needs something first.
 */
function Action({ item, accepted, accept, locked, install, fix }: { item: TestPrerequisite; accepted: boolean; accept(on: boolean): void; locked: boolean; install(): void; fix(): void }) {
  if (item.state === 'ready') return <Badge tone="ok">Ready</Badge>;
  if (item.state === 'missing' && item.fix) return <RowButton data-prerequisite-fix={item.fix} disabled={locked} onClick={fix}>{item.fix === 'rebuild' ? 'Rebuild' : 'Update'}</RowButton>;
  if (item.state === 'blocked' || !item.installable) return <Badge tone="warn">Not ready</Badge>;
  return <Flex as="span" gap={12} wrap={false}>
    {item.termsUrl && <Checkbox labelClassName="ds-setup-terms" checked={accepted} disabled={locked} data-prerequisite-accept={item.id} onChange={event => accept(event.currentTarget.checked)}
      label={<span className="ds-setup-label">I accept the <a href={item.termsUrl} target="_blank" rel="noopener">license</a></span>} />}
    <RowButton data-prerequisite-install={item.id} disabled={locked || !!item.termsUrl && !accepted} onClick={install}>{item.failed ? 'Retry' : item.update ? 'Update' : 'Install'}</RowButton>
  </Flex>;
}

/**
 * The selected test's installs and builds as Prerequisites rows, one line each: what is missing, its license and Install,
 * Rebuild or Update, what it needs first, and why the last install failed. Nothing is accepted for the person; a license
 * is ticked on its own row. Rebuild and Update run as the panel menu runs them, in the same window.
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
  const fix = async (item: TestPrerequisite) => {
    if (busy) return;
    setStarting(true);
    try { await (item.fix === 'rebuild' ? rebuildHostInPlace : updateInPlace)(location.origin); }
    catch (problem) { warn((problem as Error).message); }
    finally { setStarting(false); done(); }
  };
  return <>{list.items.map(item => {
    const note = item.failed ?? (item.state === 'ready' ? undefined : list.installing === item.id ? 'Installing' : item.detail);
    return <li className="ds-setup-step" key={item.id} data-prerequisite={item.id}>
      <Flex as="span" gap={8} wrap={false}><span className="ds-setup-label">{item.label}</span>
        {note && <small className={`ds-setup-note ${item.failed ? 'field-error' : 'muted'}`} title={note}>{note}</small>}</Flex>
      <Action item={item} accepted={accepted.has(item.id)} locked={busy} install={() => void install(item)} fix={() => void fix(item)}
        accept={on => setAccepted(current => { const next = new Set(current); if (on) next.add(item.id); else next.delete(item.id); return next; })} />
    </li>;
  })}</>;
}
