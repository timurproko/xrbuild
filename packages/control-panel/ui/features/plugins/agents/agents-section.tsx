// Settings > Agents: Key storage, the providers and the relay of packaged apps. Everything the page shows comes from the
// Agents plugin's state (agents-contract.ts); core names no provider. Each piece is a pattern the settings cards already
// have: a section heading with one line of help and a divider between sections, a provider drawn as a destination section
// (name, Ready chip, switch), fields two to a row with their hint underneath, a status pill with normal buttons for an
// account, a key or the relay, and the list row of Builds and Jobs for a device.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Badge, Button, Field, Help, IconButton, Item, Select, SelectField, Switch } from '../../../design-system/components/index.ts';
import { PropertyField, type Property } from '../../../design-system/composites/index.ts';
import { confirmPanelAction } from '../../console/panel-extension-confirm.js';
import type { AgentsAnswer, AgentsFieldDecl, AgentsState, KeyResult, ProviderCatalogEntry, ProviderState, RelayDevice } from '../../../../src/agents-contract.ts';
import { agentsRequest } from './agents-api.ts';
import { KeyDialog } from './key-dialog.tsx';

/** What the last answer was, so a redraw of the page (the Settings page remounts its content) starts from it, not from blank. */
const lastState = new Map<string, AgentsState>();

const testedAt = (iso?: string) => {
  const date = iso ? new Date(iso) : null;
  return date && !Number.isNaN(+date) ? date.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '';
};

