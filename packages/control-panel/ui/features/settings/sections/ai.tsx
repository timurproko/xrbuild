import { useEffect, useSyncExternalStore } from 'react';
import type { AiAvailability, AppAiSettings, AppAiStorage } from '../../../../src/agents-contract.ts';
import type { PluginServicesAvailability } from '../../../../src/plugin-services-availability.ts';
import { Button, CompactFields, Field, Grid, Help, Notice, NumberInput, SelectField, Stack } from '../../../design-system/components/index.ts';
import { EmptyState } from '../../../design-system/composites/index.ts';
import { ServicesNotice, servicesNeedRestart } from '../../shell/services-notice.tsx';
import { AI_KEY_OFF } from '../../../shared/ai-notices.ts';
import { MODEL_SEARCH } from '../../../shared/model-search.ts';
import { revisionedPatches } from '../../../services/revisioned-patches.ts';
import { isAiStorage, knownAgentsWorkspace, readAgentsWorkspace, storagePicker } from '../../plugins/agents/storage-picker.ts';
import { readAppAiSnapshot, rememberAppAiSnapshot, type AppAiSnapshot, type ProviderPresence } from './app-ai-snapshot.ts';
import { APP_AI_DEFAULTS, APP_AI_LIMITS } from './ai-limits.ts';

/** `servicesAbsent`: the panel answered while its plugin services were away, so the providers and `available` say nothing. */
interface AiView extends AiAvailability, PluginServicesAvailability { settings: AppAiSettings }
interface AiAnswer extends AiView { revision: string }

/**
 * What the AI tab knows of one app. It lives outside the tab because the Apps page makes the settings cards again on every
 * redraw: a tab made again draws this at once instead of waiting for a read. `saves` counts saves under way and `writes`
 * every save begun, so a read that overlapped a save is dropped: the save's own answer is newer.
 */
interface Known { answer: AiAnswer | null; snapshot: AppAiSnapshot | null; presence: ProviderPresence; services: PluginServicesAvailability; readFailures: number; offerTimedOut: boolean; saveProblem: string | null; patch: Partial<AppAiSettings> | null; writes: number }
const NOTHING_KNOWN: Known = { answer: null, snapshot: null, presence: {}, services: {}, readFailures: 0, offerTimedOut: false, saveProblem: null, patch: null, writes: 0 };
const OFFER_FALLBACK_MS = 1_000;
const offerTimers = new Set<string>();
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
function withKnownOffer(answer: AiAnswer, before: AiView | null): AiAnswer {
  const storage = answer.settings.storage ?? before?.settings.storage ?? 'this-pc';
  if (!before || (!answer.servicesAbsent && answer.storeProviders?.[storage] !== null) || (before.settings.storage ?? 'this-pc') !== storage) return answer;
  return { ...answer, settings: { ...answer.settings, storage }, providers: before.providers, disabledKeys: before.disabledKeys,
    available: before.available, storageOptions: before.storageOptions ?? answer.storageOptions };
}

function received(id: string, current: Known, answer: AiAnswer): Known {
  const { servicesAbsent, servicesRecovery } = answer, presence = { ...current.presence };
  if (!servicesAbsent) {
    for (const storage of ['this-pc', 'cloudflare'] as const) {
      const available = answer.storeProviders?.[storage];
      if (typeof available === 'boolean') presence[storage] = available;
    }
    // A live UI can be newer than the running panel/plugin. Derive only what its selected-store offer tells us.
    if (!answer.storeProviders) {
      const storage = answer.settings.storage ?? 'this-pc';
      const state = answer.storageOptions?.find(option => option.id === storage)?.state;
      if (state !== 'unavailable' && state !== 'signing-in') presence[storage] = answer.available || !!answer.disabledKeys?.length;
    }
  }
  const view = withKnownOffer(answer, current.answer ?? current.snapshot);
  rememberAppAiSnapshot(knownAgentsWorkspace(), id, view, presence);
  return { ...current, answer: view, presence, services: { servicesAbsent, servicesRecovery }, readFailures: 0 };
}

