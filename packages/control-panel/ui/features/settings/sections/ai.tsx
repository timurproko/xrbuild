import { useEffect, useSyncExternalStore } from 'react';
import type { AiAvailability, AppAiSettings, AppAiStorage } from '../../../../src/agents-contract.ts';
import type { PluginServicesAvailability } from '../../../../src/plugin-services-availability.ts';
import { Button, CompactFields, Field, Grid, Help, Notice, NumberInput, SelectField, Stack } from '../../../design-system/components/index.ts';
import { ServicesNotice, servicesNeedRestart } from '../../shell/services-notice.tsx';
import { AI_KEY_OFF } from '../../../shared/ai-notices.ts';
import { MODEL_SEARCH } from '../../../shared/model-search.ts';
import { revisionedPatches } from '../../../services/revisioned-patches.ts';
import { isAiStorage, storagePicker } from '../../plugins/agents/storage-picker.ts';
import { APP_AI_DEFAULTS, APP_AI_LIMITS } from './ai-limits.ts';

/** `servicesAbsent`: the panel answered while its plugin services were away, so the providers and `available` say nothing. */
interface AiAnswer extends AiAvailability, PluginServicesAvailability { settings: AppAiSettings; revision: string }

/**
 * What the AI tab knows of one app. It lives outside the tab because the Apps page makes the settings cards again on every
 * redraw: a tab made again draws this at once instead of waiting for a read. `saves` counts saves under way and `writes`
 * every save begun, so a read that overlapped a save is dropped: the save's own answer is newer.
 */
interface Known { answer: AiAnswer | null; services: PluginServicesAvailability; problem: string | null; saveProblem: string | null; patch: Partial<AppAiSettings> | null; writes: number }
const NOTHING_KNOWN: Known = { answer: null, services: {}, problem: null, saveProblem: null, patch: null, writes: 0 };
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
 * would show the provider-key prompt until the AI plugin is back. Track service availability separately from this offer.
 */
function withKnownOffer(answer: AiAnswer, before: AiAnswer | null): AiAnswer {
  if (!answer.servicesAbsent || !before || before.servicesAbsent) return answer;
  if ((answer.settings.storage ?? before.settings.storage) !== before.settings.storage) return answer;
  return { ...before, settings: { ...answer.settings, storage: answer.settings.storage ?? before.settings.storage }, revision: answer.revision };
}

function received(current: Known, answer: AiAnswer): Known {
  const { servicesAbsent, servicesRecovery } = answer;
  return { ...current, answer: withKnownOffer(answer, current.answer), services: { servicesAbsent, servicesRecovery }, problem: null };
}

const route = (projectId: string) => `/api/projects/${encodeURIComponent(projectId)}/ai`;
const message = (error: unknown) => error instanceof Error ? error.message : String(error);
class AiRequestError extends Error {
  readonly status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}
async function request(projectId: string, init?: RequestInit): Promise<AiAnswer> {
  const response = await fetch(route(projectId), { cache: 'no-store', ...init });
  const data = await response.json();
  if (!response.ok) throw new AiRequestError(response.status, data?.error || `The panel answered ${response.status}`);
  return data as AiAnswer;
}

/** Reads the app's settings and what the Agents plugin offers; tabs drawn while a read is under way share it. */
function refresh(projectId: string): void {
  if (reading.has(projectId) || knownOf(projectId).patch) return;
  const writes = knownOf(projectId).writes;
  const overlapped = (current: Known) => !!current.patch || current.writes !== writes;
  reading.set(projectId, request(projectId).then(
    answer => update(projectId, current => overlapped(current) ? current : received(current, answer)),
    error => update(projectId, current => overlapped(current) ? current : { ...current, problem: message(error) }),
  ).finally(() => reading.delete(projectId)));
}

