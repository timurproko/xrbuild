import { useEffect, useSyncExternalStore } from 'react';
import type { AiAvailability, AiPackagingWarning, AppAiSettings, AppAiStorage } from '../../../../src/agents-contract.ts';
import type { PluginServicesAvailability } from '../../../../src/plugin-services-availability.ts';
import { Badge, ButtonLink, CompactFields, Field, Grid, Help, Notice, NumberInput, SelectField, Stack, tip } from '../../../design-system/components/index.ts';
import { EmptyState } from '../../../design-system/composites/index.ts';
import { ServicesNotice, servicesNeedRestart } from '../../shell/services-notice.tsx';
import { onAgentsOfferChange } from '../../plugins/agents/agents-api.ts';
import { AI_KEY_OFF } from '../../../shared/models/ai-notices.ts';
import { MODEL_SEARCH } from '../../../shared/model-search.ts';
import { revisionedPatches } from '../../../services/revisioned-patches.ts';
import { AI_SETTINGS_TARGET, isAiStorage, knownAgentsWorkspace, readAgentsWorkspace, storagePicker } from '../../plugins/agents/storage-picker.ts';
import { readAppAiSnapshot, rememberAppAiSnapshot, type AppAiSnapshot, type ProviderPresence } from './app-ai-snapshot.ts';
import { APP_AI_DEFAULTS, APP_AI_LIMITS } from './ai-limits.ts';
import { availableOffers, firstRoute, modelsForKey, routeFor, STORES, type AppStoreOffers } from '../../../shared/models/app-ai-choices.ts';

/** `servicesAbsent`: the panel answered while its plugin services were away, so the providers and `available` say nothing. */
interface AiView extends AiAvailability, PluginServicesAvailability { settings: AppAiSettings; storageChosen?: boolean }
type AiPatch = Partial<AppAiSettings>;
const storageChosenIn = (view: AiView | null) => view?.storageChosen ?? !!(view?.settings.provider || view?.settings.storage === 'cloudflare');
interface AiAnswer extends AiView { revision: string; packagingWarning?: AiPackagingWarning | null }
export const AI_LOCAL_ONLY = 'Local only';

/**
 * What the AI tab knows of one app. It lives outside the tab because the Apps page makes the settings cards again on every
 * redraw: a tab made again draws this at once instead of waiting for a read. `saves` counts saves under way and `writes`
 * every save begun, so a read that overlapped a save is dropped: the save's own answer is newer.
 */
type AiNumber = 'maxTokens' | 'callsPerMinute';
interface Known { drafts: Partial<Record<AiNumber, string>>; answer: AiAnswer | null; snapshot: AppAiSnapshot | null; presence: ProviderPresence; offers: AppStoreOffers; services: PluginServicesAvailability; readFailures: number; offerTimedOut: boolean; saveProblem: string | null; patch: AiPatch | null; writes: number }
const NOTHING_KNOWN: Known = { drafts: {}, answer: null, snapshot: null, presence: {}, offers: {}, services: {}, readFailures: 0, offerTimedOut: false, saveProblem: null, patch: null, writes: 0 };
const OFFER_FALLBACK_MS = 1_000;
const offerTimers = new Set<string>();
const known = new Map<string, Known>();
const reading = new Map<string, Promise<void>>();
const reread = new Set<string>();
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
  const { servicesAbsent, servicesRecovery } = answer, presence = { ...current.presence }, offers = { ...current.offers };
  const storage = answer.settings.storage ?? 'this-pc';
  if (!servicesAbsent) {
    for (const id of STORES) {
      const entry = answer.storeOffers?.[id];
      const state = answer.storageOptions?.find(option => option.id === id)?.state;
      // Older panels only sent the selected-store offer. A saved but disabled key never makes a store available.
      const knownOffer = entry === undefined && id === storage && state !== 'unavailable' && state !== 'signing-in' ? answer.providers : entry;
      if (knownOffer) { offers[id] = availableOffers(knownOffer); presence[id] = !!offers[id]!.length; }
    }
  }
  const view = withKnownOffer(answer, current.answer ?? current.snapshot);
  const cached = { ...view, providers: offers[storage] ?? view.providers, storeOffers: { 'this-pc': offers['this-pc'] ?? null, cloudflare: offers.cloudflare ?? null } };
  if (!servicesAbsent || !current.snapshot) rememberAppAiSnapshot(knownAgentsWorkspace(), id, cached, presence);
  return { ...current, answer: view, presence, offers, services: { servicesAbsent, servicesRecovery }, readFailures: 0 };
}

