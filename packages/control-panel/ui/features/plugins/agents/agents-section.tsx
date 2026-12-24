// Settings > Agents: Key storage, the Add provider picker and one card per added provider. Everything the page shows comes
// from the Agents plugin's state (agents-contract.ts); core names no provider. The pieces are the panel's own patterns: the
// Hands page's Add layer picker and layer card, the publisher account row, and the shared property renderer for fields.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Badge, Button, CollapseButton, IconButton, Select, SelectField, Switch } from '../../../design-system/components/index.ts';
import { PropertyField, type Property } from '../../../design-system/composites/index.ts';
import { confirmPanelAction } from '../../console/panel-extension-confirm.js';
import type { AgentsAnswer, AgentsFieldDecl, AgentsState, KeyResult, ProviderCatalogEntry, ProviderState } from '../../../../../src/agents-contract.ts';
import { agentsRequest } from './agents-api.ts';
import { KeyDialog } from './key-dialog.tsx';

/** What the last answer was, so a redraw of the page (the Settings page remounts its content) starts from it, not from blank. */
const lastState = new Map<string, AgentsState>();

const testedAt = (iso?: string) => {
  const date = iso ? new Date(iso) : null;
  return date && !Number.isNaN(+date) ? date.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '';
};

/** Fields an adapter declares, drawn by the shared renderer; a committed edit reports `{ [key]: value }`. */
function Fields({ fields, values, disabled, onCommit }: { fields: AgentsFieldDecl[]; values: Record<string, string>; disabled?: boolean; onCommit(patch: Record<string, string>): void }) {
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
  return <div ref={host} className="settings-card-fields agents-fields">{fields.map(field => <PropertyField key={`${field.key}:${values[field.key] ?? ''}`} property={property(field)} />)}</div>;
}

function Dot({ tone }: { tone: 'ok' | 'warn' | 'err' | 'idle' }) {
  return <span className={`xrb-status-dot${tone === 'ok' ? '' : ` ${tone === 'idle' ? 'warn' : tone}`}`} aria-hidden="true" />;
}


function ProviderCard({ provider, catalog, state, busy, collapsed, onToggle, run, askKey }: {
  provider: ProviderState; catalog: ProviderCatalogEntry | undefined; state: AgentsState; busy: string | null; collapsed: boolean; onToggle(): void;
  run(action: string, body: unknown, label: string): Promise<AgentsAnswer | undefined>; askKey(replace: boolean): void;
}) {
  const bodyId = `agents-provider-${provider.id}-body`, saved = provider.key.state === 'saved', storageReady = state.storage.state === 'ready';
  const working = busy === `test:${provider.id}`;
  const imageChoices = provider.imageModels ?? [];
  const models = (name: string, label: string, value: string, options: string[], defaultLabel: string): Property => ({ kind: 'select', select: { label, name, value, options, raw: true, defaultLabel, hint: name === 'defaultModel' ? 'Choose one: a call with no model is refused.' : undefined } });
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
  const keyHelp = saved
    ? (working ? 'Testing…' : `${testedAt(provider.key.testedAt) ? `Tested ${testedAt(provider.key.testedAt)} · ` : ''}${provider.tokensMonth.toLocaleString()} tokens by apps this month`)
    : (!storageReady ? (state.storage.problem || `${state.storage.options.find(option => option.id === state.storage.selected)?.label ?? 'The key store'} is not ready`) : catalog?.keyUrl ? `Create one at ${catalog.keyUrl}` : 'Add a key to use this provider');
  return (
    <section className="agents-layer" data-agents-provider={provider.id} data-collapsed={collapsed ? '' : undefined}>
      <div className="agents-layer-header">
        <CollapseButton name="agents-provider" className="agents-layer-collapse" controls={bodyId} collapsed={collapsed} onToggle={onToggle} label={provider.label} />
        <strong>{provider.label}</strong><span className="spacer" />
        <Badge tone={provider.ready ? 'ok' : 'warn'} data-agents-ready={provider.ready ? '' : undefined}>{provider.ready ? 'ready' : 'not configured'}</Badge>
        <Switch bare wrapperClassName="agents-layer-switch" aria-label={`Use ${provider.label}`} checked={provider.enabled} disabled={busy === `update:${provider.id}`} onChange={event => void update({ enabled: event.target.checked })} />
        <IconButton icon="close" label={`Remove ${provider.label}`} data-no-tooltip="" onClick={() => void remove()} />
      </div>
      {collapsed ? null : <div id={bodyId} className="agents-layer-body">
        {provider.fields?.length ? <Fields fields={provider.fields} values={provider.values ?? {}} disabled={busy === `update:${provider.id}`} onCommit={values => void update({ values })} /> : null}
        <div className="settings-publisher-access settings-account" data-agents-key={provider.id} data-key-state={provider.key.state}>
          <span className="settings-account-label">API key</span>
          <div className="settings-account-row">
            <div className="settings-account-who" role="status">
              <Dot tone={saved ? (provider.key.problem ? 'err' : 'ok') : 'idle'} />
              <span className="settings-account-text"><strong>{saved ? 'Key saved' : 'No key'}</strong><span className="xrb-help">{keyHelp}</span></span>
            </div>
            {saved
              ? <span className="agents-buttons"><Button disabled={working} onClick={() => void run('key/test', { id: provider.id }, `test:${provider.id}`)}>Test</Button><Button onClick={() => askKey(true)}>Replace key</Button></span>
              : <Button disabled={!storageReady} onClick={() => askKey(false)}>Add key</Button>}
          </div>
          {provider.key.problem ? <p className="errors" role="alert">{provider.key.problem}</p> : null}
        </div>
        {saved ? <div ref={modelHost} className="settings-card-fields agents-fields">
          <PropertyField key={`default:${provider.defaultModel}:${provider.models.join()}`} property={models('defaultModel', 'Default model', provider.defaultModel, provider.models, 'Choose a model')} />
          {provider.canImage
            ? <PropertyField key={`image:${provider.imageModel}:${provider.models.join()}`} property={imageChoices.length
              ? models('imageModel', 'Image model', provider.imageModel, imageChoices, 'Provider default')
              : { kind: 'text', label: 'Image model', name: 'imageModel', value: provider.imageModel, hint: 'Leave empty for the provider default.' }} />
            : null}
        </div> : null}
      </div>}
    </section>
  );
}

