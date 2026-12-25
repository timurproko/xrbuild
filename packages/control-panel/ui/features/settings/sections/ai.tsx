import { useEffect, useSyncExternalStore } from 'react';
import type { AiAvailability, AppAiSettings } from '../../../../src/agents-contract.ts';
import { Field, NumberInput, SelectField, Switch, packFields } from '../../../design-system/components/index.ts';
import { APP_AI_DEFAULTS, APP_AI_LIMITS } from './ai-limits.ts';
import { registerSection, type SectionProps } from '../registry.ts';

interface AiAnswer { settings: AppAiSettings; revision: number; providers: AiAvailability['providers']; available: boolean; reason?: string }

/**
 * What the AI tab knows of one app. It lives outside the tab because the Apps page makes the Settings card again on every
 * redraw: a tab made again draws this at once instead of waiting for a read. `saves` counts saves under way and `writes`
 * every save begun, so a read that overlapped a save is dropped: the save's own answer is newer.
 */
interface Known { answer: AiAnswer | null; problem: string | null; saves: number; writes: number }
const NOTHING_KNOWN: Known = { answer: null, problem: null, saves: 0, writes: 0 };
const known = new Map<string, Known>();
const reading = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();

const knownOf = (projectId: string) => known.get(projectId) ?? NOTHING_KNOWN;
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
/** A change that leaves what is known as it was draws nothing: an unchanged answer keeps the tab exactly as it is. */
function update(projectId: string, change: (current: Known) => Known) {
  const current = knownOf(projectId), next = change(current);
  if (JSON.stringify(next) === JSON.stringify(current)) return;
  known.set(projectId, next);
  for (const listener of [...listeners]) listener();
}

const route = (projectId: string) => `/api/projects/${encodeURIComponent(projectId)}/ai`;
const message = (error: unknown) => error instanceof Error ? error.message : String(error);
async function request(projectId: string, init?: RequestInit): Promise<AiAnswer> {
  const response = await fetch(route(projectId), { cache: 'no-store', ...init });
  const data = await response.json();
  if (!response.ok) throw new Error(data?.error || `The panel answered ${response.status}`);
  return data as AiAnswer;
}

/** Reads the app's settings and what the Agents plugin offers; tabs drawn while a read is under way share it. */
function refresh(projectId: string): void {
  if (reading.has(projectId)) return;
  const writes = knownOf(projectId).writes;
  const overlapped = (current: Known) => current.saves > 0 || current.writes !== writes;
  reading.set(projectId, request(projectId).then(
    answer => update(projectId, current => overlapped(current) ? current : { ...current, answer, problem: null }),
    error => update(projectId, current => overlapped(current) ? current : { ...current, problem: message(error) }),
  ).finally(() => reading.delete(projectId)));
}

/** Shows the change at once and saves it; a refused save puts the last saved answer back. */
async function save(projectId: string, patch: Partial<AppAiSettings>) {
  const before = knownOf(projectId).answer;
  if (!before) return;
  const settings = { ...before.settings, ...patch };
  update(projectId, current => ({ ...current, answer: { ...before, settings }, saves: current.saves + 1, writes: current.writes + 1 }));
  try {
    const answer = await request(projectId, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ settings, revision: before.revision }) });
    update(projectId, current => ({ ...current, answer, problem: null, saves: current.saves - 1 }));
  } catch (error) {
    update(projectId, current => ({ ...current, answer: before, problem: message(error), saves: current.saves - 1 }));
  }
}

const clamp = (value: number, { min, max }: { min: number; max: number }) => Math.min(max, Math.max(min, Math.round(value)));
const SETTINGS_BEFORE_ANSWER: AppAiSettings = { enabled: false, provider: '', model: '', ...APP_AI_DEFAULTS };

/**
 * AI: whether this app may call an AI provider, and within which limits. It loads and saves on its own: the settings are not
 * part of the portable run snapshot. Until the first answer the same controls show, disabled, with Refreshing in the dropdowns.
 */
function Ai({ model }: SectionProps) {
  const projectId = model.ai!.projectId;
  const { answer, problem, saves } = useSyncExternalStore(subscribe, () => knownOf(projectId), () => NOTHING_KNOWN);
  useEffect(() => { refresh(projectId); }, [projectId]);

  const settings = answer?.settings ?? SETTINGS_BEFORE_ANSWER, providers = answer?.providers ?? [];
  const refreshing = !answer && !problem ? 'Refreshing' : null;
  const provider = providers.find(entry => entry.id === settings.provider);
  const defaultModel = provider?.defaultModel ?? providers[0]?.defaultModel ?? '';
  const modelIds = provider?.models ?? [];
  const number = (key: 'maxTokens' | 'callsPerMinute', label: string, name: string) => (
    <Field label={label}>
      <NumberInput label={label.toLowerCase()} name={name} min={APP_AI_LIMITS[key].min} max={APP_AI_LIMITS[key].max} key={`${key}${settings[key]}`}
        defaultValue={settings[key] || APP_AI_DEFAULTS[key]} disabled={!answer}
        onBlur={event => { const value = clamp(Number(event.target.value) || APP_AI_DEFAULTS[key], APP_AI_LIMITS[key]); if (value !== settings[key]) void save(projectId, { [key]: value }); }} />
    </Field>
  );
  const note = !answer ? null : answer.available ? 'Calls use your own key through the provider you chose.' : answer.reason ?? 'No AI provider is ready; add a key in Settings > Agents.';
  return (
    <div className="settings-grid" data-ai-section="" aria-busy={!!refreshing || saves > 0 || undefined}>
      {packFields([
        { key: 'enabled', compact: true, node: (
          <Field as="div" label={<span id="settings-ai-allow-label">Allow AI</span>}>
            <Switch name="ai-enabled" aria-labelledby="settings-ai-allow-label" data-no-tooltip="" checked={settings.enabled} disabled={!answer || (!answer.available && !settings.enabled)}
              onChange={event => void save(projectId, { enabled: event.target.checked })} />
          </Field>
        ) },
        { key: 'provider', compact: false, node: (
          <SelectField label="Provider" name="ai-provider" value={settings.provider} options={['', ...providers.map(entry => entry.id)]} raw busyLabel={refreshing}
            labels={{ '': 'Choose', ...Object.fromEntries(providers.map(entry => [entry.id, entry.label])) }} disabled={!providers.length}
            onChange={id => { if (id !== settings.provider) void save(projectId, { provider: id, model: '' }); }} />
        ) },
        { key: 'model', compact: false, node: (
          <SelectField label="Model" name="ai-model" value={settings.model} options={['', ...modelIds]} raw busyLabel={refreshing}
            labels={{ '': defaultModel ? `Provider default (${defaultModel})` : 'Provider default' }}
            disabled={!modelIds.length} onChange={id => { if (id !== settings.model) void save(projectId, { model: id }); }} />
        ) },
        { key: 'maxTokens', compact: true, node: number('maxTokens', 'Tokens per call', 'ai-max-tokens') },
        { key: 'callsPerMinute', compact: true, node: number('callsPerMinute', 'Calls per minute', 'ai-calls-per-minute') },
      ])}
      {note ? <p className="xrb-help settings-ai-note">{note}</p> : null}
      {problem ? <p className="errors" role="alert">{problem}</p> : null}
    </div>
  );
}

registerSection({ key: 'ai', title: 'AI', when: (_features, model) => !!model.ai, Component: Ai });