function readRememberedView(id: string) {
  void readAgentsWorkspace().then(workspace => {
    if (!workspace) return;
    const snapshot = readAppAiSnapshot(workspace, id);
    update(id, current => {
      const offers: AppStoreOffers = {};
      for (const storage of STORES) {
        const cached = snapshot?.storeOffers?.[storage] ?? (snapshot?.settings.storage === storage ? snapshot.providers : undefined);
        if (cached?.length) offers[storage] = cached;
      }
      const presence: ProviderPresence = {};
      for (const storage of STORES) if (snapshot?.presence[storage] === false || offers[storage]?.length) presence[storage] = !!offers[storage]?.length;
      const remembered = { ...current, snapshot, presence: { ...presence, ...current.presence }, offers: { ...offers, ...current.offers } };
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
  ).finally(() => { reading.delete(projectId); if (!knownOf(projectId).patch && reread.delete(projectId)) refresh(projectId); }));
}

function refreshAppAi(projectId: string) {
  if (reading.has(projectId) || knownOf(projectId).patch) reread.add(projectId);
  else refresh(projectId);
}

const writer = revisionedPatches<string, AiAnswer, AiPatch>({
  current: id => knownOf(id).answer,
  read: request,
  write: (id, current, patch) => {
    // Only an actual enable action pins the initial route. A read/open merely displays the effective choices.
    const initial = patch.enabled && !current.settings.enabled && current.storeOffers ? firstRoute(current.settings, current.storeOffers, storageChosenIn(current)) : undefined;
    // A derived model stays implicit; only a deliberate model choice pins that ID.
    const settings = { ...current.settings, ...initial, model: current.settings.model, ...patch };
    if (initial?.model !== undefined && patch.model === undefined) settings.model = ''; // A previously pinned model disappeared.
    const selectRoute = !!current.storeOffers && (!!initial || patch.storage !== undefined || patch.provider !== undefined || patch.key !== undefined);
    return request(id, { method: 'PUT', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ settings, revision: current.revision, ...(selectRoute ? { selectRoute } : {}) }) });
  },
  isConflict: error => error instanceof AiRequestError && error.status === 409,
  accept: (id, answer, saved) => update(id, current => ({ ...received(id, current, answer), saveProblem: saved ? null : current.saveProblem })),
  changed: id => {
    const patch = writer.pending(id);
    update(id, current => ({ ...current, patch }));
    if (!patch && reread.delete(id)) refreshAppAi(id);
  },
  failed: id => update(id, current => ({ ...current, saveProblem: 'Could not save. Try again.' })),
});

/** A patch is optimistic, but only a real service answer can supply its write revision. */
function save(projectId: string, patch: AiPatch) {
  update(projectId, current => ({ ...current, writes: current.writes + 1 }));
  return writer.enqueue(projectId, patch);
}
function showPending(answer: AiView | null, patch: AiPatch | null) {
  if (!answer || !patch) return answer;
  return { ...answer, settings: { ...answer.settings, ...patch } };
}

const clamp = (value: number, { min, max }: { min: number; max: number }) => Math.min(max, Math.max(min, Math.round(value)));
const SETTINGS_BEFORE_ANSWER: AppAiSettings = { enabled: false, provider: '', key: '', model: '', ...APP_AI_DEFAULTS };

