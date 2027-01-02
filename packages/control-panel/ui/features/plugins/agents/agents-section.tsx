import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Badge, Button, DataTable, Help, IconButton, Notice, Select, SelectActionRow, SelectField, Switch, Tabs, Text } from '../../../design-system/components/index.ts';
import { MenuItem, Popover, PropertyField, type Property } from '../../../design-system/composites/index.ts';
import { confirmPanelAction } from '../../console/panel-extension-confirm.js';
import type { AgentsAnswer, AgentsFieldDecl, AgentsState, AppAiStorage, KeyResult, KeyStorageOption, ProviderCatalogEntry, ProviderKey, ProviderState, RelayDevice } from '../../../../src/agents-contract.ts';
import { dateTime } from '../../../shared/date-time.ts';
import { rememberAgentsSettings, savedAgentsSettings } from '../settings-snapshot.ts';
import { agentsRequest, announceAgentsOffers } from './agents-api.ts';
import { KeyDialog } from './key-dialog.tsx';
import { RELAY_PERMISSION_MESSAGE, RELAY_PRICE_NOTE, RelayPermissionPicture } from './relay-permission-picture.tsx';
import { closeSignInTab, prepareSignInTab, sendSignInTab, signInAddress } from './sign-in-tab.ts';
import { MODEL_SEARCH } from '../../../shared/model-search.ts';
import { createRefreshFeedback } from '../../../design-system/enhancers/refresh-feedback.ts';
import { toast } from '../../../design-system/enhancers/toast.js';
import { ExtensionGap, extensionGap, watchExtensionGaps } from '../../../shared/extension-availability.js';
import { agentsLinkRevision, agentsStorageView, agentsTab, isAiStorage, knownAgentsWorkspace, readAgentsWorkspace, setAgentsStorageView, setAgentsTab, storagePicker, type AgentsViewTab } from './storage-picker.ts';

/** What the last answer was, so a view drawn anew (another store, or the page opened again) starts from it, not from blank. */
const lastState = new Map<string, AgentsState>();
const lastOptions = new Map<string, KeyStorageOption[]>();
type Write = Promise<AgentsAnswer>;
const writes = new Map<string, Set<Write>>();
const relayWrites = new Map<string, { field: string; request: Write; applied(state: AgentsState): boolean }>();
const interrupted = new Map<string, (state: AgentsState) => boolean>();

// A lost response does not say whether the write reached the server. Compare metadata on the next read, never resend it.
function mutationApplied(action: string, input: { id?: string; keyId?: string; enabled?: boolean; values?: Record<string, string>; defaultModel?: string; imageModel?: string }, state: AgentsState) {
  const provider = state.providers.find(item => item.id === input.id);
  const key = provider?.keys.find(item => item.id === input.keyId);
  switch (action) {
    case 'storage/sign-out': return !['ready', 'signing-in'].includes(state.storage.state);
    case 'storage/cancel-sign-in': return state.storage.state !== 'signing-in';
    case 'storage/sign-in': return ['ready', 'signing-in'].includes(state.storage.state);
    case 'relay/authorize': return !!(state.relay?.authorizing || state.relay?.permissions);
    case 'relay/cancel-authorize': return !state.relay?.authorizing;
    case 'provider/add': return !!provider;
    case 'provider/remove': return !provider;
    case 'provider/update': return !!provider && (input.defaultModel === undefined || input.defaultModel === provider.defaultModel) && (input.imageModel === undefined || input.imageModel === provider.imageModel);
    case 'key/remove': return !key;
    case 'key/update': return !!key && (key.enabled !== false) === input.enabled;
    case 'storage/update': return Object.entries(input.values ?? {}).every(([key, value]) => state.storage.values?.[key] === value);
    case 'relay/remove': return !state.relay?.address;
    case 'relay/setup': return !!state.relay?.address;
    default: return false;
  }
}

function writeAgents(owner: string, storage: AppAiStorage, action: string, body: object) {
  // Settings can remount while a choice is saving. Only reads belong to the lifetime of the view.
  const write = agentsRequest(owner, action, 'POST', { ...body, storage });
  const pending = writes.get(owner) ?? new Set<Write>();
  pending.add(write);
  writes.set(owner, pending);
  const clear = () => { pending.delete(write); if (!pending.size) writes.delete(owner); };
  void write.then(clear, clear);
  return write;
}

async function readAgents(owner: string, storage: AppAiStorage, signal: AbortSignal) {
  for (let pending = writes.get(owner); pending; pending = writes.get(owner)) {
    await Promise.allSettled(pending);
    signal.throwIfAborted();
  }
  return agentsRequest(owner, `state/${storage}`, 'GET', undefined, signal);
}

const testedAt = (iso?: string) => {
  const ms = iso ? Date.parse(iso) : NaN;
  return Number.isNaN(ms) ? '' : dateTime(ms);
};

