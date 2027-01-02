import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Button, IconButton, Notice } from '../../../design-system/components/index.ts';
import { GEMMA_TERMS_URL } from '../../../shared/models/voice-terms.ts';
import { projectUrl } from '../../apps/app-icon.ts';
import { askIn } from '../../apps/ask-dialog-controller.js';
import { refreshRequiredItems } from '../../apps/required-items.ts';

interface Job {
  id: number;
  state: string;
  progress?: { at: number; total: number | null } | null;
  error?: string | null;
}
interface ModelFile { id: string; size: number; languages?: string[] }
/** `failure` is the last download's short reason, kept by the panel until the next Download. */
interface ModelStatus { size: number; missingSize: number; files: ModelFile[]; missing: string[]; termsAccepted: boolean; job: Job | null; failure: string | null }
const saved = new Map<string, ModelStatus>();
const bytes = (size: number) => `${(size / 1_000_000).toFixed(1)} MB`;
const packNames: Record<string, string> = { 'speech-en-ru-uk': 'en-ru-uk', 'speech-pl-cs-sk': 'pl-cs-sk', 'speech-fr-de': 'fr-de' };
const packList = (files: ModelFile[]) => files.filter(file => file.languages?.length).map(file => `${packNames[file.id] ?? file.languages!.join(', ')} (${bytes(file.size)})`);
/** The files' sizes by what they are, leaving out what none of them is. */
const groups = (files: ModelFile[]): [string, number][] => {
  const sum = (pick: (file: ModelFile) => boolean) => files.filter(pick).reduce((total, file) => total + file.size, 0);
  return ([
    ['Speech packs', sum(file => !!file.languages?.length)],
    ['Language detection', sum(file => file.id === 'speech-lid')],
    ['Voice detection', sum(file => file.id === 'speech-vad')],
    ['Commands model and tokenizer', sum(file => file.id.startsWith('commands-'))],
    ['Commands runtime', sum(file => file.id === 'transformers' || file.id.startsWith('onnx-'))],
    ['Speech runtime', sum(file => file.id.startsWith('speech-wasm'))],
  ] as [string, number][]).filter(([, size]) => size > 0);
};
const breakdown = (files: ModelFile[]) => groups(files).map(([label, size]) => `${label} ${bytes(size)}`).join(' · ');
/** What Download fetches and under which licences, for the log block of its confirmation. */
const downloadDetails = (status: ModelStatus) => {
  const missing = status.files.filter(file => status.missing.includes(file.id)), packs = packList(missing);
  return [
    ...groups(missing).map(([label, size]) => label === 'Speech packs' ? `Speech packs ${bytes(size)}: ${packs.join(', ')}`
      : label.startsWith('Commands model') ? `${label} (FunctionGemma 270M) ${bytes(size)}` : `${label} ${bytes(size)}`),
    '',
    'TinyASR is Apache-2.0. FunctionGemma is provided under the Gemma Terms of Use.',
    'The files are shared by voice apps on this PC.',
  ].join('\n');
};

async function json<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const value = await response.json();
  if (!response.ok) throw new Error(value.error ?? 'Could not read voice models');
  return value as T;
}

/**
 * The voice models of the app `projectId` that its library `library` selects: read on open, after its Languages are saved,
 * and every second while they download. The last answer for each app is drawn at once while the page reads it anew. A
 * download that starts or ends has the app's required items (Play, the dots) read again.
 */