function StorageCard({ state, busy, run }: { state: AgentsState; busy: string | null; run(action: string, body: unknown, label: string): Promise<AgentsAnswer | undefined> }) {
  const { storage } = state, option = storage.options.find(item => item.id === storage.selected);
  // A ready account store names its account but no longer offers a sign-in label; a store that keeps keys with no account has nothing to sign out of.
  const accountStore = !!storage.signInLabel || (storage.state === 'ready' && !!storage.account), signedIn = storage.state === 'ready' && accountStore, signingIn = storage.state === 'signing-in';
  const tone = storage.state === 'ready' ? 'ok' : storage.state === 'unavailable' ? 'err' : 'warn';
  const badge = storage.state === 'ready' ? (accountStore ? 'signed in' : 'ready') : storage.state === 'signing-in' ? 'signing in' : storage.state === 'signed-out' ? 'signed out' : 'unavailable';
  const who = storage.state === 'ready'
    ? <><strong>{storage.account ?? option?.label}</strong><span className="xrb-help">{option?.note}</span></>
    : signingIn
      ? <><strong><span className="xrb-spinner xrb-spinner-small" role="status" aria-label="Waiting" /> Finish in your browser…</strong>
        <span className="xrb-help">{storage.signInUrl ? <>The sign-in page did not open? <a href={storage.signInUrl} target="_blank" rel="noopener noreferrer">Open it again</a></> : option?.note}</span></>
      : storage.state === 'signed-out'
        ? <><strong>Not signed in</strong><span className="xrb-help">{storage.problem || option?.note}</span></>
        : <><strong>Unavailable</strong><span className="xrb-help">{storage.problem || option?.note}</span></>;
  return (
    <section className="agents-layer" data-agents-storage={storage.selected} data-storage-state={storage.state}>
      <div className="agents-layer-header"><strong>{option?.label ?? storage.selected}</strong><span className="spacer" /><Badge tone={tone}>{badge}</Badge></div>
      <div className="agents-layer-body">
        <div className="settings-publisher-access settings-account">
          <span className="settings-account-label">{accountStore ? 'Account' : 'Stored in'}</span>
          <div className="settings-account-row">
            <div className="settings-account-who" role="status"><Dot tone={tone} /><span className="settings-account-text">{who}</span></div>
            {accountStore
              ? signedIn
                ? <Button disabled={busy === 'storage/sign-out'} onClick={() => void run('storage/sign-out', {}, 'storage/sign-out')}>Sign out</Button>
                : signingIn
                  ? <Button onClick={() => void run('storage/sign-out', {}, 'storage/sign-out')}>Cancel</Button>
                  : <Button variant="primary" disabled={storage.state === 'unavailable' || busy === 'storage/sign-in'} onClick={() => void run('storage/sign-in', {}, 'storage/sign-in')}>{storage.signInLabel ?? 'Sign in'}</Button>
              : null}
          </div>
        </div>
        {storage.fields?.length ? <Fields fields={storage.fields} values={storage.values ?? {}} onCommit={values => void run('storage/update', { values }, 'storage/update')} /> : null}
      </div>
    </section>
  );
}