/** Fields an adapter declares, drawn by the shared renderer in one grid; a committed edit reports `{ [key]: value }`. */
function Fields({ fields, values, disabled, saving, retainSelection, onCommit }: { fields: AgentsFieldDecl[]; values: Record<string, string>; disabled?: boolean; saving?: string; retainSelection?: boolean; onCommit(patch: Record<string, string>): void }) {
  const host = useRef<HTMLDivElement>(null), commit = useRef(onCommit);
  commit.current = onCommit;
  // A momentary dropdown restores the saved value before its change bubbles, so it reports the choice directly.
  useEffect(() => {
    const element = host.current!;
    const heard = (event: Event) => {
      const input = event.target as HTMLInputElement;
      if (retainSelection && input?.type === 'hidden') return;
      if (input?.name?.startsWith('agents-field:')) commit.current({ [input.name.slice('agents-field:'.length)]: input.value.trim() });
    };
    element.addEventListener('change', heard);
    return () => element.removeEventListener('change', heard);
  }, [retainSelection]);
  const property = (field: AgentsFieldDecl): Property => {
    const name = `agents-field:${field.key}`, value = values[field.key] ?? '', busy = saving === field.key, locked = disabled || busy;
    if (field.type === 'select') {
      const options = (field.options ?? []).map(option => option.value);
      return { kind: 'select', select: { label: field.label, hint: field.hint, name, value, options,
        labels: Object.fromEntries((field.options ?? []).map(option => [option.value, option.label])), raw: true, disabled: locked, busy,
        momentary: retainSelection, defaultLabel: 'Choose…', onChange: retainSelection ? chosen => onCommit({ [field.key]: chosen.trim() }) : undefined } };
    }
    if (field.type === 'number') return { kind: 'number', label: field.label, name, hint: field.hint, value, disabled: locked };
    return { kind: 'text', label: field.label, name, hint: field.hint, value, disabled: locked };
  };
  return <div ref={host} className="settings-card-fields">{fields.map(field => <PropertyField key={`${field.key}:${values[field.key] ?? ''}`} property={property(field)} />)}</div>;
}

/** A settings section as the destination sections draw one: heading, one line of help, what sits right of them, then its fields. */
function Section({ title, help, divided, aside, children, ...rest }: { title: string; help?: string; divided?: boolean; aside?: ReactNode; children?: ReactNode } & Record<`data-${string}`, string | undefined>) {
  return (
    <section className={`settings-destination${divided ? ' ds-section-divider' : ''}`} {...rest}>
      <div className="settings-destination-head">
        <div className="settings-destination-title"><h2 className="settings-section">{title}</h2>{help ? <Help>{help}</Help> : null}</div>
        {aside}
      </div>
      {children}
    </section>
  );
}

type Run = (action: string, body: object, label: string) => Promise<AgentsAnswer | undefined>;

function ProviderSection({ provider, catalog, state, busy, run, askKey }: {
  provider: ProviderState; catalog: ProviderCatalogEntry | undefined; state: AgentsState; busy: string | null; run: Run; askKey(): void;
}) {
  const saved = provider.keys.length > 0, storageReady = state.storage.state === 'ready';
  const enabledKeys = provider.keys.filter(key => key.enabled !== false);
  const warning = !storageReady
    ? `Key storage is unavailable. ${provider.label} cannot use its keys.`
    : !saved ? `Add a key to use ${provider.label}.`
    : !enabledKeys.length ? `All ${provider.label} keys are switched off.`
    : enabledKeys.every(key => !!key.problem) ? `${provider.label} refused the saved keys.`
    : !provider.ready ? `${provider.label} keys are not ready.`
    : enabledKeys.some(key => !!key.problem) ? `${provider.label} refused a saved key. Check Keys.` : null;
  const addKey = storageReady ? <Button size="sm" disabled={!!busy} onClick={askKey}>Add key</Button> : undefined;
  const keyAction = { 'data-agents-add-key': provider.id, 'data-key-count': String(provider.keys.length) };
  const showModels = saved && storageReady && enabledKeys.some(key => !key.problem);
  const imageChoices = provider.imageModels ?? [];
  const update = (patch: Record<string, unknown>) => run('provider/update', { id: provider.id, ...patch }, `update:${provider.id}`);
  const modelHost = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = modelHost.current;
    if (!element) return;
    const heard = (event: Event) => {
      const input = event.target as HTMLInputElement;
      if (input?.name === 'defaultModel' || input?.name === 'imageModel') void update({ [input.name]: input.value.trim() });
    };
    element.addEventListener('change', heard);
    return () => element.removeEventListener('change', heard);
  });
  async function remove() {
    const store = state.storage.options.find(option => option.id === state.storage.selected)?.label ?? 'the key store';
    const keys = provider.keys.length > 1 ? `Its ${provider.keys.length} saved keys are` : 'Its saved key is';
    const apps = `Apps set to ${provider.label} stop getting answers.`;
    const message = saved ? `${keys} deleted from ${store}. ${apps}` : apps;
    const ok = await confirmPanelAction(document, { title: `Remove ${provider.label}?`, message, ok: 'Remove', danger: true });
    if (ok) await run('provider/remove', { id: provider.id }, `remove:${provider.id}`);
  }
  const defaultModel = { label: 'Default model', name: 'defaultModel', value: provider.defaultModel, options: provider.models, raw: true, disabled: !!busy || !provider.models.length, reselect: true, searchable: MODEL_SEARCH, defaultLabel: 'No chat model available', hint: "Used when an app doesn't choose a model." };
  // The empty value is the first choice, so the provider's own default can be chosen again.
  const imageModel: Property = imageChoices.length
    ? { kind: 'select', select: { label: 'Image model', name: 'imageModel', value: provider.imageModel, options: ['', ...imageChoices], raw: true, searchable: MODEL_SEARCH, defaultLabel: 'Provider default', disabled: !!busy } }
    : { kind: 'text', label: 'Image model', name: 'imageModel', value: provider.imageModel, disabled: !!busy, hint: 'Leave empty for the provider default.' };
  return (
    <Section title={provider.label} divided data-agents-provider={provider.id} aside={<>
      <IconButton icon="trash" tone="danger" label={`Remove ${provider.label}`} disabled={!!busy} onClick={() => void remove()} />
    </>}>
      {showModels ? <div ref={modelHost} className="settings-config">
        <SelectField key={`default:${provider.defaultModel}:${provider.models.join()}`} {...defaultModel} actions={<span className="ds-button-row" {...keyAction}>{addKey}</span>} />
        {provider.canImage ? <div className="settings-card-fields"><PropertyField key={`image:${provider.imageModel}:${imageChoices.join()}`} property={imageModel} /></div> : null}
      </div> : saved && addKey ? <SelectActionRow {...keyAction}>{addKey}</SelectActionRow> : null}
      {warning ? saved ? <Notice message={warning} /> : <Notice {...keyAction} message={warning} value={addKey} /> : null}
      {provider.fields?.length ? <Fields fields={provider.fields} values={provider.values ?? {}} disabled={busy === `update:${provider.id}`} onCommit={values => void update({ values })} /> : null}
    </Section>
  );
}

