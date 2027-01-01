import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Badge, Button, IconButton, Notice } from '../../../design-system/components/index.ts';
import { GEMMA_TERMS_URL } from '../../../shared/models/voice-terms.ts';
import { projectUrl } from '../../apps/app-icon.ts';
import { askIn } from '../../apps/ask-dialog-controller.js';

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
const breakdown = (files: ModelFile[]) => {
  const sum = (pick: (file: ModelFile) => boolean) => files.filter(pick).reduce((total, file) => total + file.size, 0);
  const groups: [string, number][] = [
    ['Speech packs', sum(file => !!file.languages?.length)],
    ['Language detection', sum(file => file.id === 'speech-lid')],
    ['Voice detection', sum(file => file.id === 'speech-vad')],
    ['Commands model and tokenizer', sum(file => file.id.startsWith('commands-'))],
    ['Commands runtime', sum(file => file.id === 'transformers' || file.id.startsWith('onnx-'))],
    ['Speech runtime', sum(file => file.id.startsWith('speech-wasm'))],
  ];
  return groups.filter(([, size]) => size > 0).map(([label, size]) => `${label} ${bytes(size)}`).join(' · ');
};

async function json<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const value = await response.json();
  if (!response.ok) throw new Error(value.error ?? 'Could not read voice models');
  return value as T;
}

export function VoiceModels({ projectId, onAttention }: { projectId: string; onAttention: (value: boolean) => void }) {
  const [status, setStatus] = useState<ModelStatus | null>(() => saved.get(projectId) ?? null);
  const [problem, setProblem] = useState('');
  const request = useRef(0);
  const url = `${projectUrl(projectId)}/voice-models`;
  const refresh = useCallback(async () => {
    const version = ++request.current;
    try {
      const next = await json<ModelStatus>(url, { cache: 'no-store' });
      if (version === request.current) { saved.set(projectId, next); setStatus(next); setProblem(''); }
    } catch (error) { if (version === request.current) setProblem(error instanceof Error ? error.message : String(error)); }
  }, [projectId, url]);
  useEffect(() => {
    void refresh();
    const onSaved = (event: Event) => { if ((event as CustomEvent<{ id: string }>).detail.id === projectId) void refresh(); };
    document.addEventListener('voice-languages-saved', onSaved);
    return () => { request.current++; document.removeEventListener('voice-languages-saved', onSaved); };
  }, [projectId, refresh]);
  useEffect(() => { onAttention(!!status && (status.missing.length > 0 || !!status.job)); }, [status, onAttention]);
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
        if (!['queued', 'running'].includes(job.state)) await refresh();
        else setStatus(current => {
          if (!current) return current;
          const next = { ...current, job }; saved.set(projectId, next); return next;
        });
      } catch (error) { if (!stopped) setProblem(error instanceof Error ? error.message : String(error)); }
      finally { polling = false; }
    };
    const timer = window.setInterval(() => void poll(), 1000);
    return () => { stopped = true; window.clearInterval(timer); };
  }, [jobId, projectId, refresh]);
  const download = async () => {
    if (!status) return;
    try {
      const latest = await json<ModelStatus>(url, { cache: 'no-store' });
      if (!latest.termsAccepted) {
        const accepted = await askIn(selector => document.querySelector<HTMLElement>(selector), {
          title: 'Download voice models?',
          message: `${bytes(latest.missingSize)} to download for this app's settings.\n\nSelected speech packs: ${packList(latest.files).join('; ') || 'none selected'}. This app also uses voice and language detection and the FunctionGemma 270M commands model.\n\nThe files are shared by voice apps on this PC. TinyASR is Apache-2.0; FunctionGemma is provided under the Gemma Terms of Use. Accept the terms to download the commands model.`,
          link: GEMMA_TERMS_URL, ok: 'Accept and download', cancel: 'Cancel',
        });
        if (!accepted) return;
      }
      const job = await json<Job>(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ acceptTerms: !latest.termsAccepted }) });
      setStatus(current => {
        if (!current) return current;
        const next = { ...current, termsAccepted: true, job, failure: null }; saved.set(projectId, next); return next;
      });
      setProblem('');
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
  const progress = status?.job?.progress;
  const percent = progress?.total ? Math.min(100, Math.floor(progress.at * 100 / progress.total)) : 0;
  const detail = status ? breakdown(status.missing.length ? status.files.filter(file => status.missing.includes(file.id)) : status.files) : '';
  return <section className="ds-stack settings-subgroup ds-section-divider" aria-label="Models">
    <h3 className="ds-section-label">Models</h3>
    <Notice tone={status?.job ? 'info' : status && !status.missing.length ? 'ok' : 'warn'}
      message={status?.job ? `Downloading voice models: ${percent}% of ${bytes(progress?.total ?? status.missingSize)}`
        : status ? <><Badge tone={status.missing.length ? 'warn' : 'ok'}>{status.missing.length ? 'Prerequisite' : 'On this PC'}</Badge> {status.missing.length ? 'Voice models for this app are not on this PC: ' : ''}{bytes(status.missing.length ? status.missingSize : status.size)}{detail ? ` · ${detail}` : ''}{status.missing.length > 0 && status.failure ? <><br /><span className="field-error">{status.failure}</span></> : null}{status.missing.length > 0 ? <><br /><a style={{ whiteSpace: 'nowrap' }} href={GEMMA_TERMS_URL} target="_blank" rel="noopener noreferrer">Read the terms</a></> : null}</>
          : 'Voice models'}
      value={status?.job ? <Button size="sm" onClick={() => void cancel()}>Cancel</Button>
        : status && !status.missing.length ? <IconButton size="sm" icon="folder" label="Open models folder" tooltip="Open models folder" onClick={() => void openFolder()} />
          : <Button size="sm" disabled={!status} onClick={() => void download()}>{status ? 'Download' : 'Refreshing'}</Button>} />
    {problem ? <Alert tone="error" role="alert">{problem}</Alert> : null}
  </section>;
}