/** The card header and body share the app's AI settings, kept on this PC outside Run presets. */
export function useAiSettings(projectId: string | undefined, externallyLocked = false) {
  const known = useSyncExternalStore(subscribe, () => projectId ? knownOf(projectId) : NOTHING_KNOWN, () => NOTHING_KNOWN);
  useEffect(() => {
    if (!projectId) return;
    readRememberedView(projectId); refresh(projectId);
    const read = () => { if (!document.hidden) refreshAppAi(projectId); };
    const stop = onAgentsOfferChange(() => refreshAppAi(projectId));
    window.addEventListener('focus', read);
    document.addEventListener('visibilitychange', read);
    return () => { stop(); window.removeEventListener('focus', read); document.removeEventListener('visibilitychange', read); };
  }, [projectId]);
  const answer = showPending(known.answer ?? known.snapshot, known.patch), problem = known.saveProblem;
  const storageChosen = !!known.patch?.storage || storageChosenIn(answer);
  const proposed = answer && firstRoute(answer.settings, known.offers, storageChosen);
  const settings = answer ? { ...answer.settings, ...(proposed ?? {}) } : SETTINGS_BEFORE_ANSWER;
  const restart = servicesNeedRestart(known.services);
  const hasProviders = Object.values(known.presence).includes(true);
  const enabled = answer?.settings.enabled ?? known.patch?.enabled ?? false;
  const legacyOffer = !!known.answer && !known.answer.storeOffers && !known.services.servicesAbsent;
  const configureOnly = !hasProviders && ((known.presence['this-pc'] === false && known.presence.cloudflare === false) || legacyOffer || known.offerTimedOut);
  useEffect(() => {
    if (!projectId || !(known.services.servicesAbsent || known.readFailures || known.answer?.storeProviders?.['this-pc'] === null || known.answer?.storeProviders?.cloudflare === null)) return;
    const timer = setInterval(() => refresh(projectId), known.readFailures && known.readFailures < 3 ? 1000 : 3000);
    return () => clearInterval(timer);
  }, [projectId, known.services.servicesAbsent, known.readFailures, known.answer?.storeProviders]);
  const busy = !!known.patch || (!answer && !configureOnly && !restart);
  const locked = externallyLocked || busy || restart || !!known.services.servicesAbsent;
  return { ...known, answer, liveAnswer: known.answer, settings, problem, restart, busy, locked,
    enabled, hasProviders, configureOnly,
    setEnabled: (enabled: boolean) => { if (projectId && !locked) void save(projectId, { enabled }); } };
}