const keyName = (provider: ProviderState, key: ProviderKey) => key.name || `${provider.label} key`;

const keyColumns = ['Name', 'Provider', { label: 'Date', title: 'Date created' }, { label: 'Tokens', title: 'Tokens this month', numeric: true }, 'Status', 'Use'];
const deviceColumns = ['Device', 'App', 'Platform', { label: 'Tokens', title: 'Tokens this month', numeric: true }, 'Status'];

function SavedKeys({ storageLabel, providers, storageReady, busy, run, replace }: {
  storageLabel: string; providers: ProviderState[]; storageReady: boolean; busy: string | null; run: Run; replace(id: string, keyId: string): void;
}) {
  const rows = providers.flatMap(provider => provider.keys.map(key => ({ provider, key, defaultKey: provider.keys.find(entry => entry.enabled !== false) === key })));
  if (!rows.length) return null;
  async function remove(provider: ProviderState, key: ProviderKey, defaultKey: boolean) {
    // Only the first enabled key can be the default; deleting it advances to the next enabled key.
    const next = defaultKey ? provider.keys.find(entry => entry.id !== key.id && entry.enabled !== false) : undefined;
    const message = next ? `Apps that chose this key will fail, and apps on Provider default move to “${keyName(provider, next)}”. This can’t be undone.`
      : 'AI requests using this key will fail. This can’t be undone.';
    const confirmed = await confirmPanelAction(document, { title: `Delete “${keyName(provider, key)}”`, message, ok: 'Delete', danger: true });
    if (confirmed) await run('key/remove', { id: provider.id, keyId: key.id }, `remove-key:${provider.id}:${key.id}`);
  }
  return <DataTable label={`${storageLabel} saved keys`} columns={keyColumns} count={rows.length} showHeading={false} actions>{rows.map(({ provider, key, defaultKey }) => {
    const { id } = provider, tested = testedAt(key.testedAt), name = keyName(provider, key), enabled = key.enabled !== false;
    const created = key.createdAt && new Date(key.createdAt);
    const isDefault = defaultKey && provider.keys.length > 1;
    return <tr key={`${id}:${key.id}`} data-agents-key={id} data-agents-key-id={key.id} data-key-state={enabled ? 'saved' : 'off'}>
      <th scope="row"><span data-no-wrap="">{name}</span>{isDefault ? <Help>Provider default</Help> : null}{tested ? <Text variant="help" data-one-line="">{`Last tested ${tested}`}</Text> : null}</th>
      <td data-no-wrap="">{provider.label}</td><td data-no-wrap="">{created && Number.isFinite(+created) ? created.toLocaleDateString([], { dateStyle: 'medium' }) : '—'}</td>
      <td data-numeric="" data-no-wrap="">{key.tokensMonth.toLocaleString()}</td><td data-no-wrap="">{!enabled ? 'Off' : busy === `test:${id}:${key.id}` ? 'Testing…' : key.problem ? <span title={key.problem}>Test failed</span> : 'Saved'}</td>
      <td><Switch bare aria-label={`Use ${name}`} checked={enabled} disabled={!!busy}
        onChange={event => { void run('key/update', { id, keyId: key.id, enabled: event.currentTarget.checked }, `use:${id}:${key.id}`); }} /></td>
      <td><Popover icon="more" label={`Actions for ${name}`}>{close => <>
        <MenuItem disabled={!enabled || !!busy || !storageReady} onClick={() => { close(true); void run('key/test', { id, keyId: key.id }, `test:${id}:${key.id}`); }}>Test</MenuItem>
        <MenuItem disabled={!!busy || !storageReady} onClick={() => { close(true); replace(id, key.id); }}>Replace</MenuItem>
        <MenuItem disabled={!!busy || !storageReady} tone="danger" onClick={() => { close(true); void remove(provider, key, defaultKey); }}>Delete</MenuItem>
      </>}</Popover></td>
    </tr>;
  })}</DataTable>;
}

const DEVICE_STATE = { approved: 'Allowed', waiting: 'Waiting', denied: 'Denied', revoked: 'Revoked' };
const deviceType = (platform: string) => ({ station: 'Station', desktop: 'Desktop', headset: 'Headset', page: 'Web page' } as Record<string, string>)[platform] ?? platform;

function DeviceRow({ device, busy, act }: { device: RelayDevice; busy: boolean; act(action: 'allow' | 'deny' | 'revoke'): void }) {
  const last = device.lastCallAt ? testedAt(new Date(device.lastCallAt).toJSON() ?? undefined) : '';
  const waiting = device.state === 'waiting';
  return <tr data-agents-device={device.id} data-device-state={device.state}>
    <th scope="row"><span data-no-wrap="">{device.name}</span><Text variant="help" data-one-line="" data-no-wrap={waiting ? '' : undefined}>
      {last ? `Last used ${last}` : 'Never used'}{waiting && device.code ? <> · Code <strong data-agents-code="">{device.code}</strong></> : null}
    </Text></th>
    <td data-no-wrap="">{device.app}</td><td data-no-wrap="">{deviceType(device.platform)}</td><td data-numeric="" data-no-wrap="">{device.tokensMonth.toLocaleString()}</td>
    <td data-no-wrap=""><Badge tone={waiting ? 'warn' : device.state === 'approved' ? 'ok' : 'neutral'}>{DEVICE_STATE[device.state]}</Badge></td>
    <td><span className="ds-button-row">
      {waiting ? <Button size="sm" disabled={busy} aria-label={`Allow ${device.name}`} onClick={() => act('allow')}>Allow</Button> : null}
      <Popover icon="more" label={`Actions for ${device.name}`}>{close => {
        const [action, label] = waiting ? ['deny', 'Deny'] as const : device.state === 'approved' ? ['revoke', 'Revoke'] as const : ['allow', 'Allow'] as const;
        return <MenuItem disabled={busy} onClick={() => { close(true); act(action); }}>{label}</MenuItem>;
      }}</Popover>
    </span></td>
  </tr>;
}

