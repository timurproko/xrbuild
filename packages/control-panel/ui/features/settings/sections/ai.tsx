import { useEffect, useSyncExternalStore } from 'react';
import type { AiAvailability, AppAiSettings } from '../../../../src/agents-contract.ts';
import { Button, CompactFields, Field, Grid, Help, Item, NumberInput, SelectField, Stack, Switch } from '../../../design-system/components/index.ts';
import { APP_AI_DEFAULTS, APP_AI_LIMITS } from './ai-limits.ts';

/** `servicesAbsent`: the panel answered while its plugin services were away, so the providers and `available` say nothing. */
interface AiAnswer { settings: AppAiSettings; revision: number; providers: AiAvailability['providers']; available: boolean; servicesAbsent?: boolean }

/**
 * What the AI tab knows of one app. It lives outside the tab because the Apps page makes the settings cards again on every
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

/**
 * An answer given while the panel's plugin services are away keeps the providers the tab knew: drawn as it came, a reload
 * would show Not configured until the Agents plugin is back. With nothing known yet it stays marked, and the controls wait.
 */
function withKnownOffer(answer: AiAnswer, before: AiAnswer | null): AiAnswer {
  if (!answer.servicesAbsent || !before || before.servicesAbsent) return answer;
  return { settings: answer.settings, revision: answer.revision, providers: before.providers, available: before.available };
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
    answer => update(projectId, current => overlapped(current) ? current : { ...current, answer: withKnownOffer(answer, current.answer), problem: null }),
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
    update(projectId, current => ({ ...current, answer: withKnownOffer(answer, before), problem: null, saves: current.saves - 1 }));
  } catch (error) {
    update(projectId, current => ({ ...current, answer: before, problem: message(error), saves: current.saves - 1 }));
  }
}

const clamp = (value: number, { min, max }: { min: number; max: number }) => Math.min(max, Math.max(min, Math.round(value)));
const SETTINGS_BEFORE_ANSWER: AppAiSettings = { enabled: false, provider: '', key: '', model: '', ...APP_AI_DEFAULTS };

/**
 * The App card's AI tab: whether this app may call an AI provider, and within which limits. It loads and saves on its own, beside
 * the app on this PC: no Run preset holds or applies it. Until the first answer the same controls show, disabled, with
 * Refreshing in the dropdowns. Configure opens the Agents plugin without changing the app's saved settings.
 */
export function AiSettings({ projectId, onConfigure }: { projectId: string; onConfigure(): void }) {
  const { answer, problem, saves } = useSyncExternalStore(subscribe, () => knownOf(projectId), () => NOTHING_KNOWN);
  useEffect(() => { refresh(projectId); }, [projectId]);

  const settings = answer?.settings ?? SETTINGS_BEFORE_ANSWER, providers = answer?.providers ?? [];
  const waiting = !answer || !!answer.servicesAbsent;
  const refreshing = waiting && !problem ? 'Refreshing' : null;
  const provider = providers.find(entry => entry.id === settings.provider);
  const defaultModel = provider?.defaultModel ?? '';
  const unconfigured = !!answer && !waiting && !answer.available;
  // An app with a saved provider can still show its settings when no provider is ready.
  const showFields = !unconfigured || !!settings.provider;
  const modelIds = provider?.models ?? [];
  // Settings saved before keys had ids name none, which is the provider's default key. A chosen key the provider no longer
  // has stays the value, so the app's calls keep being refused until another key is chosen instead of moving to a key
  // nobody chose.
  const keys = provider?.keys ?? [], chosenKey = settings.key ?? '';
  const keyGone = !!provider && !!chosenKey && !keys.some(key => key.id === chosenKey);
  const number = (key: 'maxTokens' | 'callsPerMinute', label: string, name: string) => (
    <Field label={label}>
      <NumberInput label={label.toLowerCase()} name={name} min={APP_AI_LIMITS[key].min} max={APP_AI_LIMITS[key].max} key={`${key}${settings[key]}`}
        defaultValue={settings[key] || APP_AI_DEFAULTS[key]} disabled={waiting || unconfigured}
        onBlur={event => { const value = clamp(Number(event.target.value) || APP_AI_DEFAULTS[key], APP_AI_LIMITS[key]); if (value !== settings[key]) void save(projectId, { [key]: value }); }} />
    </Field>
  );
  return (
    <Stack data-ai-section="" aria-busy={!!refreshing || saves > 0 || undefined}>
      {unconfigured ? <Item tone="accent" className="settings-ai-unconfigured" role="status" title="Not configured" value={<Button size="sm" data-ai-configure="" onClick={onConfigure}>Configure</Button>} /> : null}
      {showFields ? (
        <Grid className="settings-grid">
          <Field as="div" label={<span id="settings-ai-allow-label">Allow AI</span>}>
            <Switch name="ai-enabled" aria-labelledby="settings-ai-allow-label" data-no-tooltip="" checked={settings.enabled} disabled={waiting || unconfigured}
              onChange={event => void save(projectId, { enabled: event.target.checked })} />
          </Field>
          <SelectField label="Provider" name="ai-provider" value={provider?.id ?? ''} options={['', ...providers.map(entry => entry.id)]} raw busyLabel={refreshing}
            labels={{ '': 'Choose a provider', ...Object.fromEntries(providers.map(entry => [entry.id, entry.label])) }} disabled={!providers.length}
            onChange={id => { if (id !== settings.provider) void save(projectId, { provider: id, key: '', model: '' }); }} />
          <SelectField label="Provider key" name="ai-key" value={provider ? chosenKey : ''} raw busyLabel={refreshing}
            options={provider ? ['', ...keys.map(key => key.id)] : ['']}
            labels={provider ? { '': keys[0] ? `Provider default (${keys[0].name})` : 'Provider default', ...Object.fromEntries(keys.map(key => [key.id, key.name])), ...(keyGone ? { [chosenKey]: 'Deleted key (not available)' } : {}) } : {}}
            defaultLabel={provider ? undefined : 'No keys available'} disabled={!provider}
            error={keyGone ? 'This key was deleted. Choose another key; until then this app’s AI calls are refused.' : null}
            onChange={id => { if (id !== chosenKey) void save(projectId, { key: id }); }} />
          <SelectField label="Model" name="ai-model" value={modelIds.includes(settings.model) ? settings.model : ''} options={['', ...modelIds]} raw busyLabel={refreshing}
            labels={{ '': defaultModel ? `Provider default (${defaultModel})` : 'Choose a model' }}
            disabled={!modelIds.length} onChange={id => { if (id !== settings.model) void save(projectId, { model: id }); }} />
          <CompactFields>
            {number('maxTokens', 'Tokens per call', 'ai-max-tokens')}
            {number('callsPerMinute', 'Calls per minute', 'ai-calls-per-minute')}
          </CompactFields>
        </Grid>
      ) : null}
      {problem ? <Help as="p" error role="alert">{problem}</Help> : null}
    </Stack>
  );
}