function readRememberedView(id: string) {
  void readAgentsWorkspace().then(workspace => {
    if (!workspace) return;
    const snapshot = readAppAiSnapshot(workspace, id);
    update(id, current => {
      const remembered = { ...current, snapshot, presence: { ...snapshot?.presence, ...current.presence } };
      return current.answer ? received(id, remembered, current.answer) : remembered;
    });
  });
}

const route = (projectId: string) => `/api/projects/${encodeURIComponent(projectId)}/ai`;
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
  if (!knownOf(projectId).offerTimedOut && !offerTimers.has(projectId)) {
    offerTimers.add(projectId);
    setTimeout(() => {
      offerTimers.delete(projectId);
      update(projectId, current => ({ ...current, offerTimedOut: true }));
    }, OFFER_FALLBACK_MS);
  }
  const writes = knownOf(projectId).writes;
  const overlapped = (current: Known) => !!current.patch || current.writes !== writes;
  reading.set(projectId, request(projectId).then(
    answer => update(projectId, current => overlapped(current) ? current : received(projectId, current, answer)),
    () => update(projectId, current => overlapped(current) ? current : { ...current, readFailures: current.readFailures + 1 }),
  ).finally(() => reading.delete(projectId)));
}

const writer = revisionedPatches<string, AiAnswer, Partial<AppAiSettings>>({
  current: id => knownOf(id).answer,
  read: request,
  write: (id, current, patch) => request(id, { method: 'PUT', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ settings: { ...current.settings, ...patch }, revision: current.revision }) }),
  isConflict: error => error instanceof AiRequestError && error.status === 409,
  accept: (id, answer, saved) => update(id, current => ({ ...received(id, current, answer), saveProblem: saved ? null : current.saveProblem })),
  changed: id => update(id, current => ({ ...current, patch: writer.pending(id) })),
  failed: id => update(id, current => ({ ...current, saveProblem: 'Could not save. Try again.' })),
});

/** A patch is optimistic, but only a real service answer can supply its write revision. */
function save(projectId: string, patch: Partial<AppAiSettings>) {
  update(projectId, current => ({ ...current, writes: current.writes + 1 }));
  return writer.enqueue(projectId, patch);
}
function showPending(answer: AiView | null, patch: Partial<AppAiSettings> | null) {
  if (!answer || !patch) return answer;
  const settings = { ...answer.settings, ...patch };
  return { ...answer, settings, ...(settings.storage !== answer.settings.storage ? { providers: [], disabledKeys: [], available: false } : {}) };
}

const clamp = (value: number, { min, max }: { min: number; max: number }) => Math.min(max, Math.max(min, Math.round(value)));
const SETTINGS_BEFORE_ANSWER: AppAiSettings = { enabled: false, provider: '', key: '', model: '', ...APP_AI_DEFAULTS };

/** The card header and body share the app's AI settings, kept on this PC outside Run presets. */
export function useAiSettings(projectId: string | undefined) {
  const known = useSyncExternalStore(subscribe, () => projectId ? knownOf(projectId) : NOTHING_KNOWN, () => NOTHING_KNOWN);
  useEffect(() => { if (projectId) { readRememberedView(projectId); refresh(projectId); } }, [projectId]);
  const answer = showPending(known.answer ?? known.snapshot, known.patch), problem = known.saveProblem;
  const waiting = !answer || !!known.services.servicesAbsent;
  const offerPending = !known.answer || waiting || known.answer.storeProviders?.[answer?.settings.storage ?? 'this-pc'] === null;
  const restart = servicesNeedRestart(known.services);
  const hasProviders = Object.values(known.presence).includes(true);
  const enabled = answer?.settings.enabled ?? known.patch?.enabled ?? false;
  const legacyOffer = !!known.answer && !known.answer.storeProviders && !known.services.servicesAbsent;
  const configureOnly = !hasProviders && ((known.presence['this-pc'] === false && known.presence.cloudflare === false) || legacyOffer || known.offerTimedOut);
  useEffect(() => {
    if (!projectId || !(known.services.servicesAbsent || known.readFailures || known.answer?.storeProviders?.['this-pc'] === null || known.answer?.storeProviders?.cloudflare === null)) return;
    const timer = setInterval(() => refresh(projectId), known.readFailures && known.readFailures < 3 ? 1000 : 3000);
    return () => clearInterval(timer);
  }, [projectId, known.services.servicesAbsent, known.readFailures, known.answer?.storeProviders]);
  return { ...known, answer, problem, saves: known.patch ? 1 : 0, waiting, restart, busy: !!known.patch || (!answer && !configureOnly && !restart),
    configured: !!answer?.available, offerPending, enabled, hasProviders, configureOnly,
    setEnabled: (enabled: boolean) => { if (projectId) void save(projectId, { enabled }); } };
}