function RelayDevices({ devices, busy, run }: { devices: RelayDevice[]; busy: boolean; run: Run }) {
  const ordered = [...devices].sort((a, b) => Number(b.state === 'waiting') - Number(a.state === 'waiting'));
  return <DataTable label="Devices" columns={deviceColumns} count={devices.length} showHeading={false} actions>{ordered.map(device => <DeviceRow key={device.id} device={device} busy={busy}
    act={action => void run('relay/device', { id: device.id, action }, `relay/device:${device.id}`)} />)}</DataTable>;
}

const hasRelay = (relay: AgentsState['relay']) => !!relay && (!!relay.address || ['ready', 'starting', 'checking', 'unreachable'].includes(relay.state));

function relayCanBeSetUp(state: AgentsState | null) {
  return state?.relay?.state === 'not-set-up' && state.storage.selected === 'cloudflare' && state.storage.state === 'ready'
    && state.providers.some(provider => provider.keys.length > 0);
}

function AuthorizationActions({ url, busy, cancel, storage = false }: { url?: string; busy: boolean; cancel(): void; storage?: boolean }) {
  const address = signInAddress(url);
  return <>
    <Button variant="primary" size="sm" data-storage-action={storage ? 'authorize' : undefined} disabled={busy || !address}
      onClick={() => { if (address) window.open(address, '_blank', 'noopener,noreferrer'); }}>Authorize</Button>
    <Button size="sm" data-storage-action={storage ? 'cancel' : undefined} disabled={busy} onClick={cancel}>Cancel</Button>
  </>;
}

function RelaySection({ state, busy, run, saving, writeProblem, saveSettings, reserveAuthorization, authorize, cancelAuthorization }: {
  state: AgentsState; busy: string | null; run: Run; saving?: string; writeProblem: string; saveSettings(values: Record<string, string>): void;
  reserveAuthorization(): void; authorize(): void; cancelAuthorization(): void;
}) {
  const relay = state.relay, permissions = relay?.permissions;
  const made = hasRelay(relay);
  const settingUp = relay?.settingUp || busy === 'relay/setup';
  const canSetUp = relayCanBeSetUp(state);
  // An existing relay belongs to the account, even after switching stores or deleting the last key.
  if (!relay || (!relay.authorizing && !settingUp && !made && !canSetUp && !relay.setupProblem)) return null;
  const ready = relay.state === 'ready';
  async function setUp() {
    if (permissions) { await run('relay/setup', { consent: true }, 'relay/setup'); return; }
    const allowed = await confirmPanelAction(document, { title: 'Allow relay permissions?', message: RELAY_PERMISSION_MESSAGE,
      extraContent: <RelayPermissionPicture />, ok: 'Allow', cancel: 'Cancel', onConfirm: reserveAuthorization });
    if (allowed) authorize();
  }
  async function remove() {
    const ok = await confirmPanelAction(document, { title: 'Remove the relay?', message: 'The Worker and its gateway token are deleted from your Cloudflare account. Packages already built stop getting AI answers.', ok: 'Remove', danger: true });
    if (ok) await run('relay/remove', {}, 'relay/remove');
  }
  const help = relay.authorizing ? 'On the Cloudflare page, turn on Account API Tokens Write, then click Authorize.'
    : `Apps you package and pages you publish reach AI through a relay in your Cloudflare account. No key is inside a package.${made ? '' : ` ${RELAY_PRICE_NOTE}`}`;
  return <Section title="Packaged apps" help={help} divided data-agents-relay={relay.state} aside={relay.authorizing
    ? <span className="ds-button-row agents-storage-status" data-relay-authorization="">
      <AuthorizationActions url={relay.authorizationUrl} busy={!!busy} cancel={() => { cancelAuthorization(); void run('relay/cancel-authorize', {}, 'relay/cancel-authorize'); }} />
    </span> : <>
    {ready ? <Badge tone="ok">Ready</Badge> : null}
    <Switch aria-label="Packaged apps relay" checked={made || !!settingUp} disabled={!!busy || !!settingUp} onChange={() => void (made ? remove() : setUp())} />
  </>}>
    {made && relay.problem ? relay.state === 'starting'
      ? <Help as="p" role="status">{relay.problem}</Help>
      : <Help as="p" error role="alert">{relay.problem}</Help> : null}
    {(ready || relay.values) && relay.fields.length ? <Fields fields={relay.fields} values={relay.values ?? {}} disabled={!!busy || !ready} saving={saving} retainSelection onCommit={saveSettings} /> : null}
    {relay.setupProblem || writeProblem ? <Help as="p" error role="alert">{relay.setupProblem || writeProblem}</Help> : null}
    {relay.setupHelp === 'workers-dashboard' ? <a href="https://dash.cloudflare.com/?to=/:account/workers-and-pages" target="_blank" rel="noreferrer">Open Workers &amp; Pages</a> : null}
  </Section>;
}