const writer = revisionedPatches<string, AiAnswer, Partial<AppAiSettings>>({
  current: id => knownOf(id).answer,
  read: request,
  write: (id, current, patch) => request(id, { method: 'PUT', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ settings: { ...current.settings, ...patch }, revision: current.revision }) }),
  isConflict: error => error instanceof AiRequestError && error.status === 409,
  accept: (id, answer, saved) => update(id, current => ({ ...received(current, answer), saveProblem: saved ? null : current.saveProblem })),
  changed: id => update(id, current => ({ ...current, patch: writer.pending(id) })),
  failed: id => update(id, current => ({ ...current, saveProblem: 'Could not save. Try again.' })),
});

/** A patch is optimistic, but only a real service answer can supply its write revision. */
function save(projectId: string, patch: Partial<AppAiSettings>) {
  update(projectId, current => ({ ...current, writes: current.writes + 1 }));
  return writer.enqueue(projectId, patch);
}
function showPending(answer: AiAnswer | null, patch: Partial<AppAiSettings> | null) {
  if (!answer || !patch) return answer;
  const settings = { ...answer.settings, ...patch };
  return { ...answer, settings, ...(settings.storage !== answer.settings.storage ? { providers: [], disabledKeys: [], available: false } : {}) };
}

const clamp = (value: number, { min, max }: { min: number; max: number }) => Math.min(max, Math.max(min, Math.round(value)));
const SETTINGS_BEFORE_ANSWER: AppAiSettings = { enabled: false, provider: '', key: '', model: '', ...APP_AI_DEFAULTS };

/** The card header and body share the app's AI settings, kept on this PC outside Run presets. */
export function useAiSettings(projectId: string | undefined) {
  const known = useSyncExternalStore(subscribe, () => projectId ? knownOf(projectId) : NOTHING_KNOWN, () => NOTHING_KNOWN);
  useEffect(() => { if (projectId) refresh(projectId); }, [projectId]);
  const answer = showPending(known.answer, known.patch), problem = known.saveProblem ?? known.problem;
  const waiting = !answer || !!answer.servicesAbsent;
  const restart = servicesNeedRestart(known.services);
  useEffect(() => {
    if (!projectId || !known.services.servicesAbsent) return;
    const timer = setInterval(() => refresh(projectId), 3_000);
    return () => clearInterval(timer);
  }, [projectId, known.services.servicesAbsent]);
  return { ...known, answer, problem, saves: known.patch ? 1 : 0, waiting, restart, busy: (!restart && waiting && !problem) || !!known.patch,
    configured: !restart && !waiting && !!answer?.available, enabled: answer?.settings.enabled ?? known.patch?.enabled ?? false,
    setEnabled: (enabled: boolean) => { if (projectId) void save(projectId, { enabled }); } };
}