/** Configure opens the AI plugin without changing the app's saved choices. */
export function AiSettings({ projectId, state, packagingWarning, configureHref, onRestart }: { projectId: string; state: ReturnType<typeof useAiSettings>; packagingWarning?: AiPackagingWarning | null; configureHref?: string; onRestart(): void }) {
  const { answer, settings, problem, restart, enabled, hasProviders, configureOnly } = state;
  if (restart) return <ServicesNotice data-ai-services="" restart checking="" unavailable="AI is not loaded. Restart the panel to use it." onRestart={onRestart} />;
  const storage = settings.storage ?? 'this-pc', providers = state.offers[storage] ?? [];
  const stores = STORES.filter(id => !!state.offers[id]?.length);
  const live = state.liveAnswer;
  const fresh = (id: AppAiStorage) => !!live && !state.locked && live.storeProviders?.[id] !== null
    && (live.storeOffers ? !!live.storeOffers[id]?.length : id === (live.settings.storage ?? 'this-pc'));
  // A panel redraw makes the App card's controls again and gives focus back to a control found by its id or name
  // (settingsFocus), so Configure and the Local only badge carry ids: keyboard focus on them survives the redraw.
  const configure = (message: string) => <Notice className="settings-ai-unconfigured" message={message} value={configureHref ? <ButtonLink size="sm" id="app-ai-configure" data-ai-configure="" href={configureHref} target={AI_SETTINGS_TARGET}>Configure</ButtonLink> : undefined} />;
  const picker = storagePicker(answer?.storageOptions, storage);
  const hint = packagingWarning === 'local-storage' ? 'Choose Cloudflare to use AI in built apps.' : 'Turn on Packaged apps to use AI in built apps.';
  const storageField = <SelectField label="Key storage" name="ai-storage" value={storage} raw {...picker} options={stores}
    labels={stores.includes(storage) ? picker.labels : { ...picker.labels, [storage]: `${picker.labels[storage]} (unavailable)` }}
    disabled={!stores.some(fresh)} disabledOptions={stores.filter(id => !fresh(id))}
    after={<>{packagingWarning ? <Badge tone="busy" tabIndex={0} id="app-ai-local" {...tip(hint)} data-app-ai-local="">{AI_LOCAL_ONLY}</Badge> : null}</>}
    onChange={id => { const first = isAiStorage(id) ? state.offers[id]?.[0] : undefined; if (isAiStorage(id) && id !== storage && first && fresh(id)) void save(projectId, routeFor(id, first)); }} />;
  if (!hasProviders || !enabled) return <>
    {packagingWarning ? <Grid className="settings-grid app-ai-fields">{storageField}</Grid> : null}
    {configureOnly ? configure(configureHref ? 'Configure AI to use it in this app.' : 'Enable the AI plugin to use it in this app.') : null}
    {hasProviders && !enabled ? <EmptyState as="p">Enable AI to use models in this app.</EmptyState> : null}
    {problem ? <Help as="p" error role="alert">{problem}</Help> : null}
  </>;
  const provider = providers.find(entry => entry.id === settings.provider);
  const keys = provider?.keys ?? [], chosenKey = settings.key;
  const key = keys.find(item => item.id === chosenKey), modelIds = provider ? modelsForKey(provider, chosenKey).models : [];
  const keyOff = answer?.disabledKeys?.find(item => item.provider === settings.provider && item.id === chosenKey);
  const keyGone = !!chosenKey && !key;
  const ready = fresh(storage);
  const number = (key: AiNumber, label: string, name: string) => {
    const draft = (text?: string) => update(projectId, current => {
      const drafts = { ...current.drafts };
      if (text === undefined) delete drafts[key]; else drafts[key] = text;
      return { ...current, drafts };
    });
    const commit = (input: HTMLInputElement) => {
      // A section becoming locked can take focus away without the person having committed the field.
      if (!ready || input.matches(':disabled') || knownOf(projectId).patch || knownOf(projectId).services.servicesAbsent) return;
      if (!Number.isInteger(input.valueAsNumber)) return;
      const value = clamp(input.valueAsNumber, APP_AI_LIMITS[key]);
      if (value !== settings[key]) void save(projectId, { [key]: value });
      draft();
    };
    return <Field label={label}>
      <NumberInput label={label.toLowerCase()} name={name} min={APP_AI_LIMITS[key].min} max={APP_AI_LIMITS[key].max}
        value={state.drafts[key] ?? settings[key] ?? APP_AI_DEFAULTS[key]} disabled={!ready}
        onChange={event => { if (ready && !event.currentTarget.matches(':disabled')) draft(event.currentTarget.value); }}
        onBlur={event => commit(event.currentTarget)}
        onKeyDown={event => {
          if (event.key === 'Enter') { event.preventDefault(); commit(event.currentTarget); }
          else if (event.key === 'Escape' && ready) { event.preventDefault(); draft(); }
        }} />
    </Field>;
  };
  return (
    <Stack>
      <Grid className="settings-grid app-ai-fields">
      {storageField}
      {providers.length || settings.provider ? <>
        <SelectField label="Provider" name="ai-provider" value={settings.provider} options={providers.map(entry => entry.id)} raw
          labels={{ ...(!provider && settings.provider ? { [settings.provider]: `${settings.provider} (unavailable)` } : {}), ...Object.fromEntries(providers.map(entry => [entry.id, entry.label])) }}
          disabled={!providers.length || !ready}
          onChange={id => { const next = providers.find(entry => entry.id === id); if (next && ready && id !== settings.provider) void save(projectId, routeFor(storage, next)); }} />
        {provider || settings.key ? <SelectField label="Provider key" name="ai-key" value={chosenKey} options={keys.map(item => item.id)} raw
          labels={{ ...Object.fromEntries(keys.map(item => [item.id, item.name])), ...(keyGone ? { [chosenKey]: keyOff ? `${keyOff.name} (off)` : 'Deleted key (not available)' } : {}) }}
          disabled={!keys.length || !ready}
          error={keyGone && ready ? keyOff ? AI_KEY_OFF : 'This key was deleted. Choose another key; until then this app’s AI calls are refused.' : null}
          onChange={id => {
            if (!provider || !ready || id === chosenKey || !keys.some(item => item.id === id)) return;
            const previous = answer?.settings.model ?? '';
            void save(projectId, { ...routeFor(storage, provider), key: id, model: modelsForKey(provider, id).models.includes(previous) ? previous : '' });
          }} /> : null}
        {provider && key ? <>
          <SelectField label="Model" name="ai-model" value={modelIds.includes(settings.model) ? settings.model : ''} options={modelIds} raw searchable={MODEL_SEARCH} reselect
            defaultLabel="No chat model available" disabled={!modelIds.length || !ready}
            onChange={id => { if (ready && modelIds.includes(id) && id !== answer?.settings.model) void save(projectId, { model: id }); }} />
          <CompactFields>
            {number('maxTokens', 'Tokens per call', 'ai-max-tokens')}
            {number('callsPerMinute', 'Calls per minute', 'ai-calls-per-minute')}
          </CompactFields>
        </> : null}
      </> : null}
      </Grid>
      {problem ? <Help as="p" error role="alert">{problem}</Help> : null}
    </Stack>
  );
}