function StorageFields({ selected, state, options, busy, run, choose, signIn, cancelAuthorization }: {
  selected: AppAiStorage; state: AgentsState | null; options?: KeyStorageOption[]; busy: string | null; run: Run; choose(id: AppAiStorage): void;
  signIn(): void; cancelAuthorization(): void;
}) {
  const storage = state?.storage;
  const signingIn = storage?.state === 'signing-in', signedIn = storage?.state === 'ready';
  const unavailable = storage?.state === 'unavailable', address = signInAddress(storage?.signInUrl);
  const actions = useRef<HTMLDivElement>(null), focusedAction = useRef<HTMLButtonElement | null>(null);
  useLayoutEffect(() => {
    const from = focusedAction.current;
    if (!from) return;
    const target = signedIn ? 'sign-out' : signingIn && from.dataset.storageAction === 'sign-in' ? 'authorize' : null;
    const to = target ? actions.current?.querySelector<HTMLButtonElement>(`[data-storage-action=${target}]`) : null;
    if (!to || to === from || to.disabled || !from.dataset.storageAction || from.dataset.storageAction === 'sign-out') return;
    const active = to.ownerDocument.activeElement;
    if (active === from || (!from.isConnected && active === to.ownerDocument.body)) to.focus({ preventScroll: true });
  }, [signedIn, signingIn, address, busy]);
  async function signOut() {
    const hasKeys = state?.providers.some(provider => provider.keys.length);
    if (!await confirmPanelAction(document, { title: 'Sign out of Cloudflare?', ok: 'Sign out', danger: true,
      message: hasKeys ? 'Your keys stay in your Cloudflare account. Apps on this PC that use them stop working until you sign in again.' : 'You can sign in again at any time.' })) return;
    cancelAuthorization();
    await run('storage/sign-out', {}, 'storage/sign-out');
  }
  return <>
    <SelectActionRow className="agents-storage-selection" data-agents-storage={selected} data-storage-state={storage?.state}>
      <Select name="agents-storage" value={selected} {...storagePicker(options, selected)} raw momentary disabled={!!busy}
        onChange={id => { if (isAiStorage(id) && id !== selected) choose(id); }} />
      {selected === 'cloudflare' && storage ? <div ref={actions} className="ds-button-row agents-storage-status" onFocusCapture={event => {
        focusedAction.current = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-storage-action]');
      }}>
        {unavailable ? <Badge tone="neutral" role="status">Unavailable</Badge> : null}
        {signingIn ? <AuthorizationActions storage url={storage.signInUrl} busy={!!busy} cancel={() => {
          cancelAuthorization(); void run('storage/cancel-sign-in', {}, 'storage/cancel-sign-in');
        }} /> : signedIn ? <Button key="sign-out" size="sm" data-storage-action="sign-out" disabled={!!busy} onClick={() => void signOut()}>Sign out</Button>
          : <Button key="sign-in" size="sm" data-storage-action="sign-in" disabled={!!busy || unavailable} onClick={signIn}>Sign in</Button>}
      </div> : null}
    </SelectActionRow>
    {storage?.problem ? <Help as="p" error role="alert">{storage.problem}</Help> : null}
    {storage?.fields?.length ? <Fields fields={storage.fields} values={storage.values ?? {}} disabled={!!busy} onCommit={values => void run('storage/update', { values }, 'storage/update')} /> : null}
  </>;
}

function AgentsTabs({ count, devices, selected, select, id, disabled }: { count: number; devices: RelayDevice[]; selected: AgentsViewTab; select(tab: AgentsViewTab): void; id: string; disabled?: boolean }) {
  const waiting = devices.some(device => device.state === 'waiting');
  return <Tabs label="AI settings and keys" idPrefix={`${id}-tab-`} className="ds-tabs-compact" selected={selected} onSelect={key => select(key as AgentsViewTab)}
    tabs={[{ key: 'settings', label: 'Settings', panelId: `${id}-settings`, disabled },
      ...(count ? [{ key: 'keys', label: 'Keys', count, panelId: `${id}-keys`, disabled }] : []),
      ...(devices.length ? [{ key: 'devices', label: 'Devices', count: devices.length, panelId: `${id}-devices`, disabled,
        dot: waiting ? 'warning' as const : null, dotLabel: 'Devices waiting for approval' }] : [])]} />;
}

export type SettingsHeadingBusy = boolean | 'refreshing';
interface SectionProps { owner: string; enabled: boolean; paused?: boolean; unavailable?: boolean; redraw?: number; heading(action?: ReactNode, tabs?: ReactNode, saving?: SettingsHeadingBusy): ReactNode }
export function AgentsSection(props: SectionProps) {
  const [workspace, setWorkspace] = useState<string | null | undefined>(knownAgentsWorkspace);
  useEffect(() => {
    if (workspace !== undefined) return;
    let mounted = true;
    void readAgentsWorkspace().then(found => { if (mounted) setWorkspace(found); });
    return () => { mounted = false; };
  }, [workspace]);
  // Wait for identity, not for the store's state: the first picker already shows the remembered view.
  return workspace === undefined ? null : <AgentsStoragePreference key={`${props.owner}:${agentsLinkRevision()}`} {...props} workspace={workspace} />;
}

function AgentsStoragePreference({ workspace, ...props }: SectionProps & { workspace: string | null }) {
  const [storage, setStorage] = useState(() => agentsStorageView(workspace, props.owner));
  return <AgentsStorageView key={`${props.owner}/${storage}`} {...props} workspace={workspace} storage={storage} choose={id => { setAgentsStorageView(workspace, props.owner, id); setStorage(id); }} />;
}