/** Configure opens the Agents plugin without changing the app's saved settings. */
export function AiSettings({ projectId, state, onConfigure, onRestart }: { projectId: string; state: ReturnType<typeof useAiSettings>; onConfigure(storage: AppAiStorage): void; onRestart(): void }) {
  const { answer, problem, waiting, restart, configured, enabled } = state;
  if (restart || (waiting && !problem)) return <ServicesNotice data-ai-services="" restart={restart} checking="Checking AI"
    unavailable="AI is not loaded. Restart the panel to use it." onRestart={onRestart} />;
  const settings = answer?.settings ?? SETTINGS_BEFORE_ANSWER, providers = answer?.providers ?? [];
  const storage = settings.storage ?? 'this-pc';
  const cloud = answer?.storageOptions?.find(option => option.id === 'cloudflare');
  const needsSignIn = storage === 'cloudflare' && !!cloud?.state && cloud.state !== 'ready';
  const provider = providers.find(entry => entry.id === settings.provider);
  const defaultModel = provider?.defaultModel ?? '';
  const showFields = configured && enabled;
  const modelIds = provider?.models ?? [];
  // Settings saved before keys had ids name none, which is the provider's default key. A chosen key the provider no longer
  // has stays the value, so the app's calls keep being refused until another key is chosen instead of moving to a key
  // nobody chose.
  const keys = provider?.keys ?? [], chosenKey = settings.key ?? '';
  const keyOff = !waiting && chosenKey ? answer?.disabledKeys?.find(key => key.provider === settings.provider && key.id === chosenKey) : undefined;
  const keyGone = !keyOff && !!provider && !!chosenKey && !keys.some(key => key.id === chosenKey);
  const keyField = <SelectField label="Provider key" name="ai-key" value={provider || keyOff ? chosenKey : ''} raw
    options={provider ? ['', ...keys.map(key => key.id)] : ['']}
    labels={{ ...(provider ? { '': keys[0] ? `Provider default (${keys[0].name})` : 'Provider default', ...Object.fromEntries(keys.map(key => [key.id, key.name])) } : {}),
      ...(keyOff ? { [chosenKey]: `${keyOff.name} (off)` } : keyGone ? { [chosenKey]: 'Deleted key (not available)' } : {}) }}
    defaultLabel={provider ? undefined : 'No keys available'} disabled={!provider}
    error={keyOff ? AI_KEY_OFF : keyGone ? 'This key was deleted. Choose another key; until then this app’s AI calls are refused.' : null}
    onChange={id => { if (id !== chosenKey) void save(projectId, { key: id }); }} />;
  const unconfigured = !waiting && !configured && !keyOff;
  const number = (key: 'maxTokens' | 'callsPerMinute', label: string, name: string) => (
    <Field label={label}>
      <NumberInput label={label.toLowerCase()} name={name} min={APP_AI_LIMITS[key].min} max={APP_AI_LIMITS[key].max} key={`${key}${settings[key]}`}
        defaultValue={settings[key] || APP_AI_DEFAULTS[key]}
        onBlur={event => { const value = clamp(Number(event.target.value) || APP_AI_DEFAULTS[key], APP_AI_LIMITS[key]); if (value !== settings[key]) void save(projectId, { [key]: value }); }} />
    </Field>
  );
  return (
    <Stack>
      {answer ? <Grid className="settings-grid"><SelectField label="Key storage" name="ai-storage" value={storage} raw
        {...storagePicker(answer.storageOptions, storage)} disabled={state.waiting || state.restart}
        onChange={id => { if (isAiStorage(id) && id !== storage) void save(projectId, { storage: id, provider: '', key: '', model: '' }); }} /></Grid> : null}
      {unconfigured && !state.saves ? <Notice className="settings-ai-unconfigured" message={needsSignIn ? 'Sign in to Cloudflare to use AI in this app.' : 'Add a provider key to use AI in this app.'}
        value={<Button size="sm" data-ai-configure="" onClick={() => onConfigure(storage)}>Configure</Button>} /> : null}
      {showFields ? (
        <Grid className="settings-grid">
          <SelectField label="Provider" name="ai-provider" value={provider?.id ?? ''} options={['', ...providers.map(entry => entry.id)]} raw
            labels={{ '': 'Choose a provider', ...Object.fromEntries(providers.map(entry => [entry.id, entry.label])) }} disabled={!providers.length}
            onChange={id => { if (id !== settings.provider) void save(projectId, { provider: id, key: '', model: '' }); }} />
          {keyField}
          <SelectField label="Model" name="ai-model" value={modelIds.includes(settings.model) ? settings.model : ''} options={['', ...modelIds]} raw searchable={MODEL_SEARCH}
            labels={{ '': defaultModel ? `Provider default (${defaultModel})` : 'Choose a model' }}
            disabled={!modelIds.length} onChange={id => { if (id !== settings.model) void save(projectId, { model: id }); }} />
          <CompactFields>
            {number('maxTokens', 'Tokens per call', 'ai-max-tokens')}
            {number('callsPerMinute', 'Calls per minute', 'ai-calls-per-minute')}
          </CompactFields>
        </Grid>
      ) : enabled && keyOff ? <Grid className="settings-grid">{keyField}</Grid> : null}
      {problem ? <Help as="p" error role="alert">{problem}</Help> : null}
    </Stack>
  );
}