function useVoiceModels(projectId: string, library: string) {
  const [read, setRead] = useState<{ id: string; status: ModelStatus | null }>(() => ({ id: projectId, status: saved.get(projectId) ?? null }));
  const [problem, setProblem] = useState('');
  const status = read.id === projectId ? read.status : saved.get(projectId) ?? null;
  const request = useRef(0);
  const url = `${projectUrl(projectId)}/voice-models`;
  const show = useCallback((next: ModelStatus) => { saved.set(projectId, next); setRead({ id: projectId, status: next }); }, [projectId]);
  const refresh = useCallback(async () => {
    const version = ++request.current;
    try {
      const next = await json<ModelStatus>(url, { cache: 'no-store' });
      if (version === request.current) { show(next); setProblem(''); }
    } catch (error) { if (version === request.current) setProblem(error instanceof Error ? error.message : String(error)); }
  }, [url, show]);
  useEffect(() => {
    setProblem('');
    void refresh();
    const onSaved = (event: Event) => {
      const change = (event as CustomEvent<{ id: string; library: string; name: string }>).detail;
      if (change.id === projectId && change.library === library && change.name === 'languages') void refresh();
    };
    document.addEventListener('component-settings-saved', onSaved);
    return () => { request.current++; document.removeEventListener('component-settings-saved', onSaved); };
  }, [projectId, library, refresh]);
  const jobId = status?.job?.id;
  useEffect(() => {
    if (!jobId) return;
    let stopped = false;
    let polling = false;
    const poll = async () => {
      if (polling) return;
      polling = true;
      try {
        const job = await json<Job>(`/api/jobs/${jobId}`, { cache: 'no-store' });
        if (stopped) return;
        if (!['queued', 'running'].includes(job.state)) { await refresh(); void refreshRequiredItems(projectId); }
        else { const current = saved.get(projectId); if (current) show({ ...current, job }); }
      } catch (error) { if (!stopped) setProblem(error instanceof Error ? error.message : String(error)); }
      finally { polling = false; }
    };
    const timer = window.setInterval(() => void poll(), 1000);
    return () => { stopped = true; window.clearInterval(timer); };
  }, [jobId, projectId, refresh, show]);
  const download = async () => {
    if (!status) return;
    try {
      const latest = await json<ModelStatus>(url, { cache: 'no-store' });
      if (!latest.termsAccepted) {
        // One sentence says what Download does, the terms it accepts named in it; the rest goes in the log block.
        const accepted = await askIn(selector => document.querySelector<HTMLElement>(selector), {
          title: 'Download voice models?',
          message: `Download ${bytes(latest.missingSize)} and accept the Gemma Terms of Use.`,
          link: GEMMA_TERMS_URL, linkLabel: 'Gemma Terms of Use', details: downloadDetails(latest), ok: 'Download', cancel: 'Cancel',
        });
        if (!accepted) return;
      }
      const job = await json<Job>(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ acceptTerms: !latest.termsAccepted }) });
      show({ ...latest, termsAccepted: true, job, failure: null });
      setProblem('');
      void refreshRequiredItems(projectId);
    } catch (error) { setProblem(error instanceof Error ? error.message : String(error)); }
  };
  const cancel = async () => {
    if (!jobId) return;
    try { await json(`/api/jobs/${jobId}/cancel`, { method: 'POST' }); }
    catch (error) { setProblem(error instanceof Error ? error.message : String(error)); }
  };
  const openFolder = async () => {
    try { await json(`${url}/open-folder`, { method: 'POST' }); setProblem(''); }
    catch (error) { setProblem(error instanceof Error ? error.message : String(error)); }
  };
  return { status, problem, download, cancel, openFolder };
}

/**
 * The voice models in their small tab: yellow with their size, parts, terms and Download while some are missing (and the
 * last download's failure), their progress and Cancel while they download, green with their size, parts and folder once
 * they are on this PC.
 */
export function VoiceModels({ projectId, library }: { projectId: string; library: string }) {
  const voice = useVoiceModels(projectId, library), { status, problem } = voice;
  const job = status?.job, progress = job?.progress;
  const percent = progress?.total ? Math.min(100, Math.floor(progress.at * 100 / progress.total)) : 0;
  const missing = status ? status.files.filter(file => status.missing.includes(file.id)) : [];
  const detail = status ? breakdown(missing.length ? missing : status.files) : '';
  return <section className="ds-stack" aria-label="Voice models">
    <Notice tone={job ? 'info' : status && !missing.length ? 'ok' : 'warn'}
      message={job ? `Downloading voice models: ${percent}% of ${bytes(progress?.total ?? status.missingSize)}`
        : status ? <>{missing.length ? 'Voice models for this app are not on this PC: ' : ''}{bytes(missing.length ? status.missingSize : status.size)}{detail ? ` · ${detail}` : ''}
          {missing.length && status.failure ? <><br /><span className="field-error">{status.failure}</span></> : null}
          {missing.length ? <><br /><a style={{ whiteSpace: 'nowrap' }} href={GEMMA_TERMS_URL} target="_blank" rel="noopener noreferrer">Read the terms</a></> : null}</>
          : 'Voice models'}
      value={job ? <Button size="sm" onClick={() => void voice.cancel()}>Cancel</Button>
        : status && !missing.length ? <IconButton size="sm" icon="folder" label="Open models folder" tooltip="Open models folder" onClick={() => void voice.openFolder()} />
          : <Button size="sm" disabled={!status} onClick={() => void voice.download()}>{status ? 'Download' : 'Refreshing'}</Button>} />
    {problem ? <Alert tone="error" role="alert">{problem}</Alert> : null}
  </section>;
}
