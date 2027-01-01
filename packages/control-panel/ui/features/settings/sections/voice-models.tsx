import { useCallback, useEffect, useState } from 'react';
import { Alert, Badge, Button, Flex } from '../../../design-system/components/index.ts';
import { projectUrl } from '../../apps/app-icon.ts';
import { askIn } from '../../apps/ask-dialog-controller.js';

interface Job {
  id: number;
  state: string;
  progress?: { at: number; total: number | null } | null;
  error?: string | null;
}
interface ModelStatus { size: number; missing: string[]; job: Job | null }
const saved = new Map<string, ModelStatus>();
const bytes = (size: number) => `${(size / 1_000_000).toFixed(1)} MB`;

async function json<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const value = await response.json();
  if (!response.ok) throw new Error(value.error ?? 'Could not read voice models');
  return value as T;
}

export function VoiceModels({ projectId, onAttention }: { projectId: string; onAttention: (value: boolean) => void }) {
  const [status, setStatus] = useState<ModelStatus | null>(() => saved.get(projectId) ?? null);
  const [problem, setProblem] = useState('');
  const url = `${projectUrl(projectId)}/voice-models`;
  const refresh = useCallback(async () => {
    try {
      const next = await json<ModelStatus>(url, { cache: 'no-store' });
      saved.set(projectId, next); setStatus(next); setProblem('');
    } catch (error) { setProblem(error instanceof Error ? error.message : String(error)); }
  }, [projectId, url]);
  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => { onAttention(!!status && (status.missing.length > 0 || !!status.job)); }, [status, onAttention]);
  const jobId = status?.job?.id;
  useEffect(() => {
    if (!jobId) return;
    let stopped = false;
    const poll = async () => {
      try {
        const job = await json<Job>(`/api/jobs/${jobId}`, { cache: 'no-store' });
        if (stopped) return;
        if (!['queued', 'running'].includes(job.state)) {
          if (job.state === 'failed') setProblem(job.error ?? 'Download failed');
          await refresh();
          if (job.state === 'failed') setProblem(job.error ?? 'Download failed');
        } else setStatus(current => {
          if (!current) return current;
          const next = { ...current, job }; saved.set(projectId, next); return next;
        });
      } catch (error) { if (!stopped) setProblem(error instanceof Error ? error.message : String(error)); }
    };
    const timer = window.setInterval(() => void poll(), 1000);
    return () => { stopped = true; window.clearInterval(timer); };
  }, [jobId, projectId, refresh]);
  const download = async () => {
    if (!status) return;
    const accepted = await askIn(selector => document.querySelector<HTMLElement>(selector), {
      title: 'Download voice models?',
      message: `${bytes(status.size)} for this app. The files are shared by voice apps on this PC. Accept the Gemma Terms of Use to download the commands model.`,
      link: 'https://ai.google.dev/gemma/terms', ok: 'Accept and download', cancel: 'Cancel',
    });
    if (!accepted) return;
    try {
      const job = await json<Job>(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ acceptTerms: true }) });
      setStatus(current => {
        if (!current) return current;
        const next = { ...current, job }; saved.set(projectId, next); return next;
      });
      setProblem('');
    } catch (error) { setProblem(error instanceof Error ? error.message : String(error)); }
  };
  const cancel = async () => {
    if (!jobId) return;
    try { await json(`/api/jobs/${jobId}/cancel`, { method: 'POST' }); }
    catch (error) { setProblem(error instanceof Error ? error.message : String(error)); }
  };
  const progress = status?.job?.progress;
  const percent = progress?.total ? Math.min(100, Math.floor(progress.at * 100 / progress.total)) : 0;
  return <section className="ds-stack settings-subgroup ds-section-divider" aria-label="Models">
    <h3 className="ds-section-label">Models</h3>
    <Alert role="status" style={status && (status.job || !status.missing.length) ? {
      color: 'var(--ds-text-secondary)', background: 'var(--ds-surface-subtle)',
      borderInlineStart: `3px solid ${status.job ? 'var(--ds-interactive)' : 'var(--ds-success)'}`,
    } : undefined}><Flex align="center" justify="between" gap={12}>
      {status?.job ? <span>Downloading voice models: {percent}% of {bytes(status.size)}</span>
        : status ? <span><Badge tone={status.missing.length ? 'warn' : 'ok'}>{status.missing.length ? 'Prerequisite' : 'On this PC'}</Badge> {status.missing.length ? 'Voice models for this app are not on this PC: ' : ''}{bytes(status.size)}</span>
          : <span>Voice models</span>}
      {status?.job ? <Button size="sm" onClick={() => void cancel()}>Cancel</Button>
        : <Button size="sm" disabled={!status || !status.missing.length} onClick={() => void download()}>{status ? 'Download' : 'Refreshing'}</Button>}
    </Flex></Alert>
    {problem ? <Alert tone="error" role="alert">{problem}</Alert> : null}
  </section>;
}