export function AgentsSection({ owner, enabled }: { owner: string; enabled: boolean }) {
  const [state, setState] = useState<AgentsState | null>(lastState.get(owner) ?? null);
  const [problem, setProblem] = useState(''), [busy, setBusy] = useState<string | null>(null), [collapsed, setCollapsed] = useState<Set<string>>(new Set());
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
  useEffect(() => {
    if (!signingIn) return;
    const timer = setInterval(() => { agentsRequest(owner, 'state', 'GET', undefined, signal.current.signal).then(accept, () => {}); }, 1500);
    return () => clearInterval(timer);
  }, [signingIn, owner, accept]);

  // A rejected key is the dialog's to show, so this one keeps its failure out of the page's error line.
  async function saveKey(id: string, key: string): Promise<KeyResult> {
    setBusy(`key:${id}`);
    try { const answer = await agentsRequest(owner, 'key/save', 'POST', { id, key }, signal.current.signal); accept(answer); return answer.result ?? { ok: false, problem: 'The Agents plugin gave no answer for this key.' }; }
    catch (error) { return { ok: false, problem: (error as Error).message }; }
    finally { if (alive.current) setBusy(null); }
  }

  if (!enabled) return <p className="xrb-help">Enable the Agents plugin to add providers.</p>;
  if (!state) return <p className="xrb-help" role="status">{problem || 'Loading…'}</p>;
  const added = state.providers.map(provider => provider.id), dialogProvider = state.providers.find(provider => provider.id === dialog?.id);
  const storageOption = state.storage.options.find(option => option.id === state.storage.selected);
  // A store with an account returns no key once saved, so leaving it removes the keys: ask first.
  const leavesAccountStore = !!(state.storage.signInLabel || state.storage.account) && state.providers.some(provider => provider.key.state === 'saved');
  const chooseStorage = async (id: string) => {
    if (leavesAccountStore) {
      const ok = await confirmPanelAction(document, { title: `Switch to ${state.storage.options.find(option => option.id === id)?.label ?? id}?`,
        message: `${storageOption?.label ?? 'This key store'} cannot hand keys back, so the saved keys are removed and you enter them again.`, ok: 'Switch and remove keys', cancel: 'Keep', danger: true });
      if (!ok) return;
    }
    await run('storage/select', { id }, 'storage/select');
  };
  const toggle = (id: string) => setCollapsed(current => { const next = new Set(current); if (!next.delete(id)) next.add(id); return next; });
  return (
    <div className="agents-section" data-agents-section="">
      <p className="xrb-help">Choose where API keys are kept, then add the AI providers XR Build and your apps may use. Each provider bills the owner of its key.</p>
      {problem ? <p className="errors" role="alert">{problem}</p> : null}
      <h3 className="label agents-group-title">Key storage</h3>
      <SelectField label="Key storage" name="agents-storage" value={state.storage.selected} options={state.storage.options.map(option => option.id)} raw
        labels={Object.fromEntries(state.storage.options.map(option => [option.id, option.label]))} details={Object.fromEntries(state.storage.options.map(option => [option.id, option.note]))}
        disabled={busy === 'storage/select' || signingIn} onChange={id => { if (id !== state.storage.selected) void chooseStorage(id); }} />
      <StorageCard state={state} busy={busy} run={run} />
      {state.storage.notice ? <p className="xrb-help" data-agents-notice="">{state.storage.notice}</p> : null}
      <h3 className="label agents-group-title">Providers</h3>
      <Select name="agents-add" value="" options={state.catalog.map(entry => entry.id)} labels={Object.fromEntries(state.catalog.map(entry => [entry.id, entry.label]))}
        groups={Object.fromEntries(state.catalog.map(entry => [entry.id, entry.group]))} checked={added} disabledOptions={added} raw momentary placeholder="Add provider" defaultLabel="Add provider"
        onChange={id => { if (id && !added.includes(id)) void run('provider/add', { id }, `add:${id}`); }} buttonAttributes={{ 'aria-label': 'Add provider' }} />
      {state.providers.length ? null : <p className="xrb-help" data-agents-empty="">No providers yet.</p>}
      {state.providers.map(provider => <ProviderCard key={provider.id} provider={provider} catalog={state.catalog.find(entry => entry.id === provider.id)} state={state} busy={busy}
        collapsed={collapsed.has(provider.id)} onToggle={() => toggle(provider.id)} run={run} askKey={replace => setDialog({ id: provider.id, replace })} />)}
      {dialog && dialogProvider ? <KeyDialog provider={dialogProvider} catalog={state.catalog.find(entry => entry.id === dialogProvider.id)} replace={dialog.replace}
        storage={{ label: storageOption?.label ?? 'the key store', note: storageOption?.note ?? '' }}
        submit={key => saveKey(dialogProvider.id, key)} onClose={() => setDialog(null)} /> : null}
    </div>
  );
}