/** Configure opens the Agents plugin without changing the app's saved settings. */
export function AiSettings({ projectId, state, onConfigure, onRestart }: { projectId: string; state: ReturnType<typeof useAiSettings>; onConfigure(storage: AppAiStorage): void; onRestart(): void }) {
  const { answer, problem, waiting, restart, configured, enabled, hasProviders, configureOnly } = state;
  if (restart) return <ServicesNotice data-ai-services="" restart checking="" unavailable="AI is not loaded. Restart the panel to use it." onRestart={onRestart} />;
  const settings = answer?.settings ?? SETTINGS_BEFORE_ANSWER, providers = answer?.providers ?? [];
  const storage = settings.storage ?? 'this-pc';
  const configure = (message: string) => <Notice className="settings-ai-unconfigured" message={message} value={<Button size="sm" data-ai-configure="" onClick={() => onConfigure(storage)}>Configure</Button>} />;
  if (!hasProviders || !enabled) return <>
    {configureOnly ? configure('Configure AI to use it in this app.') : null}
    {hasProviders && !enabled ? <EmptyState as="p">Enable AI to use models in this app.</EmptyState> : null}
    {problem ? <Help as="p" error role="alert">{problem}</Help> : null}
  </>;
  const provider = providers.find(entry => entry.id === settings.provider);
  const defaultModel = provider?.defaultModel ?? '';
  const showFields = configured && enabled;
  const modelIds = provider?.models ?? [];
  // Settings saved before keys had ids name none, which is the provider's default key. A chosen key the provider no longer
  // has stays the value, so the app's calls keep being refused until another key is chosen instead of moving to a key
  // nobody chose.
  const keys = provider?.keys ?? [], chosenKey = settings.key ?? '';
  const keyOff = chosenKey ? answer?.disabledKeys?.find(key => key.provider === settings.provider && key.id === chosenKey) : undefined;
  const keyGone = !state.offerPending && !keyOff && !!provider && !!chosenKey && !keys.some(key => key.id === chosenKey);
  const keyField = <SelectField label="Provider key" name="ai-key" value={provider || keyOff ? chosenKey : ''} raw
    options={provider ? ['', ...keys.map(key => key.id)] : ['']}
    labels={{ ...(provider ? { '': keys[0] ? `Provider default (${keys[0].name})` : 'Provider default', ...Object.fromEntries(keys.map(key => [key.id, key.name])) } : {}),
      ...(keyOff ? { [chosenKey]: `${keyOff.name} (off)` } : keyGone ? { [chosenKey]: 'Deleted key (not available)' } : {}) }}
    defaultLabel={provider ? undefined : 'No keys available'} disabled={!provider || state.offerPending}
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
      {unconfigured && !state.saves ? configure('Add a provider key to use AI in this app.') : null}
      {showFields ? (
        <Grid className="settings-grid">
          <SelectField label="Provider" name="ai-provider" value={provider?.id ?? ''} options={['', ...providers.map(entry => entry.id)]} raw
            labels={{ '': 'Choose a provider', ...Object.fromEntries(providers.map(entry => [entry.id, entry.label])) }} disabled={!providers.length || state.offerPending}
            onChange={id => { if (id !== settings.provider) void save(projectId, { provider: id, key: '', model: '' }); }} />
          {keyField}
          <SelectField label="Model" name="ai-model" value={modelIds.includes(settings.model) ? settings.model : ''} options={['', ...modelIds]} raw searchable={MODEL_SEARCH}
            labels={{ '': defaultModel ? `Provider default (${defaultModel})` : 'Choose a model' }}
            disabled={!modelIds.length || state.offerPending} onChange={id => { if (id !== settings.model) void save(projectId, { model: id }); }} />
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