/** Fields an adapter declares, drawn by the shared renderer after `lead` in one grid; a committed edit reports `{ [key]: value }`. */
function Fields({ fields, values, disabled, lead, onCommit }: { fields: AgentsFieldDecl[]; values: Record<string, string>; disabled?: boolean; lead?: ReactNode; onCommit(patch: Record<string, string>): void }) {
  const host = useRef<HTMLDivElement>(null), commit = useRef(onCommit);
  commit.current = onCommit;
  // A native change bubbles from text and number inputs and from the dropdown's hidden input alike; React hears only some of them.
  useEffect(() => {
    const element = host.current!;
    const heard = (event: Event) => {
      const input = event.target as HTMLInputElement;
      if (input?.name?.startsWith('agents-field:')) commit.current({ [input.name.slice('agents-field:'.length)]: input.value.trim() });
    };
    element.addEventListener('change', heard);
    return () => element.removeEventListener('change', heard);
  }, []);
  const property = (field: AgentsFieldDecl): Property => {
    const name = `agents-field:${field.key}`, value = values[field.key] ?? '';
    if (field.type === 'select') {
      const options = (field.options ?? []).map(option => option.value);
      return { kind: 'select', select: { label: field.label, hint: field.hint, name, value, options, labels: Object.fromEntries((field.options ?? []).map(option => [option.value, option.label])), raw: true, disabled, defaultLabel: 'Choose…' } };
    }
    if (field.type === 'number') return { kind: 'number', label: field.label, name, hint: field.hint, value, disabled };
    return { kind: 'text', label: field.label, name, hint: field.hint, value, disabled };
  };
  return <div ref={host} className="settings-card-fields">{lead}{fields.map(field => <PropertyField key={`${field.key}:${values[field.key] ?? ''}`} property={property(field)} />)}</div>;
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

/** A status pill and its buttons on one line, under the field's label and above its hint. */
function StatusField({ label, pill, tone, buttons, hint, error, ...rest }: { label: string; pill: string; tone: 'ok' | 'neutral' | 'err'; buttons: ReactNode; hint?: ReactNode; error?: string } & Record<`data-${string}`, string | undefined>) {
  return (
    <Field as="div" label={label}>
      <span className="ds-button-row" {...rest}><Badge tone={tone} role="status">{pill}</Badge>{buttons}</span>
      {typeof hint === 'string' ? <Help>{hint}</Help> : hint}
      {error ? <Help error role="alert">{error}</Help> : null}
    </Field>
  );
}

type Run = (action: string, body: unknown, label: string) => Promise<AgentsAnswer | undefined>;

/** One added provider as a settings section: its name, the Ready chip, the switch that lets apps use it and Remove; its key and models show while it is on. */
function ProviderSection({ provider, catalog, state, busy, run, askKey }: {
  provider: ProviderState; catalog: ProviderCatalogEntry | undefined; state: AgentsState; busy: string | null; run: Run; askKey(replace: boolean): void;
}) {
  const saved = provider.key.state === 'saved', storageReady = state.storage.state === 'ready';
  const working = busy === `test:${provider.id}`;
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
    const ok = await confirmPanelAction(document, { title: `Remove ${provider.label}?`, message: `Its saved key is deleted from ${state.storage.options.find(option => option.id === state.storage.selected)?.label ?? 'the key store'}, and apps set to ${provider.label} stop getting answers.`, ok: 'Remove', danger: true });
    if (ok) await run('provider/remove', { id: provider.id }, `remove:${provider.id}`);
  }
  const keyHelp: ReactNode = saved
    ? `${testedAt(provider.key.testedAt) ? `Tested ${testedAt(provider.key.testedAt)} · ` : ''}${provider.tokensMonth.toLocaleString()} tokens by apps this month`
    : !storageReady ? (state.storage.problem || `${state.storage.options.find(option => option.id === state.storage.selected)?.label ?? 'The key store'} is not ready`)
      // An address is shown as written: the hint style would end it with a full stop that a copy picks up.
      : catalog?.keyUrl ? <span className="ds-help">Create one at {catalog.keyUrl}</span> : 'Add a key to use this provider';
  // With no model chosen the button says so in both cases: the placeholder covers a list of models, where the empty value
  // is not a choice, and the default label covers an empty list, which the dropdown reads as one empty choice.
  const defaultModel: Property = { kind: 'select', select: { label: 'Default model', name: 'defaultModel', value: provider.defaultModel, options: provider.models, raw: true, placeholder: 'Choose a model', defaultLabel: 'Choose a model', hint: 'Used by calls that name no model. With none, they are refused.' } };
  // The empty value is the first choice, so the provider's own default can be chosen again.
  const imageModel: Property = imageChoices.length
    ? { kind: 'select', select: { label: 'Image model', name: 'imageModel', value: provider.imageModel, options: ['', ...imageChoices], raw: true, defaultLabel: 'Provider default' } }
    : { kind: 'text', label: 'Image model', name: 'imageModel', value: provider.imageModel, hint: 'Leave empty for the provider default.' };
  return (
    <Section title={provider.label} divided data-agents-provider={provider.id} aside={<>
      {provider.enabled ? <Badge tone={provider.ready ? 'ok' : 'warn'} data-agents-ready={provider.ready ? '' : undefined}>{provider.ready ? 'Ready' : 'Not configured'}</Badge> : null}
      <Switch bare aria-label={`Use ${provider.label}`} checked={provider.enabled} disabled={busy === `update:${provider.id}`} onChange={event => void update({ enabled: event.target.checked })} />
      <IconButton icon="trash" label={`Remove ${provider.label}`} onClick={() => void remove()} />
    </>}>
      {provider.enabled ? <>
        {provider.fields?.length ? <Fields fields={provider.fields} values={provider.values ?? {}} disabled={busy === `update:${provider.id}`} onCommit={values => void update({ values })} /> : null}
        <div ref={modelHost} className="settings-card-fields">
          <StatusField label="API key" data-agents-key={provider.id} data-key-state={provider.key.state} pill={saved ? 'Saved' : 'No key'}
            tone={saved ? (provider.key.problem ? 'err' : 'ok') : 'neutral'} hint={keyHelp} error={provider.key.problem}
            buttons={saved
              ? <><Button loading={working} onClick={() => void run('key/test', { id: provider.id }, `test:${provider.id}`)}>Test</Button><Button onClick={() => askKey(true)}>Replace key</Button></>
              : <Button disabled={!storageReady} onClick={() => askKey(false)}>Add key</Button>} />
          {saved ? <PropertyField key={`default:${provider.defaultModel}:${provider.models.join()}`} property={defaultModel} /> : null}
          {saved && provider.canImage ? <PropertyField key={`image:${provider.imageModel}:${imageChoices.join()}`} property={imageModel} /> : null}
        </div>
      </> : null}
    </Section>
  );
}