function AgentsStorageView({ owner, enabled, paused, unavailable, redraw, heading, workspace, storage, choose }: SectionProps & { workspace: string | null; storage: AppAiStorage; choose(id: AppAiStorage): void }) {
  const cacheKey = `${owner}/${storage}`;
  const gap = useSyncExternalStore(watchExtensionGaps, () => extensionGap(owner));
  const [liveState, setState] = useState<AgentsState | null>(lastState.get(cacheKey) ?? null);
  const [savedView] = useState(() => savedAgentsSettings(workspace, owner, storage));
  const state = liveState ?? ((paused || gap || !enabled) ? savedView : null);
  const [relayWrite, setRelayWrite] = useState(() => relayWrites.get(owner) ?? null), [relayProblem, setRelayProblem] = useState('');
  const [problem, setProblem] = useState(''), [readProblem, setReadProblem] = useState(''), [busy, setBusy] = useState<string | null>(null), [refreshing, setRefreshing] = useState(enabled && !relayWrite && !lastState.has(cacheKey));
  const [dialog, setDialog] = useState<{ id: string; replacing?: ProviderKey } | null>(null);
  const tabsId = useId(), [tab, setTab] = useState(() => agentsTab(workspace, owner));
  const [manualRefreshing, setManualRefreshing] = useState(false);
  const [showRefreshFeedback] = useState(() => createRefreshFeedback(setManualRefreshing));
  const selectTab = (id: AgentsViewTab) => { setTab(id); setAgentsTab(workspace, owner, id); };
  const showProviders = !!state && (state.storage.selected !== 'cloudflare' || state.storage.state === 'ready');
  const keyCount = showProviders ? state!.providers.reduce((count, provider) => count + provider.keys.length, 0) : 0;
  const devices = storage === 'cloudflare' && hasRelay(state?.relay) ? state?.relay?.devices ?? [] : [];
  const deviceCount = devices.length, tabbed = keyCount > 0 || deviceCount > 0;
  const selectedTab = (tab === 'keys' && !keyCount) || (tab === 'devices' && !deviceCount) ? 'settings' : tab;
  useEffect(() => {
    if (liveState && tab !== selectedTab) { setTab(selectedTab); setAgentsTab(workspace, owner, selectedTab); }
  }, [liveState, tab, selectedTab, workspace, owner]);
  const authorizationTab = useRef<Window | null>(null), alive = useRef(true), signal = useRef(new AbortController());
  const cancelAuthorization = () => { closeSignInTab(authorizationTab.current); authorizationTab.current = null; };
  const reserveAuthorization = () => { cancelAuthorization(); authorizationTab.current = prepareSignInTab(); };
  const version = useRef(0), reads = useRef(0), readShown = useRef(0);
  useEffect(() => { alive.current = true; return () => { alive.current = false; signal.current.abort(); cancelAuthorization(); }; }, []);
  const accept = useCallback((answer: AgentsAnswer) => {
    const { result: _result, refreshProblem: _refreshProblem, ...next } = answer;
    if (!alive.current) return;
    const previous = lastState.get(cacheKey);
    lastOptions.set(owner, next.storage.options);
    lastState.set(cacheKey, next);
    rememberAgentsSettings(workspace, owner, next);
    setState(next);
    // Quiet deletion or a changed model list/default invalidates the app offers, just like an explicit edit.
    if (owner === 'bundled:agents' && next.storage.state === 'ready') {
      const saved = (value: AgentsState | undefined) => JSON.stringify(value?.providers.map(p => [p.id, p.defaultModel, p.models, p.keys.map(key => [key.id, key.testedAt])]));
      if (saved(previous) !== saved(next) || hasRelay(previous?.relay) !== hasRelay(next.relay)) announceAgentsOffers();
    }
    const check = interrupted.get(cacheKey);
    if (check) { interrupted.delete(cacheKey); if (!check(next)) setProblem('Not saved. Try again.'); }
  }, [owner, cacheKey, workspace, storage]);
  const refresh = useCallback(async (foreground = false) => {
    const at = version.current, read = ++reads.current;
    const relevant = () => alive.current && at === version.current && read >= readShown.current;
    if (foreground) { setRefreshing(true); setReadProblem(''); }
    try {
      const answer = await readAgents(owner, storage, signal.current.signal);
      if (relevant()) { readShown.current = read; setReadProblem(''); accept(answer); }
    } catch (error) {
      if (relevant() && !(error instanceof ExtensionGap) && (error as Error).name !== 'AbortError') {
        readShown.current = read; setReadProblem((error as Error).message);
      }
    } finally { if (alive.current && foreground) setRefreshing(false); }
  }, [owner, storage, accept]);
  const run = useCallback(async (action: string, body: object, label: string) => {
    if (paused || extensionGap(owner)) return;
    version.current++;
    setBusy(label); setProblem('');
    if (action === 'relay/setup') setRelayProblem('');
    try { const answer = await writeAgents(owner, storage, action, body); accept(answer); if (alive.current) void refresh(); return answer; }
    catch (error) {
      if (error instanceof ExtensionGap) interrupted.set(cacheKey, next => mutationApplied(action, body, next));
      else if (alive.current && (error as Error).name !== 'AbortError') {
        if (action === 'relay/setup') { setRelayProblem((error as Error).message); void refresh(); }
        else { setProblem((error as Error).message); void refresh(); }
      }
      return undefined;
    }
    finally { if (alive.current) setBusy(current => current === label ? null : current); }
  }, [owner, storage, cacheKey, paused, accept, refresh]);
  // The plugin card is drawn again after each plugin list reload (a new `redraw`). A view that already holds its last answer re-reads quietly, so the header never shows a spinner for it.
  useEffect(() => { if (enabled && !relayWrites.has(owner)) void refresh(!lastState.has(cacheKey)); }, [enabled, owner, cacheKey, refresh, redraw]);
  useEffect(() => {
    if (!enabled || paused || gap || storage !== 'cloudflare') return;
    let checking = false;
    const check = () => {
      if (document.hidden || checking) return;
      checking = true; void refresh().finally(() => { checking = false; });
    };
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    return () => { window.removeEventListener('focus', check); document.removeEventListener('visibilitychange', check); };
  }, [enabled, paused, gap, storage, refresh]);
  useEffect(() => {
    if (!enabled || !gap) return;
    let reading = false;
    const timer = setInterval(async () => {
      if (reading) return;
      reading = true;
      try { await refresh(); } finally { reading = false; }
    }, 2_000);
    return () => clearInterval(timer);
  }, [enabled, gap, refresh]);

  function saveRelaySettings(values: Record<string, string>) {
    const [field] = Object.keys(values);
    if (paused || extensionGap(owner) || !field || relayWrites.has(owner)) return;
    version.current++;
    setRelayProblem('');
    const write = { field, request: writeAgents(owner, storage, 'relay/settings', { values }), applied: (next: AgentsState) => next.relay?.values?.[field] === values[field] };
    relayWrites.set(owner, write);
    setRelayWrite(write);
    const clear = () => relayWrites.delete(owner);
    void write.request.then(clear, clear);
  }
  useEffect(() => {
    if (!relayWrite) return;
    // The current view observes the request, even when the previous view sent it.
    let watching = true;
    const settle = () => { if (watching) setRelayWrite(current => current === relayWrite ? null : current); };
    void relayWrite.request.then(answer => {
      if (watching) { accept(answer); void refresh(); }
      settle();
    }, error => {
      if (watching) {
        if (error instanceof ExtensionGap) interrupted.set(cacheKey, relayWrite.applied);
        else setRelayProblem(`Could not save relay settings: ${(error as Error).message}`);
      }
      settle();
    });
    return () => { watching = false; };
  }, [relayWrite, cacheKey, accept, refresh]);
  const authorizing = state?.relay?.authorizing === true;
  const signingIn = state?.storage.state === 'signing-in' || authorizing;
  const retryingCredentialRead = state?.storage.retryable === true;
  const signInUrl = signInAddress(state?.relay?.authorizationUrl ?? state?.storage.signInUrl);
  const makingRelay = state?.relay?.settingUp === true;
  const beginAuthorization = async (action: 'storage/sign-in' | 'relay/authorize') => {
    const answer = await run(action, action === 'relay/authorize' ? { consent: true } : {}, action);
    if (answer?.storage.state !== 'signing-in' && !answer?.relay?.authorizing) cancelAuthorization();
  };
  // A reload cannot open a popup. Only send the tab that the originating click already reserved.
  useLayoutEffect(() => {
    const tab = authorizationTab.current;
    if (signingIn && signInUrl && tab) { authorizationTab.current = null; sendSignInTab(tab, signInUrl); }
  }, [signingIn, signInUrl]);
  // Existing device polling also recovers a starting or unreachable relay. Wait for the read before scheduling the next one.
  const relayExists = hasRelay(state?.relay), retryDelay = state?.relay?.retryAfterMs ?? 5_000;
  useEffect(() => {
    if (!enabled || paused || !relayExists || gap) return;
    let stopped = false, timer: ReturnType<typeof setTimeout>;
    const schedule = () => { timer = setTimeout(async () => { await refresh(); if (!stopped) schedule(); }, Math.max(2_500, retryDelay)); };
    schedule();
    return () => { stopped = true; clearTimeout(timer); };
  }, [enabled, paused, relayExists, retryDelay, gap, refresh]);
  useEffect(() => {
    if (!(signingIn || makingRelay || retryingCredentialRead) || gap) return;
    const timer = setInterval(() => { void refresh(); }, 1500);
    return () => clearInterval(timer);
  }, [signingIn, makingRelay, retryingCredentialRead, gap, refresh]);

  // A rejected key is the dialog's to show, so this one keeps its failure out of the page's error line.
  async function saveKey(id: string, key: string, name?: string, keyId?: string): Promise<KeyResult> {
    if (paused || extensionGap(owner)) return { ok: false, problem: 'Not saved. Try again.' };
    version.current++;
    setBusy(`key:${id}`);
    try {
      const answer = await writeAgents(owner, storage, 'key/save', { id, key, name, keyId });
      accept(answer); if (alive.current) void refresh();
      return answer.result ?? { ok: false, problem: 'The AI plugin gave no answer for this key.' };
    }
    catch (error) {
      if (error instanceof ExtensionGap) {
        const before = state?.providers.find(provider => provider.id === id)?.keys;
        interrupted.set(cacheKey, next => !!next.providers.find(provider => provider.id === id)?.keys.some(key => keyId
          ? key.id === keyId && key.testedAt !== before?.find(item => item.id === keyId)?.testedAt
          : key.name === name && !before?.some(item => item.id === key.id)));
        if (alive.current) setDialog(null);
      }
      else if (alive.current) void refresh();
      return { ok: false, problem: (error as Error).message };
    }
    finally { if (alive.current) setBusy(null); }
  }

  if (!state && !enabled) return <>{heading(undefined, undefined, false)}<p className="ds-help">Enable the AI plugin to add providers.</p></>;
  if (!state && (gap || paused)) return null;
  // Keep the last signed-in state during refresh, but never render Cloudflare's providers in a known signed-out state.
  const catalog = state?.catalog ?? [], providers = state?.providers ?? [];
  const storageLabel = state?.storage.options?.find(option => option.id === storage)?.label ?? storagePicker(undefined, storage).labels[storage];
  const groups = new Set(catalog.map(entry => entry.group)).size > 1 ? Object.fromEntries(catalog.map(entry => [entry.id, entry.group])) : undefined;
  const added = providers.map(provider => provider.id), dialogProvider = providers.find(provider => provider.id === dialog?.id);
  const replacing = dialog?.replacing;
  const takenNames = providers.flatMap(provider => provider.keys.map(key => key.name));
  const operation = !enabled || paused || gap ? 'reconnecting' : refreshing ? 'refresh' : makingRelay ? 'relay/setup' : busy;
  const toolTab = selectedTab === 'settings' ? null : selectedTab;
  const refreshLabel = toolTab === 'devices' ? 'Devices actions' : 'Keys actions';
  const refreshDisabled = manualRefreshing || !enabled || paused || !!gap || makingRelay || !!busy || !!relayWrite;
  function refreshTable() {
    if (!toolTab || refreshDisabled) return;
    const stamp = ++version.current;
    const action = toolTab === 'devices' ? 'relay/refresh' : 'key/refresh';
    void showRefreshFeedback(async () => {
      let fallback = false;
      try {
        const answer = await writeAgents(owner, storage, action, {}).catch(error => {
          // Older extension versions don't know the explicit command. Read their normal state without a notice.
          if (error instanceof ExtensionGap || error?.status !== 404) throw error;
          fallback = true;
          return readAgents(owner, storage, signal.current.signal);
        });
        if (!alive.current || stamp !== version.current) return;
        accept(answer);
        if (!fallback && answer.refreshProblem && storage === 'cloudflare') toast({ id: 'ai-cloudflare-refresh-failed', title: answer.refreshProblem, tone: 'err' });
      } catch { /* No Cloudflare result (for example the panel is restarting); do not report a Cloudflare failure. */ }
    });
  }
  const actions = toolTab ? <Popover key={toolTab} icon="more-vertical" label={refreshLabel}>{close =>
    <MenuItem disabled={refreshDisabled} onClick={() => { close(true); refreshTable(); }}>Refresh</MenuItem>}
  </Popover> : undefined;
  return (<>
    {heading(actions, tabbed ? <AgentsTabs count={keyCount} devices={devices} selected={selectedTab} select={selectTab} id={tabsId} disabled={paused || !!gap} /> : undefined,
      manualRefreshing ? 'refreshing' : !unavailable && (refreshing || !!busy || !!relayWrite || makingRelay))}
    <div className="settings-config" data-agents-section="">
      {problem ? <p className="errors" role="alert">{problem}</p> : null}
      {readProblem && selectedTab === 'settings' ? <div className="ds-button-row"><p className="errors" role="alert">{readProblem}</p>
        <Button size="sm" disabled={!!operation} onClick={() => void refresh(true)}>Retry</Button></div> : null}
      <div className="settings-config" hidden={selectedTab !== 'settings'} id={`${tabsId}-settings`} role={tabbed ? 'tabpanel' : undefined} aria-labelledby={tabbed ? `${tabsId}-tab-settings` : undefined}>
      <Section title="Key storage" help="Choose where your provider keys are saved. This PC is for local testing; built apps can’t use it.">
        <StorageFields selected={storage} state={state} options={lastOptions.get(owner)} busy={operation} run={run} choose={choose}
          signIn={() => { reserveAuthorization(); void beginAuthorization('storage/sign-in'); }} cancelAuthorization={cancelAuthorization} />
      </Section>
      {showProviders && state ? <>
      <Section title="Providers" help="Add the AI providers XR Build and your apps may use. Each provider bills the owner of its key" divided>
        <div className="settings-card-fields">
          <Select name="agents-add" value="" options={catalog.map(entry => entry.id)} labels={Object.fromEntries(catalog.map(entry => [entry.id, entry.label]))}
            groups={groups} checked={added} disabledOptions={added} disabledCheckTone="muted" raw momentary placeholder="Add provider" defaultLabel="Add provider"
            disabled={!state || !!operation} onChange={id => { if (id && !added.includes(id)) void run('provider/add', { id }, `add:${id}`); }} buttonAttributes={{ 'aria-label': 'Add provider' }} />
        </div>
      </Section>
      {providers.map(provider => <ProviderSection key={provider.id} provider={provider} catalog={catalog.find(entry => entry.id === provider.id)} state={state} busy={operation}
        run={run} askKey={() => setDialog({ id: provider.id })} />)}
      </> : null}
      {storage === 'cloudflare' && state ? <RelaySection state={state} busy={operation} run={run} saving={relayWrite?.field} writeProblem={relayProblem} saveSettings={saveRelaySettings} reserveAuthorization={reserveAuthorization} authorize={() => void beginAuthorization('relay/authorize')} cancelAuthorization={cancelAuthorization} /> : null}
      </div>
      {keyCount ? <div id={`${tabsId}-keys`} role="tabpanel" aria-labelledby={`${tabsId}-tab-keys`} data-agents-keys="" hidden={selectedTab !== 'keys'}>
        <Section title={storageLabel} data-agents-key-list="">
          <SavedKeys storageLabel={storageLabel} providers={providers} storageReady={state?.storage.state === 'ready'} busy={operation} run={run} replace={(id, keyId) => { const key = providers.find(p => p.id === id)?.keys.find(key => key.id === keyId); if (key) setDialog({ id, replacing: key }); }} />
        </Section>
      </div> : null}
      {deviceCount ? <div id={`${tabsId}-devices`} role="tabpanel" aria-labelledby={`${tabsId}-tab-devices`} data-agents-devices="" hidden={selectedTab !== 'devices'}>
        <Section title={storageLabel} data-agents-device-list="">
          <RelayDevices devices={devices} busy={!!operation || state?.relay?.state !== 'ready'} run={run} />
        </Section>
      </div> : null}
      {!paused && !gap && showProviders && dialogProvider ? <KeyDialog provider={dialogProvider} catalog={catalog.find(entry => entry.id === dialogProvider.id)} keyNameRule={state?.keyNameRule}
        replacing={replacing ? keyName(dialogProvider, replacing) : undefined} takenNames={takenNames}
        submit={(key, name) => saveKey(dialogProvider.id, key, name, replacing?.id)} onClose={() => setDialog(null)} /> : null}
    </div>
  </>);
}
