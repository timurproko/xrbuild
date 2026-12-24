import { useEffect, useRef, useState } from 'react';
import type { AiAvailability, AppAiSettings } from '../../../../src/agents-contract.ts';
import { Field, NumberInput, SelectField, Switch } from '../../../design-system/components/index.ts';
import { APP_AI_DEFAULTS, APP_AI_LIMITS } from './ai-limits.ts';
import { registerSection, type SectionProps } from '../registry.ts';

interface AiAnswer { settings: AppAiSettings; revision: number; providers: AiAvailability['providers']; available: boolean; reason?: string }

const route = (projectId: string) => `/api/projects/${encodeURIComponent(projectId)}/ai`;
const clamp = (value: number, { min, max }: { min: number; max: number }) => Math.min(max, Math.max(min, Math.round(value)));

/** AI: whether this app may call an AI provider, and within which limits. It loads and saves on its own: the settings are not part of the portable run snapshot. */
function Ai({ model }: SectionProps) {
  const projectId = model.ai!.projectId;
  const [answer, setAnswer] = useState<AiAnswer | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const revision = useRef(0);
  useEffect(() => {
    const abort = new AbortController();
    setAnswer(null);
    fetch(route(projectId), { cache: 'no-store', signal: abort.signal })
      .then(async response => { const data = await response.json(); if (!response.ok) throw new Error(data?.error || `The panel answered ${response.status}`); return data as AiAnswer; })
      .then(data => { revision.current = data.revision; setAnswer(data); setProblem(null); })
      .catch(error => { if (!abort.signal.aborted) setProblem(error instanceof Error ? error.message : String(error)); });
    return () => abort.abort();
  }, [projectId]);

  if (!answer) return <p className="xrb-help" role="status">{problem ?? 'Loading AI settings…'}</p>;
  const { settings, providers } = answer;
  const save = async (patch: Partial<AppAiSettings>) => {
    const next = { ...settings, ...patch };
    setAnswer({ ...answer, settings: next });
    setSaving(true);
    try {
      const response = await fetch(route(projectId), { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ settings: next, revision: revision.current }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data?.error || `The panel answered ${response.status}`);
      revision.current = data.revision; setAnswer(data); setProblem(null);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
      setAnswer(answer);
    } finally { setSaving(false); }
  };
  const provider = providers.find(entry => entry.id === settings.provider);
  const defaultModel = provider?.defaultModel ?? providers[0]?.defaultModel ?? '';
  const modelIds = provider?.models ?? [];
  const number = (key: 'maxTokens' | 'callsPerMinute', label: string, name: string) => (
    <Field label={label}>
      <NumberInput label={label.toLowerCase()} name={name} min={APP_AI_LIMITS[key].min} max={APP_AI_LIMITS[key].max} key={`${key}${settings[key]}`}
        defaultValue={settings[key] || APP_AI_DEFAULTS[key]}
        onBlur={event => { const value = clamp(Number(event.target.value) || APP_AI_DEFAULTS[key], APP_AI_LIMITS[key]); if (value !== settings[key]) void save({ [key]: value }); }} />
    </Field>
  );
  return (
    <div className="settings-grid" data-ai-section="" aria-busy={saving || undefined}>
      <Field as="div" label={<span id="settings-ai-allow-label">Allow AI</span>}>
        <Switch name="ai-enabled" aria-labelledby="settings-ai-allow-label" data-no-tooltip="" checked={settings.enabled} disabled={!answer.available && !settings.enabled}
          onChange={event => void save({ enabled: event.target.checked })} />
      </Field>
      <SelectField label="Provider" name="ai-provider" value={settings.provider} options={['', ...providers.map(entry => entry.id)]} raw
        labels={{ '': 'Any ready provider', ...Object.fromEntries(providers.map(entry => [entry.id, entry.label])) }} disabled={!providers.length}
        onChange={id => { if (id !== settings.provider) void save({ provider: id, model: '' }); }} />
      <SelectField label="Model" name="ai-model" value={settings.model} options={['', ...modelIds]} raw labels={{ '': defaultModel ? `Provider default (${defaultModel})` : 'Provider default' }}
        disabled={!modelIds.length} onChange={id => { if (id !== settings.model) void save({ model: id }); }} />
      {number('maxTokens', 'Tokens per call', 'ai-max-tokens')}
      {number('callsPerMinute', 'Calls per minute', 'ai-calls-per-minute')}
      <p className="xrb-help settings-ai-note">
        Calls go from your PC through the provider you chose, with your own key, and the provider bills you. The app never sees the key.
        {!answer.available ? <> {answer.reason ?? 'No AI provider is ready.'} <a href="/settings" data-ai-agents-link="">Set one up in Settings › Agents</a>.</> : null}
      </p>
      {problem ? <p className="errors" role="alert">{problem}</p> : null}
    </div>
  );
}

registerSection({ key: 'ai', title: 'AI', when: (_features, model) => !!model.ai, Component: Ai });