const sinceText = (at?: number) => at ? new Date(at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : 'Never';

// A refused device is quiet, not an error: a grey stripe and the outlined pill, which the row's own grey would hide a filled one of.
const DEVICE_STATE = { approved: ['Allowed', 'ok', 'ok'], waiting: ['Waiting', 'warn', 'warn'], denied: ['Denied', 'neutral', 'none'], revoked: ['Revoked', 'neutral', 'none'] } as const;

function DeviceRow({ device, busy, act }: { device: RelayDevice; busy: boolean; act(action: 'allow' | 'deny' | 'revoke'): void }) {
  const [label, tone, pill] = DEVICE_STATE[device.state];
  return (
    <Item role="listitem" tone={tone} data-agents-device={device.id} data-device-state={device.state} title={device.name}
      detail={<>{device.app} · {device.platform} · last call {sinceText(device.lastCallAt)} · {device.tokensMonth.toLocaleString()} tokens this month{device.code ? <> · code <strong data-agents-code="">{device.code}</strong></> : null}</>}
      value={<span className="ds-button-row">
        <Badge tone={pill}>{label}</Badge>
        {device.state === 'waiting' ? <><Button size="sm" disabled={busy} onClick={() => act('allow')}>Allow</Button><Button size="sm" disabled={busy} onClick={() => act('deny')}>Deny</Button></> : null}
        {device.state === 'approved' ? <Button size="sm" disabled={busy} onClick={() => act('revoke')}>Revoke</Button> : null}
        {device.state === 'denied' || device.state === 'revoked' ? <Button size="sm" disabled={busy} onClick={() => act('allow')}>Allow</Button> : null}
      </span>} />
  );
}

/**
 * Packaged apps and published pages reach AI through the person's own relay. Its state and its one button are a status
 * field beside the values it follows, each with what it does; the devices that opened an app are listed under them.
 */
function RelaySection({ state, busy, run }: { state: AgentsState; busy: string | null; run: Run }) {
  const relay = state.relay;
  if (!relay) return null;
  const price = relay.price, made = relay.state === 'ready' || relay.state === 'unreachable', devices = relay.state === 'ready' ? relay.devices ?? [] : [];
  async function setUp() {
    const ok = await confirmPanelAction(document, { title: 'Set up the relay in your Cloudflare account?',
      message: `This adds a small Worker to your Cloudflare account, so apps you package can use AI without a key inside them. ${price}`, ok: 'Set up relay', cancel: 'Not now' });
    if (ok) await run('relay/setup', { consent: true }, 'relay/setup');
  }
  async function remove() {
    const ok = await confirmPanelAction(document, { title: 'Remove the relay?', message: 'The Worker and its gateway token are deleted from your Cloudflare account. Packages already built stop getting AI answers.', ok: 'Remove relay', danger: true });
    if (ok) await run('relay/remove', {}, 'relay/remove');
  }
  const act = (id: string) => (action: 'allow' | 'deny' | 'revoke') => void run('relay/device', { id, action }, `relay/device:${id}`);
  // Before the relay can be set up its button stays in place, off, and the hint says what comes first.
  const buttons = made ? <Button loading={busy === 'relay/remove'} onClick={() => void remove()}>Remove relay</Button>
    : relay.state === 'not-set-up' && !relay.permissions ? <Button loading={busy === 'relay/authorize'} onClick={() => void run('relay/authorize', {}, 'relay/authorize')}>Allow relay permissions</Button>
      : <Button disabled={relay.state !== 'not-set-up'} loading={busy === 'relay/setup'} onClick={() => void setUp()}>Set up relay</Button>;
  // An address is shown as written: the hint style would end it with a full stop that a copy picks up.
  const hint: ReactNode = made ? <span className="ds-help"><code data-agents-relay-address="">{relay.address}</code></span>
    : relay.state !== 'not-set-up' ? relay.problem
      : relay.permissions ? price : 'Setting up needs a few more Cloudflare permissions, asked once in your browser.';
  return (
    <Section title="Packaged apps" help="Apps you package and pages you publish reach AI through a relay in your Cloudflare account. No key is inside a package" divided data-agents-relay={relay.state}>
      <Fields fields={relay.state === 'ready' ? relay.fields : []} values={relay.values ?? {}} disabled={busy === 'relay/settings'} onCommit={values => void run('relay/settings', { values }, 'relay/settings')}
        lead={<StatusField label="Relay" pill={relay.state === 'ready' ? 'Ready' : relay.state === 'unreachable' ? 'Not answering' : 'Not set up'}
          tone={relay.state === 'ready' ? 'ok' : relay.state === 'unreachable' ? 'err' : 'neutral'} buttons={buttons} hint={hint} error={relay.state === 'unreachable' ? relay.problem : undefined} />} />
      {devices.length ? <>
        <h3 className="label">Devices <span className="ds-tab-count">{devices.length}</span></h3>
        <div className="list" role="list">{devices.map(device => <DeviceRow key={device.id} device={device} busy={busy === `relay/device:${device.id}`} act={act(device.id)} />)}</div>
      </> : null}
    </Section>
  );
}

/**
 * The store dropdown with the chosen store's note as its hint and, beside it, the store's account when it has one. Before
 * the first answer, and while a switch is sent, the dropdown keeps its place and says Refreshing.
 */
function StorageFields({ state, busy, run, choose }: { state: AgentsState | null; busy: string | null; run: Run; choose(id: string): void }) {
  const storage = state?.storage, option = storage?.options.find(item => item.id === storage.selected);
  // A ready account store names its account but no longer offers a sign-in label; a store that keeps keys with no account has nothing to sign out of.
  const accountStore = !!storage && (!!storage.signInLabel || (storage.state === 'ready' && !!storage.account));
  const signingIn = storage?.state === 'signing-in';
  const select = (
    <SelectField label="Store keys in" name="agents-storage" value={storage?.selected ?? ''} options={storage?.options.map(item => item.id) ?? []} raw
      labels={Object.fromEntries((storage?.options ?? []).map(item => [item.id, item.label]))} hint={option?.note}
      error={storage && !accountStore && storage.state === 'unavailable' ? storage.problem : undefined}
      busyLabel={!storage || busy === 'storage/select' ? 'Refreshing' : null} disabled={signingIn}
      onChange={id => { if (storage && id !== storage.selected) choose(id); }} />
  );
  const signedIn = storage?.state === 'ready';
  const pill = signedIn ? 'Signed in' : signingIn ? 'Signing in' : storage?.state === 'signed-out' ? 'Not signed in' : 'Unavailable';
  // An account name is shown as written: the hint style would capitalise an address and end it with a full stop.
  const hint = signedIn ? <span className="ds-help">{storage?.account}</span>
    : signingIn ? <span className="ds-help">Finish in your browser.{storage?.signInUrl ? <> <a href={storage.signInUrl} target="_blank" rel="noopener noreferrer">Open the sign-in page again</a></> : null}</span>
      : storage?.state === 'unavailable' ? storage.problem : undefined;
  return (
    <>
      <div className="settings-card-fields">
        {select}
        {storage && accountStore
          ? <StatusField label="Account" data-agents-storage={storage.selected} data-storage-state={storage.state} pill={pill} tone={signedIn ? 'ok' : 'neutral'} hint={hint}
            error={storage.state === 'signed-out' ? storage.problem : undefined}
            buttons={signedIn
              ? <Button loading={busy === 'storage/sign-out'} onClick={() => void run('storage/sign-out', {}, 'storage/sign-out')}>Sign out</Button>
              : signingIn
                ? <Button onClick={() => void run('storage/sign-out', {}, 'storage/sign-out')}>Cancel</Button>
                : <Button disabled={storage.state === 'unavailable'} loading={busy === 'storage/sign-in'} onClick={() => void run('storage/sign-in', {}, 'storage/sign-in')}>{storage.signInLabel ?? 'Sign in'}</Button>} />
          : null}
      </div>
      {storage?.fields?.length ? <Fields fields={storage.fields} values={storage.values ?? {}} onCommit={values => void run('storage/update', { values }, 'storage/update')} /> : null}
    </>
  );
}

export function AgentsSection({ owner, enabled }: { owner: string; enabled: boolean }) {
  const [state, setState] = useState<AgentsState | null>(lastState.get(owner) ?? null);
  const [problem, setProblem] = useState(''), [busy, setBusy] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{ id: string; replace: boolean } | null>(null);
  const opened = useRef(''), alive = useRef(true), signal = useRef(new AbortController());
  useEffect(() => { alive.current = true; return () => { alive.current = false; signal.current.abort(); }; }, []);
  const accept = useCallback((answer: AgentsAnswer) => {
    const { result: _result, ...next } = answer;
    lastState.set(owner, next as AgentsState);
    if (alive.current) setState(next as AgentsState);
  }, [owner]);
  const run = useCallback(async (action: string, body: unknown, label: string) => {
    setBusy(label); setProblem('');
    try { const answer = await agentsRequest(owner, action, 'POST', body, signal.current.signal); accept(answer); return answer; }
    catch (error) { if (alive.current && (error as Error).name !== 'AbortError') setProblem((error as Error).message); return undefined; }
    finally { if (alive.current) setBusy(current => current === label ? null : current); }
  }, [owner, accept]);
  useEffect(() => {
    if (!enabled) return;
    agentsRequest(owner, 'state', 'GET', undefined, signal.current.signal).then(accept, error => { if (alive.current && error.name !== 'AbortError') setProblem(error.message); });
  }, [owner, enabled, accept]);
  const signingIn = state?.storage.state === 'signing-in', signInUrl = state?.storage.signInUrl;
  // The page opens the sign-in once per address; a blocked popup leaves the Open it again link.
  useLayoutEffect(() => {
    if (signingIn && signInUrl && opened.current !== signInUrl) { opened.current = signInUrl; window.open(signInUrl, '_blank', 'noopener,noreferrer'); }
    if (!signingIn) opened.current = '';
  }, [signingIn, signInUrl]);
  // A new device shows up (waiting or allowed) without a reload while the relay is ready.
  const relayReady = state?.relay?.state === 'ready';
  useEffect(() => {
    if (!relayReady) return;
    const timer = setInterval(() => { agentsRequest(owner, 'state', 'GET', undefined, signal.current.signal).then(accept, () => {}); }, 5000);
    return () => clearInterval(timer);
  }, [relayReady, owner, accept]);
  const moving = !!state?.storage.moving;
  useEffect(() => {
    if (!signingIn && !moving) return;
    const timer = setInterval(() => { agentsRequest(owner, 'state', 'GET', undefined, signal.current.signal).then(accept, () => {}); }, 1500);
    return () => clearInterval(timer);
  }, [signingIn, moving, owner, accept]);

  // A rejected key is the dialog's to show, so this one keeps its failure out of the page's error line.
  async function saveKey(id: string, key: string): Promise<KeyResult> {
    setBusy(`key:${id}`);
    try { const answer = await agentsRequest(owner, 'key/save', 'POST', { id, key }, signal.current.signal); accept(answer); return answer.result ?? { ok: false, problem: 'The Agents plugin gave no answer for this key.' }; }
    catch (error) { return { ok: false, problem: (error as Error).message }; }
    finally { if (alive.current) setBusy(null); }
  }

  if (!enabled) return <p className="ds-help">Enable the Agents plugin to add providers.</p>;
  const catalog = state?.catalog ?? [], providers = state?.providers ?? [];
  const added = providers.map(provider => provider.id), dialogProvider = providers.find(provider => provider.id === dialog?.id);
  const storageOption = state?.storage.options.find(option => option.id === state.storage.selected);
  const chooseStorage = async (id: string) => {
    const leaving = state?.storage.leaving;
    if (leaving?.removesKeys) {
      const ok = await confirmPanelAction(document, { title: `Switch to ${state?.storage.options.find(option => option.id === id)?.label ?? id}?`,
        message: leaving.message, ok: 'Switch and remove keys', cancel: 'Keep', danger: true });
      if (!ok) return;
    }
    await run('storage/select', { id }, 'storage/select');
  };
  return (
    <div className="settings-config" data-agents-section="">
      <Section title="Key storage">
        {problem ? <p className="errors" role="alert">{problem}</p> : null}
        <StorageFields state={state} busy={busy} run={run} choose={id => void chooseStorage(id)} />
        {state?.storage.notice ? <p className="ds-help" data-agents-notice="">{state.storage.notice}</p> : null}
      </Section>
      <Section title="Providers" help="Add the AI providers XR Build and your apps may use. Each provider bills the owner of its key" divided>
        <div className="settings-card-fields">
          <Select name="agents-add" value="" options={catalog.map(entry => entry.id)} labels={Object.fromEntries(catalog.map(entry => [entry.id, entry.label]))}
            groups={Object.fromEntries(catalog.map(entry => [entry.id, entry.group]))} checked={added} disabledOptions={added} raw momentary placeholder="Add provider" defaultLabel="Add provider"
            busyLabel={state ? null : 'Refreshing'} onChange={id => { if (id && !added.includes(id)) void run('provider/add', { id }, `add:${id}`); }} buttonAttributes={{ 'aria-label': 'Add provider' }} />
        </div>
      </Section>
      {state ? providers.map(provider => <ProviderSection key={provider.id} provider={provider} catalog={catalog.find(entry => entry.id === provider.id)} state={state} busy={busy}
        run={run} askKey={replace => setDialog({ id: provider.id, replace })} />) : null}
      {state ? <RelaySection state={state} busy={busy} run={run} /> : null}
      {dialog && dialogProvider ? <KeyDialog provider={dialogProvider} catalog={catalog.find(entry => entry.id === dialogProvider.id)} replace={dialog.replace}
        storage={storageOption?.label ?? 'the key store'}
        submit={key => saveKey(dialogProvider.id, key)} onClose={() => setDialog(null)} /> : null}
    </div>
  );
}
