import { useEffect, useRef, useState } from 'react';
import { Badge, Button, Checkbox, Flex } from '../../design-system/components/index.ts';
import type { TestPrerequisite, TestPrerequisites } from '../../shared/models/debug-tests.ts';
import { followStartedJobInPlace, rebuildHostInPlace, reserveJobProgress, updateInPlace, type RebuildJob } from '../console/rebuild-dialog.ts';
import { headsetBlocker } from '../apps/headset-link.ts';
import { useQuest } from '../apps/headset-status.tsx';
import { testApi } from './test-files.tsx';
import { itemBadge, type SummaryPill } from './prerequisite-summary.ts';

export type PrerequisiteSelection = { check: string; platform: string; part: string; app?: string };
/** A preparation row's button, and the note it shows while its job runs. */
const VERB_BUTTON = { build: 'Build', prepare: 'Prepare', install: 'Install', verify: 'Verify', setup: 'Set up' } as const;
const VERB_NOTE = { build: 'Building', prepare: 'Preparing', install: 'Installing', verify: 'Checking', setup: 'Setting up' } as const;

// What the page last read for each selection, kept across loads as the Apps page keeps its last answers: the rows and the
// folded header's pills, drawn at once while the page reads them anew. Kept for the most recent selections only.
const KNOWN = 'debug.tests.known', KEPT = 30, LAST = 'debug.tests.lastSelection';
type Known = Record<string, { at: number; list?: TestPrerequisites; pills?: SummaryPill[] }>;
const readKnown = (): Known => { try { const value = JSON.parse(localStorage.getItem(KNOWN) ?? '{}'); return value && typeof value === 'object' ? value : {}; } catch { return {}; } };
function keep(key: string, value: { list?: TestPrerequisites; pills?: SummaryPill[] }) {
  try {
    const all = readKnown(), entries = Object.entries({ ...all, [key]: { ...all[key], ...value, at: Date.now() } }).sort((a, b) => b[1].at - a[1].at).slice(0, KEPT);
    localStorage.setItem(KNOWN, JSON.stringify(Object.fromEntries(entries)));
  } catch { /* Storage unavailable: this page only. */ }
}
const known = new Map<string, TestPrerequisites>();
const knownList = (key: string) => known.get(key) ?? readKnown()[key]?.list ?? null;
/** The folded header's pills from the last time every row of this selection was read, or null. */
export const keptSummary = (key: string): SummaryPill[] | null => readKnown()[key]?.pills ?? null;
export const keepSummary = (key: string, pills: SummaryPill[]) => keep(key, { pills });

// A read started as the page loads, for the selection it showed last, before the rest of the page has drawn.
let early: { key: string; read: Promise<TestPrerequisites> } | null = null;
/** Starts reading the last shown selection's rows, so the read runs while the page loads. */
export function prefetchPrerequisites() {
  try {
    const key = localStorage.getItem(LAST), selection = key ? JSON.parse(key) : null;
    if (!key || !selection || typeof selection.check !== 'string') return;
    const read = testApi<TestPrerequisites>('/prerequisites', selection);
    read.catch(() => {});
    early = { key, read };
  } catch { /* Nothing kept: the page reads when it draws. */ }
}
const takeEarly = (key: string) => { const read = early?.key === key ? early.read : null; early = null; return read; };

/**
 * What the selected test needs installed or built, read again when the selection, a panel event or focus may have changed
 * it, and every few seconds while an item is not ready. Until this selection's own read answers, the rows drawn are the
 * last ones read for it, or, when none are known, their names with Refreshing; `fresh` says the read has answered, and
 * Play waits for it. `paused` stops reading while a test runs. `read(true)` has the panel read every build again, as after
 * a Rebuild or Update.
 */
