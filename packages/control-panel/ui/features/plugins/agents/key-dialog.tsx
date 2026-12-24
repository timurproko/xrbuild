// The Add key / Replace key dialog. The typed key lives only in this component's state, which goes away when the dialog
// closes, and the request body is the only place it travels.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button, Help } from '../../../design-system/components/index.ts';
import { Dialog } from '../../../design-system/composites/index.ts';
import type { KeyResult, ProviderCatalogEntry, ProviderState } from '../../../../../src/agents-contract.ts';

export interface KeyDialogProps {
  provider: ProviderState;
  catalog: ProviderCatalogEntry | undefined;
  replace: boolean;
  /** Where the key will be kept, in the key store's own words. */
  storage: { label: string; note: string };
  /** Tests the key and saves it only when the provider accepts it. */
  submit(key: string): Promise<KeyResult | undefined>;
  onClose(): void;
}

export function KeyDialog({ provider, catalog, replace, storage, submit, onClose }: KeyDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [key, setKey] = useState(''), [show, setShow] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const busyRef = useRef(false);
  useEffect(() => {
    const element = dialog.current!;
    if (!element.open) element.showModal();
    return () => { if (element.open) element.close(); };
  }, []);
  const prefix = catalog?.keyPrefix, mismatch = !!prefix && !!key.trim() && !key.trim().startsWith(prefix);
  async function save() {
    const typed = key.trim();
    if (!typed || busyRef.current) return;
    busyRef.current = true; setBusy(true); setError('');
    const pending = submit(typed);
    setKey('');
    try {
      const result = await pending;
      if (result?.ok) { onClose(); return; }
      setError(result?.problem || `${provider.label} rejected this key.`);
    } catch (e) { setError((e as Error).message); }
    finally { busyRef.current = false; setBusy(false); }
  }
  const close = () => { if (!busyRef.current) onClose(); };
  return createPortal(
    <dialog ref={dialog} className="xrb-dialog agents-key-dialog" aria-labelledby="agents-key-title" data-agents-key-dialog={provider.id}
      onCancel={event => { event.preventDefault(); close(); }}
      onClick={event => { if ((event.target as HTMLElement).closest('[data-agents-close]')) close(); }}>
      <Dialog title={`${replace ? 'Replace' : 'Add'} ${provider.label} key`} titleId="agents-key-title" close={{ attributes: { 'data-agents-close': '' } }}>
        <form className="agents-key-form" onSubmit={event => { event.preventDefault(); void save(); }}>
          <p className="xrb-help">
            {catalog?.keyUrl ? <>Create a key at <strong>{catalog.keyUrl}</strong>, then paste it here. </> : 'Paste the key here. '}
            XR Build tests it, then saves it with {storage.label}. {storage.note}{replace ? ' The current key stays until the new one passes the test.' : ''}
          </p>
          <label className="xrb-field-label">API key
            <span className="agents-key-input">
              <input type={show ? 'text' : 'password'} name="agents-key" autoComplete="off" spellCheck={false} autoFocus disabled={busy} value={key}
                placeholder={prefix ? `${prefix}…` : ''} aria-invalid={error || mismatch ? true : undefined} onChange={event => setKey(event.target.value)} />
              <Button size="sm" onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</Button>
            </span>
            {mismatch ? <span className="xrb-help" role="status">This does not look like a {provider.label} key; they start with {prefix}.</span> : null}
            {error ? <Help error>{error}</Help> : null}
          </label>
          <div className="row ask-buttons"><span className="spacer" />
            <Button data-agents-close="" disabled={busy}>Cancel</Button>
            <Button type="submit" variant="primary" loading={busy} disabled={!key.trim()}>{busy ? 'Testing…' : 'Test and save'}</Button>
          </div>
        </form>
      </Dialog>
    </dialog>, document.body);
}