export function usePrerequisites(selection: PrerequisiteSelection, paused: boolean) {
  const key = JSON.stringify(selection), asked = useRef(0), current = useRef(key), answered = useRef('');
  const [list, setList] = useState<TestPrerequisites | null>(() => knownList(key)), [freshKey, setFreshKey] = useState(''), [error, setError] = useState('');
  current.current = key;
  const read = async (fresh = false) => {
    const ask = ++asked.current, at = key;
    try {
      const next = await ((!fresh && takeEarly(at)) || testApi<TestPrerequisites>('/prerequisites', { ...selection, ...fresh ? { fresh: true } : {} }));
      if (ask === asked.current && at === current.current) { known.set(at, next); keep(at, { list: next }); answered.current = at; setList(next); setFreshKey(at); setError(''); }
    } catch (problem) { if (ask === asked.current) setError((problem as Error).message); }
  };
  useEffect(() => {
    try { localStorage.setItem(LAST, key); } catch { /* Storage unavailable. */ }
    const shown = knownList(key);
    setList(shown);
    if (shown) return;
    // Nothing known: the rows' names, which the panel answers without reading them, until the read itself answers.
    void testApi<TestPrerequisites>('/prerequisites', { ...selection, names: true })
      .then(names => { if (current.current === key && answered.current !== key) setList(names); }).catch(() => {});
  }, [key]);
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
  return { list, fresh: freshKey === key, key, error, read };
}

export type QuestState = { label: string; tone: 'ok' | 'warn' | 'neutral'; blocker: string | null };

/**
 * Reports the Quest's connection as its row words it, and why Play cannot start on it now as Apps decides: not while no
 * Quest answers over the cable, never for an asleep Quest, which Play wakes. Drawn only for a test that needs the Quest,
 * so other tests never read it.
 */
export function QuestReader({ onChange }: { onChange(state: QuestState): void }) {
  const { label, tone } = useQuest(), blocker = headsetBlocker();
  useEffect(() => onChange({ label, tone, blocker }), [label, tone, blocker]);
  return null;
}

/** A row's button: the setup button MANO's Install uses, as high as the Ready badges of the other rows. */
const RowButton = ({ children, ...rest }: Parameters<typeof Button>[0]) => <Button className="ds-setup-install" {...rest}><span>{children}</span></Button>;

/**
 * One row's action: Ready, the license and Install (Update, Retry), Rebuild or Update for a build, the test's own
 * preparation (Build, Prepare, Install, Verify, Set up), or Not ready while it needs something first.
 */
function Action({ item, accepted, accept, locked, install, fix }: { item: TestPrerequisite; accepted: boolean; accept(on: boolean): void; locked: boolean; install(): void; fix(): void }) {
  const badge = itemBadge(item);
  if (badge) return <Badge tone={badge.tone}>{badge.text}</Badge>;
  if (item.fix) return <RowButton data-prerequisite-fix={item.fix} disabled={locked} onClick={fix}>{item.fix === 'rebuild' ? 'Rebuild' : 'Update'}</RowButton>;
  return <Flex as="span" gap={12} wrap={false}>
    {item.termsUrl && <Checkbox labelClassName="ds-setup-terms" checked={accepted} disabled={locked} data-prerequisite-accept={item.id} onChange={event => accept(event.currentTarget.checked)}
      label={<span className="ds-setup-label">I accept the <a href={item.termsUrl} target="_blank" rel="noopener">license</a></span>} />}
    <RowButton data-prerequisite-install={item.id} disabled={locked || !!item.termsUrl && !accepted} onClick={install}>{item.failed ? 'Retry' : item.update ? 'Update' : item.verb ? VERB_BUTTON[item.verb] : 'Install'}</RowButton>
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
    const note = list.checking ? undefined : list.installing === item.id ? (item.verb ? VERB_NOTE[item.verb] : 'Installing') : item.failed ?? (item.state === 'ready' ? undefined : item.detail);
    return <li className="ds-setup-step" key={item.id} data-prerequisite={item.id}>
      <Flex as="span" gap={8} wrap={false}><span className="ds-setup-label">{item.label}</span>
        {note && <small className={`ds-setup-note ${item.failed ? 'field-error' : 'muted'}`} title={note}>{note}</small>}</Flex>
      {list.checking ? <Badge tone="neutral">Refreshing</Badge> : <Action item={item} accepted={accepted.has(item.id)} locked={busy} install={() => void install(item)} fix={() => void fix(item)}
        accept={on => setAccepted(current => { const next = new Set(current); if (on) next.add(item.id); else next.delete(item.id); return next; })} />}
    </li>;
  })}</>;
}
